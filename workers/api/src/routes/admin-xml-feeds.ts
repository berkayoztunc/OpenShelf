import { Hono } from "hono";
import { desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { xmlFeedLinks, xmlFeeds } from "@openshelf/db";
import { enqueueJob } from "@openshelf/core";
import { XmlFeedInput, XmlFeedSchema, type XmlFeedRunResult } from "@openshelf/shared";
import type { AppEnv, Db, Env } from "../env";
import type { JobHandler } from "../outbox";
import { ApiError, body, notFound, parse } from "../lib/http";
import { audit } from "../lib/audit";
import { requireRole } from "../middleware/auth";
import { log } from "../lib/log";
import { decodeXmlBytes } from "../lib/xml";
import {
  buildDrafts, checkFeedUrl, fetchFeedBytes, inspectXml, loadFeedXml, parseFeedText, planDraft, runFeedChunk, runIsActive, storeUpload, syncDue, type XmlFeedRow,
} from "../lib/xmlFeed";

export const adminXmlFeeds = new Hono<AppEnv>();
export const XML_FEED_JOB = "xmlfeed.sync";
const PREVIEW_ROWS = 20;
const UPLOAD_MAX = 25 * 1024 * 1024;
const JOB_CHUNKS = 6; const JOB_BUDGET_MS = 15_000;

/** Public shape of a feed (never the stored XML itself). */
const view = (f: XmlFeedRow, linked?: number) => ({
  id: f.id, name: f.name, sourceUrl: f.sourceUrl, uploadName: f.uploadKey ? f.uploadName : null, schema: f.schema, autoSync: f.autoSync,
  lastRun: f.lastRun as XmlFeedRunResult | null, lastRunAt: f.lastRunAt, createdAt: f.createdAt, updatedAt: f.updatedAt, ...(linked != null ? { linkedProducts: linked } : {}),
});
async function load(db: Db, id: string): Promise<XmlFeedRow> {
  const [f] = await db.select().from(xmlFeeds).where(eq(xmlFeeds.id, id)).limit(1);
  if (!f) throw notFound("XML feed");
  return f;
}
const checkSource = (url: string | null) => { if (url) checkFeedUrl(url); };

adminXmlFeeds.get("/xml-feeds", requireRole("admin"), async (c) => {
  const db = c.get("db");
  const rows = await db.select().from(xmlFeeds).orderBy(desc(xmlFeeds.createdAt));
  const counts = new Map<string, number>();
  for (const l of await db.select({ feedId: xmlFeedLinks.feedId }).from(xmlFeedLinks)) counts.set(l.feedId, (counts.get(l.feedId) ?? 0) + 1);
  return c.json({ items: rows.map((r) => view(r, counts.get(r.id) ?? 0)) });
});

adminXmlFeeds.get("/xml-feeds/:id", requireRole("admin"), async (c) => {
  const db = c.get("db"); const f = await load(db, c.req.param("id"));
  const linked = (await db.select({ k: xmlFeedLinks.externalKey }).from(xmlFeedLinks).where(eq(xmlFeedLinks.feedId, f.id))).length;
  return c.json(view(f, linked));
});

adminXmlFeeds.post("/xml-feeds", requireRole("admin"), async (c) => {
  const b = await body(c, XmlFeedInput); checkSource(b.sourceUrl);
  const id = crypto.randomUUID();
  await c.get("db").insert(xmlFeeds).values({ id, name: b.name, sourceUrl: b.sourceUrl, schema: b.schema, autoSync: b.autoSync, createdBy: c.get("admin")?.id ?? null });
  await audit(c, "xml_feed.create", "xml_feed", id, { name: b.name });
  return c.json(view(await load(c.get("db"), id), 0), 201);
});

adminXmlFeeds.put("/xml-feeds/:id", requireRole("admin"), async (c) => {
  const db = c.get("db"); const f = await load(db, c.req.param("id"));
  const b = await body(c, XmlFeedInput); checkSource(b.sourceUrl);
  await db.update(xmlFeeds).set({ name: b.name, sourceUrl: b.sourceUrl, schema: b.schema, autoSync: b.autoSync, updatedAt: new Date() }).where(eq(xmlFeeds.id, f.id));
  await audit(c, "xml_feed.update", "xml_feed", f.id, { name: b.name, autoSync: b.autoSync });
  return c.json(view(await load(db, f.id)));
});

/** Deletes the feed definition only: the products it created stay in the store. */
adminXmlFeeds.delete("/xml-feeds/:id", requireRole("admin"), async (c) => {
  const db = c.get("db"); const f = await load(db, c.req.param("id"));
  if (f.uploadKey?.startsWith("r2:") && c.env.MEDIA) await c.env.MEDIA.delete(f.uploadKey.slice(3)).catch(() => {});
  await db.delete(xmlFeedLinks).where(eq(xmlFeedLinks.feedId, f.id));
  await db.delete(xmlFeeds).where(eq(xmlFeeds.id, f.id));
  await audit(c, "xml_feed.delete", "xml_feed", f.id, { name: f.name });
  return c.json({ ok: true });
});

/** Upload the XML file of a feed that has no URL (or to replace it). multipart: file. */
adminXmlFeeds.post("/xml-feeds/:id/upload", requireRole("admin"), async (c) => {
  const db = c.get("db"); const f = await load(db, c.req.param("id"));
  const file = (await c.req.parseBody())["file"];
  if (!(file instanceof File)) throw new ApiError(400, "validation_error", "XML file is required");
  if (file.size > UPLOAD_MAX) throw new ApiError(413, "payload_too_large", "The XML is larger than 25 MB");
  await storeUpload(c.env, db, f.id, file.name, new Uint8Array(await file.arrayBuffer()));
  await audit(c, "xml_feed.upload", "xml_feed", f.id, { file: file.name, size: file.size });
  return c.json(view(await load(db, f.id)));
});

const InspectJson = z.object({
  feedId: z.string().max(60).optional(), sourceUrl: z.string().max(2000).optional(), itemPath: z.string().max(300).optional(), schema: z.unknown().optional(),
});

/**
 * Reads an XML without writing anything: its structure (item path candidates, fields under one item with sample values), a suggested
 * schema, and — when a schema is given — the first products as they would be imported (create/update/skip + problems).
 * Body: JSON { feedId? | sourceUrl?, itemPath?, schema? } or multipart { file, itemPath?, schema? (JSON text) }.
 */
adminXmlFeeds.post("/xml-feeds/inspect", requireRole("admin"), async (c) => {
  const db = c.get("db");
  let text: string; let feedId: string | null = null; let itemPath: string | undefined; let rawSchema: unknown;
  if ((c.req.header("content-type") ?? "").includes("multipart/form-data")) {
    const form = await c.req.parseBody();
    const file = form["file"];
    if (!(file instanceof File)) throw new ApiError(400, "validation_error", "XML file is required");
    if (file.size > UPLOAD_MAX) throw new ApiError(413, "payload_too_large", "The XML is larger than 25 MB");
    text = decodeXmlBytes(new Uint8Array(await file.arrayBuffer()));
    itemPath = typeof form["itemPath"] === "string" ? form["itemPath"] : undefined;
    if (typeof form["schema"] === "string" && form["schema"]) { try { rawSchema = JSON.parse(form["schema"]); } catch { throw new ApiError(400, "validation_error", "schema is not valid JSON"); } }
    if (typeof form["feedId"] === "string" && form["feedId"]) feedId = form["feedId"];
  } else {
    const b = await body(c, InspectJson);
    itemPath = b.itemPath; rawSchema = b.schema; feedId = b.feedId ?? null;
    if (b.sourceUrl) text = decodeXmlBytes(await fetchFeedBytes(b.sourceUrl));
    else if (b.feedId) { const f = await load(db, b.feedId); const root = await loadFeedXml(c.env, f); return c.json(await inspectResponse(db, root, f.id, itemPath, rawSchema)); }
    else throw new ApiError(400, "validation_error", "Give a feed, a URL or a file");
  }
  return c.json(await inspectResponse(db, parseFeedText(text), feedId, itemPath, rawSchema));
});

async function inspectResponse(db: Db, root: ReturnType<typeof parseFeedText>, feedId: string | null, itemPath: string | undefined, rawSchema: unknown) {
  const schema = rawSchema !== undefined ? parse(XmlFeedSchema, rawSchema) : null;
  const info = inspectXml(root, itemPath ?? schema?.itemPath);
  if (!schema) return { ...info, preview: null };
  const { items, drafts } = buildDrafts(root, schema);
  const rows = [];
  for (const d of drafts.slice(0, PREVIEW_ROWS)) rows.push({ ...d, plan: await planDraft(db, feedId, schema, d) });
  return {
    ...info,
    preview: { items, products: drafts.length, variants: drafts.reduce((n, d) => n + d.variants.length, 0), withProblems: drafts.filter((d) => d.problems.length).length, rows },
  };
}

const RunBody = z.object({ runId: z.string().max(60).optional(), offset: z.number().int().min(0).optional() });

/**
 * Runs the import one chunk at a time: the first call (no runId) starts a run; keep calling with the returned runId and `next`
 * until `next` is null. The admin page drives this loop and shows progress; scheduled syncs do the same through the job queue.
 */
adminXmlFeeds.post("/xml-feeds/:id/run", requireRole("admin"), async (c) => {
  const db = c.get("db"); const f = await load(db, c.req.param("id"));
  const b = await body(c, RunBody);
  const r = await runFeedChunk(c.env, db, f, { runId: b.runId, offset: b.offset, trigger: "manual" });
  if (r.next == null) await audit(c, "xml_feed.run", "xml_feed", f.id, { created: r.run.created, updated: r.run.updated, unchanged: r.run.unchanged, skipped: r.run.skipped, missing: r.run.missing });
  return c.json(r);
});

// ---------------------------------------------------------------- scheduled sync

/** payload: { feedId, runId?, offset? } — one chunk per job; the next chunk is queued as a new job. */
export const xmlFeedSyncJob: JobHandler = async (job, ctx) => {
  const p = job.payload as { feedId: string; runId?: string; offset?: number };
  const [f] = await ctx.db.select().from(xmlFeeds).where(eq(xmlFeeds.id, p.feedId)).limit(1);
  if (!f || f.autoSync === "off") return;
  try {
    // several chunks per job while time allows; the rest continues as a new job (next queue round / cron tick)
    const started = Date.now(); let feed = f;
    let r = await runFeedChunk(ctx.env, ctx.db, feed, { runId: p.runId, offset: p.offset, trigger: "schedule" });
    for (let i = 1; r.next != null && i < JOB_CHUNKS && Date.now() - started < JOB_BUDGET_MS; i++) {
      feed = (await ctx.db.select().from(xmlFeeds).where(eq(xmlFeeds.id, f.id)).limit(1))[0]!;
      r = await runFeedChunk(ctx.env, ctx.db, feed, { runId: r.run.runId, offset: r.next, trigger: "schedule" });
    }
    if (r.next != null) await enqueueJob(ctx.db, { kind: XML_FEED_JOB, payload: { feedId: f.id, runId: r.run.runId, offset: r.next }, dedupeKey: `${XML_FEED_JOB}:${r.run.runId}:${r.next}` }, ctx.now);
    else await ctx.log("info", `XML feed "${f.name}" synced: ${r.run.created} created, ${r.run.updated} updated, ${r.run.unchanged} unchanged, ${r.run.skipped} skipped`);
  } catch (e) {
    // the failure is on the feed (last_run); the next scheduled sync tries again, no retry storm against the supplier
    await ctx.log("warn", `XML feed "${f.name}" sync failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500));
  }
};

/** Called from the cron every hour: queues the feeds whose automatic sync is due. */
export async function enqueueDueXmlFeeds(env: Env, db: Db, now: Date): Promise<number> {
  void env;
  const rows = await db.select({ id: xmlFeeds.id, autoSync: xmlFeeds.autoSync, lastRun: xmlFeeds.lastRun }).from(xmlFeeds).where(ne(xmlFeeds.autoSync, "off"));
  let n = 0;
  const h = Math.floor(now.getTime() / 3_600_000);
  for (const r of rows) {
    if (!syncDue(r.autoSync, now) || runIsActive(r.lastRun as XmlFeedRunResult | null, now.getTime())) continue;
    await enqueueJob(db, { kind: XML_FEED_JOB, payload: { feedId: r.id }, dedupeKey: `${XML_FEED_JOB}:${r.id}:cron:${h}` }, now);
    n++;
  }
  if (n) log("info", "xml feeds queued", { n });
  return n;
}
