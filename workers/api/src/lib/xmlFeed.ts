import { and, eq, inArray, ne, or, isNull } from "drizzle-orm";
import { categories, inventory, productVariants, products, xmlFeedLinks, xmlFeeds } from "@openshelf/db";
import { adjustInventory } from "@openshelf/core";
import {
  compileFeedRegex, XML_PRODUCT_FIELDS, XML_VARIANT_FIELDS, XmlFeedSchema, type ProductInput, type XmlFeedDraft, type XmlFeedOp, type XmlFeedRunResult, type XmlFieldMap,
} from "@openshelf/shared";
import type { Db, Env } from "../env";
import { ApiError } from "./http";
import { blockedHost } from "./imageFetch";
import { hydrateProducts, type ProductView } from "./catalog";
import { getSettings } from "./settings";
import { decodeXmlBytes, parseXml, pathStats, selectItems, selectNodes, selectValue, selectValues, XmlError, type XmlNode, type XmlPathStat } from "./xml";
import { writeProduct } from "../routes/admin-catalog";

export type XmlFeedRow = typeof xmlFeeds.$inferSelect;

// ---------------------------------------------------------------- value cleaning

const TR_MAP: Record<string, string> = { ç: "c", ğ: "g", ı: "i", İ: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", Ö: "o", Ş: "s", Ü: "u", â: "a", î: "i", û: "u" };
export function slugify(s: string): string {
  return s.replace(/[çğıİöşüÇĞÖŞÜâîû]/g, (ch) => TR_MAP[ch] ?? ch).normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-").slice(0, 100).replace(/-+$/, "");
}

/** HTML -> plain text with paragraphs (the storefront shows descriptions as text, blank line = new paragraph). */
export function stripHtml(s: string): string {
  return s.replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*br\s*\/?>/gi, "\n").replace(/<\s*\/\s*(p|div|h[1-6]|li|tr|ul|ol|table)\s*>/gi, "\n\n").replace(/<\s*li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** "1.299,90 TL" / "1,299.90" / "199,9" / "19990" -> number (NaN when there is no number). */
export function parseNumber(raw: string): number {
  let s = raw.replace(/[^\d.,-]/g, "");
  if (!/\d/.test(s)) return NaN;
  const lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? "." : ",";
    s = s.split(dec === "." ? "," : ".").join("").replace(",", ".");
  } else if (lastComma >= 0) {
    s = (s.match(/,/g)!.length > 1 ? s.split(",").join("") : s.replace(",", "."));
  } else if ((s.match(/\./g)?.length ?? 0) > 1) s = s.split(".").join("");
  return Number(s);
}

const num = (v: string | undefined, d: number) => { const n = parseNumber(v ?? ""); return Number.isFinite(n) ? n : d; };
const fmt = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 1e6) / 1e6) : "");

/** Runs the ops over values. "split" fans one value out into several (used for image lists); everything else maps 1:1. */
export function applyOps(values: string[], ops: XmlFeedOp[] = []): string[] {
  let vs = values;
  for (const o of ops) {
    switch (o.op) {
      case "split": { const sep = o.value || ","; vs = vs.flatMap((v) => v.split(sep).map((x) => x.trim()).filter(Boolean)); break; }
      case "default": if (!vs.some((v) => v.trim() !== "")) vs = [o.value ?? ""]; break;
      default: vs = vs.map((v) => applyOp(v, o));
    }
  }
  return vs;
}
/** Compiled patterns per step: a feed runs the same step over thousands of values. */
const regexCache = new WeakMap<XmlFeedOp, RegExp>();
function opRegex(o: XmlFeedOp): RegExp {
  let re = regexCache.get(o);
  if (!re) { re = compileFeedRegex(o.value ?? "", o.flags, o.op === "regexReplace"); regexCache.set(o, re); }
  return re;
}
function applyOp(v: string, o: XmlFeedOp): string {
  switch (o.op) {
    case "trim": return v.trim().replace(/\s+/g, " ");
    case "lower": return v.toLocaleLowerCase("tr");
    case "upper": return v.toLocaleUpperCase("tr");
    case "slugify": return slugify(v);
    case "stripHtml": return stripHtml(v);
    case "number": return v.trim() === "" ? "" : fmt(parseNumber(v));
    case "multiply": return v.trim() === "" ? v : fmt(parseNumber(v) * num(o.value, 1));
    case "add": return v.trim() === "" ? v : fmt(parseNumber(v) + num(o.value, 0));
    case "round": { if (v.trim() === "") return v; const p = 10 ** Math.max(0, Math.min(6, Math.trunc(num(o.value, 0)))); return fmt(Math.round(parseNumber(v) * p) / p); }
    case "replace": return o.value ? v.split(o.value).join(o.to ?? "") : v;
    case "regexReplace": return o.value ? v.replace(opRegex(o), (o.to ?? "").replace(/\\n/g, "\n")) : v;
    // the first group that matched, else the whole match; nothing found = empty (so a following "default" applies)
    case "regexExtract": { if (!o.value) return v; const m = opRegex(o).exec(v); return m ? m.slice(1).find((g) => g !== undefined) ?? m[0] : ""; }
    case "prefix": return v === "" ? v : (o.value ?? "") + v;
    case "suffix": return v === "" ? v : v + (o.value ?? "");
    case "truncate": { const n = Math.max(1, Math.trunc(num(o.value, 0))); return o.value ? [...v].slice(0, n).join("") : v; }
    case "map": {
      const m = o.map ?? {}; const k = v.trim().toLocaleLowerCase("tr");
      const hit = Object.entries(m).find(([a]) => a.trim().toLocaleLowerCase("tr") === k);
      return hit ? hit[1] : m["*"] ?? v;
    }
    default: return v;
  }
}

/** All values of a field mapping in a context element (the fallback element is tried when the first gives nothing). */
export function resolveValues(map: XmlFieldMap | undefined, ctx: XmlNode, fallback?: XmlNode): string[] {
  if (!map) return [];
  const read = (node: XmlNode): string[] => {
    if (map.template) return [map.template.replace(/\{([^{}]+)\}/g, (_, p: string) => selectValue(node, p))];
    if (map.path) return selectValues(node, map.path);
    return [];
  };
  let raw = read(ctx);
  if (!raw.some((x) => x.trim() !== "") && fallback && fallback !== ctx) raw = read(fallback);
  if (!raw.length && map.value != null) raw = [map.value];
  return applyOps(raw, map.ops).map((x) => x.trim()).filter((x) => x !== "");
}
export const resolveValue = (map: XmlFieldMap | undefined, ctx: XmlNode, fallback?: XmlNode): string | null => resolveValues(map, ctx, fallback)[0] ?? null;

// ---------------------------------------------------------------- XML -> drafts

const clip = (s: string | null, n: number) => (s == null ? null : [...s].slice(0, n).join(""));
const STATUS: Record<string, "active" | "draft" | "archived"> = {
  active: "active", aktif: "active", "1": "active", true: "active", yes: "active", evet: "active", var: "active", satista: "active", "satışta": "active", published: "active", instock: "active", "in stock": "active",
  draft: "draft", pasif: "draft", "0": "draft", false: "draft", no: "draft", "hayır": "draft", hayir: "draft", yok: "draft", taslak: "draft",
  archived: "archived", arsiv: "archived", "arşiv": "archived", deleted: "archived", silindi: "archived",
};
const normStatus = (v: string | null) => (v == null ? null : STATUS[v.trim().toLocaleLowerCase("tr")] ?? null);

export interface BuildResult { items: number; drafts: XmlFeedDraft[] }

/** Reads every product of the XML with the schema. Pure (no DB): used by preview and by the import. */
export function buildDrafts(root: XmlNode, schemaIn: XmlFeedSchema): BuildResult {
  const schema = schemaIn;
  const f = schema.fields;
  const minorUnits = schema.settings.priceUnit === "minor";
  const money = (v: string | null, problems: string[], label: string, sku: string): number | null => {
    if (v == null) return null;
    const n = parseNumber(v);
    if (!Number.isFinite(n) || n < 0) { problems.push(`${label} is not a number for ${sku}: "${v.slice(0, 40)}"`); return null; }
    return Math.round(minorUnits ? n : n * 100);
  };
  const int = (v: string | null) => { if (v == null) return null; const n = parseNumber(v); return Number.isFinite(n) ? Math.trunc(n) : null; };
  const items = selectItems(root, schema.itemPath);
  const byKey = new Map<string, XmlFeedDraft>();
  const order: XmlFeedDraft[] = [];
  for (const [idx, item] of items.entries()) {
    const problems: string[] = [];
    const vnodes = schema.variantPath ? selectNodes(item, schema.variantPath) : [];
    const variantCtx = vnodes.length ? vnodes : [item];
    const variants: XmlFeedDraft["variants"] = [];
    for (const vn of variantCtx) {
      const fb = vn === item ? undefined : item;
      const sku = clip(resolveValue(f.sku, vn, fb), 100);
      if (!sku) { problems.push("A variant has no SKU"); continue; }
      const options: Record<string, string> = {};
      for (const o of schema.options) { const v = resolveValue(o.map, vn, fb); if (v) options[o.name] = clip(v, 100)!; }
      variants.push({
        sku, barcode: clip(resolveValue(f.barcode, vn, fb), 64), title: clip(resolveValue(f.variantTitle, vn, fb), 200),
        price: money(resolveValue(f.price, vn, fb), problems, "Price", sku), compareAtPrice: money(resolveValue(f.compareAtPrice, vn, fb), problems, "Compare-at price", sku),
        trendyolPrice: money(resolveValue(f.trendyolPrice, vn, fb), problems, "Trendyol price", sku),
        stock: (() => { const s = int(resolveValue(f.stock, vn, fb)); return s == null ? null : Math.max(0, s); })(),
        weightGrams: (() => { const w = int(resolveValue(f.weightGrams, vn, fb)); return w == null ? null : Math.max(0, w); })(),
        options: Object.keys(options).length ? options : null,
      });
    }
    const group = schema.groupBy ? resolveValue(schema.groupBy, item) : null;
    const key = clip(group ?? resolveValue(f.key, item) ?? variants[0]?.sku ?? `#${idx + 1}`, 200)!;
    const existing = byKey.get(key);
    if (existing) { // flat feed: same group = more variants of the same product
      for (const v of variants) if (!existing.variants.some((x) => x.sku === v.sku)) existing.variants.push(v);
      existing.problems.push(...problems.filter((p) => !existing.problems.includes(p)));
      continue;
    }
    const tax = int(resolveValue(f.taxRate, item));
    const d: XmlFeedDraft = {
      key, slug: (() => { const s = resolveValue(f.slug, item); return s ? slugify(s) || null : null; })(),
      nameTr: clip(resolveValue(f.nameTr, item), 300) ?? "", nameEn: clip(resolveValue(f.nameEn, item), 300),
      descriptionTr: clip(resolveValue(f.descriptionTr, item), 20000), descriptionEn: clip(resolveValue(f.descriptionEn, item), 20000),
      brand: clip(resolveValue(f.brand, item), 100), category: clip(resolveValue(f.category, item), 200), status: normStatus(resolveValue(f.status, item)),
      taxRate: tax != null && tax >= 0 && tax <= 100 ? tax : null, seoTitle: clip(resolveValue(f.seoTitle, item), 70), seoDescription: clip(resolveValue(f.seoDescription, item), 320),
      images: [...new Set(resolveValues(f.images, item).filter((u) => /^https?:\/\/\S+$/i.test(u) && u.length <= 1000))].slice(0, 30),
      variants: [], problems,
    };
    for (const v of variants) if (!d.variants.some((x) => x.sku === v.sku)) d.variants.push(v); // a SKU twice in one product: first wins
    byKey.set(key, d); order.push(d);
  }
  for (const d of order) {
    if (!d.nameTr) d.problems.unshift("No product name");
    if (!d.variants.length) d.problems.unshift("No variant with a SKU");
    for (const v of d.variants) if (v.price == null && !d.problems.some((p) => p.includes(v.sku))) d.problems.push(`No price for ${v.sku}`);
    if (d.variants.length > 200) { d.problems.push("More than 200 variants"); }
  }
  return { items: items.length, drafts: order };
}

// ---------------------------------------------------------------- inspection / suggestions

const GUESS: Partial<Record<(typeof XML_PRODUCT_FIELDS)[number] | (typeof XML_VARIANT_FIELDS)[number], RegExp>> = {
  sku: /^(sku|stok_?kodu|stockcode|stock_?code|urun_?kodu|productcode|product_?code|model_?kodu|kod|code|g:id|id|mpn)$/i,
  barcode: /^(barkod|barcode|gtin|ean|g:gtin|upc)$/i,
  nameTr: /^(urun_?adi|urunadi|ad|adi|isim|name|title|product_?name|baslik|g:title)$/i,
  descriptionTr: /^(aciklama|açıklama|description|detay|urun_?aciklama|g:description|content|icerik)$/i,
  brand: /^(marka|brand|g:brand|manufacturer|uretici)$/i,
  category: /^(kategori|category|kategori_?adi|category_?name|g:product_type|product_type|ana_?kategori)$/i,
  price: /^(fiyat|satis_?fiyati|price|sale_?price|g:price|g:sale_price|satisfiyati|indirimli_?fiyat|price1)$/i,
  compareAtPrice: /^(liste_?fiyati|piyasa_?fiyati|old_?price|list_?price|eski_?fiyat|market_?price)$/i,
  stock: /^(stok|stock|miktar|quantity|qty|adet|stok_?adedi|stok_?miktari|g:quantity|inventory)$/i,
  taxRate: /^(kdv|kdv_?orani|vat|tax|tax_?rate)$/i,
  images: /^(resim\d*|image\d*|picture\d*|images|resimler|g:image_link|g:additional_image_link|image_?link|img|foto|gorsel)$/i,
  weightGrams: /^(agirlik|weight|desi)$/i,
};

export interface XmlInspect {
  root: string; paths: XmlPathStat[]; itemPath: string; itemCount: number; itemFields: XmlPathStat[];
  variantCandidates: XmlPathStat[]; suggestion: XmlFeedSchema | null;
}

/** Structure of the XML: repeating elements (item path candidates), the fields under one item, and a first guess at the schema. */
export function inspectXml(root: XmlNode, itemPath?: string): XmlInspect {
  const docStats = pathStats([root], { prefix: root.name, maxPaths: 600 });
  const repeating = docStats.filter((p) => !p.path.includes("@") && p.count > 1 && !p.sample).sort((a, b) => b.count - a.count || a.path.length - b.path.length);
  // the product element: the most repeated element with child fields (a one-product feed: the element with the most leaf fields)
  const leafKids = (path: string) => docStats.filter((q) => q.sample && q.path.startsWith(`${path}/`) && !q.path.slice(path.length + 1).includes("/")).length;
  const containers = [{ path: root.name, count: 1, sample: "" }, ...docStats.filter((p) => !p.path.includes("@") && !p.sample)]
    .map((p) => ({ path: p.path, score: (p.count > 1 ? p.count * 1000 : 0) + leafKids(p.path) }))
    .filter((p) => p.score > 0).sort((a, b) => b.score - a.score || a.path.length - b.path.length);
  const guessItem = containers[0]?.path ?? root.name;
  const ip = itemPath?.trim() || guessItem;
  const items = selectItems(root, ip);
  const itemFields = pathStats(items.slice(0, 300), { maxPaths: 400 });
  // variant candidates: element lists repeated inside one item
  const variantCandidates = itemFields.filter((p) => !p.path.includes("@") && !p.sample && p.count > Math.max(1, Math.min(items.length, 300)));
  const leaf = (p: XmlPathStat) => p.path.split("/").pop()!.replace(/^@/, "");
  const fields: Record<string, XmlFieldMap> = {};
  for (const [field, re] of Object.entries(GUESS) as [keyof typeof GUESS, RegExp][]) {
    const hits = itemFields.filter((p) => p.sample && re.test(leaf(p)));
    if (!hits.length) continue;
    hits.sort((a, b) => a.path.split("/").length - b.path.split("/").length);
    if (field === "images") fields.images = { path: hits.map((h) => h.path).join("|") };
    else if (field === "descriptionTr") fields[field] = { path: hits[0]!.path, ops: [{ op: "stripHtml" }] };
    else fields[field] = { path: hits[0]!.path };
  }
  if (fields.sku && fields.nameTr && fields.price && !fields.key) fields.key = { path: fields.sku.path };
  let suggestion: XmlFeedSchema | null = null;
  try { suggestion = XmlFeedSchema.parse({ itemPath: ip, fields }); } catch { suggestion = null; }
  return { root: root.name, paths: repeating.slice(0, 50), itemPath: ip, itemCount: items.length, itemFields, variantCandidates, suggestion };
}

// ---------------------------------------------------------------- loading the XML

const FEED_MAX_BYTES = 25 * 1024 * 1024;
export const UPLOAD_DB_MAX_BYTES = 1_500_000;
const FEED_TIMEOUT_MS = 30_000;

/** Validates a feed URL: http(s), no credentials, public host (SSRF guard: no IP literals / internal names). */
export function checkFeedUrl(raw: string): URL {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new ApiError(400, "invalid_url", "The feed address is not a valid URL"); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new ApiError(400, "invalid_url", "Only http(s) feed addresses are allowed");
  if (u.username || u.password) throw new ApiError(400, "invalid_url", "Put no user name/password in the feed address (use the token the supplier gives in the link)");
  if (blockedHost(u.hostname)) throw new ApiError(400, "invalid_url", "This host is not allowed (use the supplier's public address)");
  return u;
}

/** Downloads a feed with a timeout, a byte cap and re-validated redirects. */
export async function fetchFeedBytes(raw: string, fetcher: typeof fetch = fetch): Promise<Uint8Array> {
  let url = checkFeedUrl(raw);
  for (let hop = 0; hop <= 3; hop++) {
    let res: Response;
    try { res = await fetcher(url.toString(), { redirect: "manual", signal: AbortSignal.timeout(FEED_TIMEOUT_MS), headers: { Accept: "application/xml, text/xml, */*", "User-Agent": "OpenShelf-xml-feed/1.0" } }); }
    catch { throw new ApiError(502, "fetch_failed", "Could not download the XML (timeout or network error)"); }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc || hop === 3) throw new ApiError(502, "fetch_failed", "Too many redirects");
      url = checkFeedUrl(new URL(loc, url).toString()); continue;
    }
    if (!res.ok) throw new ApiError(502, "fetch_failed", `The feed address answered HTTP ${res.status}`);
    if (Number(res.headers.get("content-length") ?? 0) > FEED_MAX_BYTES) throw new ApiError(413, "payload_too_large", "The XML is larger than 25 MB");
    if (!res.body) throw new ApiError(502, "fetch_failed", "Empty response");
    const reader = res.body.getReader(); const chunks: Uint8Array[] = []; let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.byteLength;
      if (n > FEED_MAX_BYTES) { await reader.cancel().catch(() => {}); throw new ApiError(413, "payload_too_large", "The XML is larger than 25 MB"); }
      chunks.push(value);
    }
    const out = new Uint8Array(n); let o = 0;
    for (const ch of chunks) { out.set(ch, o); o += ch.byteLength; }
    return out;
  }
  throw new ApiError(502, "fetch_failed", "Too many redirects");
}

export function parseFeedText(text: string): XmlNode {
  try { return parseXml(text); } catch (e) { if (e instanceof XmlError) throw new ApiError(422, "invalid_xml", `The file is not valid XML: ${e.message}`); throw e; }
}

/** Stores an uploaded XML for a feed: R2 when bound (up to 25 MB), else in the row (up to 1.5 MB). */
export async function storeUpload(env: Env, db: Db, feedId: string, name: string, bytes: Uint8Array) {
  if (bytes.byteLength > FEED_MAX_BYTES) throw new ApiError(413, "payload_too_large", "The XML is larger than 25 MB");
  const text = decodeXmlBytes(bytes);
  parseFeedText(text); // refuse broken files up front
  if (env.MEDIA) {
    const key = `xml-feeds/${feedId}.xml`;
    await env.MEDIA.put(key, text, { httpMetadata: { contentType: "application/xml; charset=utf-8" } });
    await db.update(xmlFeeds).set({ uploadKey: `r2:${key}`, uploadName: name.slice(0, 200), uploadXml: null, updatedAt: new Date() }).where(eq(xmlFeeds.id, feedId));
  } else {
    if (new TextEncoder().encode(text).byteLength > UPLOAD_DB_MAX_BYTES) throw new ApiError(413, "payload_too_large", "Without R2 storage an uploaded XML can be at most 1.5 MB: give the feed's URL instead");
    await db.update(xmlFeeds).set({ uploadKey: "db", uploadName: name.slice(0, 200), uploadXml: text, updatedAt: new Date() }).where(eq(xmlFeeds.id, feedId));
  }
}

/** The XML of a feed: downloaded from its URL, or its stored upload. */
export async function loadFeedXml(env: Env, feed: XmlFeedRow, fetcher?: typeof fetch): Promise<XmlNode> {
  if (feed.sourceUrl) return parseFeedText(decodeXmlBytes(await fetchFeedBytes(feed.sourceUrl, fetcher)));
  if (feed.uploadKey === "db" && feed.uploadXml) return parseFeedText(feed.uploadXml);
  if (feed.uploadKey?.startsWith("r2:") && env.MEDIA) {
    const obj = await env.MEDIA.get(feed.uploadKey.slice(3));
    if (obj) return parseFeedText(await obj.text());
  }
  throw new ApiError(400, "no_source", "This feed has no XML: give a URL or upload a file");
}

// ---------------------------------------------------------------- writing products

type Plan = { action: "create" | "update" | "unchanged" | "skip"; productId: string | null; reason?: string };

/** Which store product a draft belongs to: the product this feed wrote before (same key), else one with the same SKU, else the same slug. */
export async function findProduct(db: Db, feedId: string | null, d: XmlFeedDraft): Promise<string | null> {
  if (feedId) {
    const [l] = await db.select({ productId: xmlFeedLinks.productId }).from(xmlFeedLinks).where(and(eq(xmlFeedLinks.feedId, feedId), eq(xmlFeedLinks.externalKey, d.key))).limit(1);
    if (l) return l.productId;
  }
  const skus = d.variants.map((v) => v.sku);
  if (skus.length) {
    const [v] = await db.select({ productId: productVariants.productId }).from(productVariants).where(inArray(productVariants.sku, skus.slice(0, 90))).limit(1);
    if (v) return v.productId;
  }
  if (d.slug) {
    const [p] = await db.select({ id: products.id }).from(products).where(eq(products.slug, d.slug)).limit(1);
    if (p) return p.id;
  }
  return null;
}

/** What a run would do with each draft (preview): create, update or skip. Does not write. */
export async function planDraft(db: Db, feedId: string | null, schema: XmlFeedSchema, d: XmlFeedDraft): Promise<Plan> {
  if (d.problems.length) return { action: "skip", productId: null, reason: d.problems[0] };
  const pid = await findProduct(db, feedId, d);
  if (!pid) return schema.settings.createNew ? { action: "create", productId: null } : { action: "skip", productId: null, reason: "new products are not created" };
  if (schema.settings.updateExisting === "none") return { action: "skip", productId: pid, reason: "existing products are not updated" };
  return { action: "update", productId: pid };
}

/** The product as it is now, in the shape writeProduct takes (so an unchanged import writes nothing). */
function inputOf(p: ProductView): ProductInput {
  return {
    slug: p.slug, categoryId: p.categoryId, nameTr: p.nameTr, nameEn: p.nameEn, descriptionTr: p.descriptionTr, descriptionEn: p.descriptionEn, brand: p.brand,
    status: p.status as ProductInput["status"], seoTitle: p.seoTitle, seoDescription: p.seoDescription, seoOgMediaId: p.seoOgMediaId, seoOgImageUrl: p.seoOgImageUrl,
    seoNoindex: p.seoNoindex, seoCanonical: p.seoCanonical, taxRate: p.taxRate,
    variants: p.variants.map((v) => ({
      id: v.id, sku: v.sku, barcode: v.barcode, title: v.title, options: v.options, weightGrams: v.weightGrams, position: v.position, active: v.active,
      prices: { website: v.prices.website as number, trendyol: v.prices.trendyol }, compareAtPrice: v.compareAtPrice,
    })),
    images: p.images.map((i) => ({ id: i.id, mediaId: i.mediaId, url: i.mediaId ? null : i.url, alt: i.alt, position: i.position })),
  };
}

async function uniqueSlug(db: Db, base: string, sku: string, selfId: string | null): Promise<string> {
  const cands = [base, slugify(`${base}-${sku}`)];
  for (let i = 2; i < 50; i++) cands.push(`${base}-${i}`);
  for (const c of cands) {
    if (!c) continue;
    const [p] = await db.select({ id: products.id }).from(products).where(eq(products.slug, c)).limit(1);
    if (!p || p.id === selfId) return c;
  }
  return `${base}-${crypto.randomUUID().slice(0, 8)}`;
}

async function categoryId(db: Db, value: string | null, create: boolean, cache: Map<string, string | null>): Promise<string | null> {
  if (!value) return null;
  // "Ev > Mutfak > Bardak": the deepest part names the category
  const name = value.split(/\s*(?:>|\/|»|\|)\s*/).filter(Boolean).pop() ?? value;
  const k = name.toLocaleLowerCase("tr");
  if (cache.has(k)) return cache.get(k)!;
  const slug = slugify(name);
  const [hit] = await db.select({ id: categories.id }).from(categories)
    .where(or(eq(categories.slug, slug), eq(categories.nameTr, name), eq(categories.id, name))).limit(1);
  let id = hit?.id ?? null;
  if (!id && create && slug) { id = crypto.randomUUID(); await db.insert(categories).values({ id, slug, nameTr: name.slice(0, 200) }).onConflictDoNothing(); }
  cache.set(k, id);
  return id;
}

export interface WriteCtx { db: Db; d1: D1Database; feed: { id: string; name: string }; schema: XmlFeedSchema; runId: string; safety: number; catCache: Map<string, string | null> }

/** Creates or updates the store product for one draft. Returns what happened. */
export async function applyDraft(ctx: WriteCtx, d: XmlFeedDraft): Promise<Plan["action"]> {
  const { db, schema } = ctx; const s = schema.settings; const f = schema.fields;
  const link = async (productId: string) => {
    await db.insert(xmlFeedLinks).values({ feedId: ctx.feed.id, externalKey: d.key, productId, lastRunId: ctx.runId, lastSeenAt: new Date() })
      .onConflictDoUpdate({ target: [xmlFeedLinks.feedId, xmlFeedLinks.externalKey], set: { productId, lastRunId: ctx.runId, lastSeenAt: new Date() } });
  };
  if (d.problems.length) {
    // still in the XML (just broken this time): keep it "seen" so it is not treated as gone
    const pid = await findProduct(db, ctx.feed.id, d);
    if (pid) await link(pid);
    throw new Error(d.problems.join("; "));
  }
  const plan = await planDraft(db, ctx.feed.id, schema, d);
  if (plan.action === "skip" && !plan.productId) return "skip";
  if (plan.action === "skip") { await link(plan.productId!); return "skip"; }
  const note = `XML: ${ctx.feed.name}`.slice(0, 200);
  const catId = f.category ? await categoryId(db, d.category, s.createCategories, ctx.catCache) : undefined;

  if (plan.action === "create") {
    const first = d.variants[0]!;
    const input: ProductInput = {
      slug: await uniqueSlug(db, d.slug || slugify(d.nameTr) || slugify(first.sku), first.sku, null),
      categoryId: catId ?? null, nameTr: d.nameTr, nameEn: d.nameEn, descriptionTr: d.descriptionTr, descriptionEn: d.descriptionEn, brand: d.brand,
      status: (d.status as ProductInput["status"]) ?? s.defaultStatus, seoTitle: d.seoTitle, seoDescription: d.seoDescription, seoOgMediaId: null, seoOgImageUrl: null,
      seoNoindex: false, seoCanonical: null, taxRate: d.taxRate,
      variants: d.variants.map((v, i) => ({
        sku: v.sku, barcode: v.barcode, title: v.title, options: v.options, weightGrams: v.weightGrams, position: i, active: true,
        prices: { website: v.price!, trendyol: v.trendyolPrice }, compareAtPrice: v.compareAtPrice,
        ...(v.stock != null ? { stock: { total: v.stock } } : {}),
      })),
      images: d.images.map((url, i) => ({ url, mediaId: null, alt: null, position: i })),
    };
    const id = await writeProduct(db, ctx.d1, null, input, ctx.safety, note);
    await link(id);
    return "create";
  }

  // update
  const [row] = await db.select().from(products).where(eq(products.id, plan.productId!)).limit(1);
  if (!row) throw new Error("Product disappeared");
  const current = (await hydrateProducts(db, [row]))[0]!;
  const before = inputOf(current);
  const next: ProductInput = structuredClone(before);
  const all = s.updateExisting === "all";
  if (all) {
    const set = <K extends keyof ProductInput>(k: K, mapped: unknown, v: ProductInput[K] | null) => { if (mapped && v != null) next[k] = v as ProductInput[K]; };
    set("nameTr", f.nameTr, d.nameTr || null); set("nameEn", f.nameEn, d.nameEn); set("descriptionTr", f.descriptionTr, d.descriptionTr); set("descriptionEn", f.descriptionEn, d.descriptionEn);
    set("brand", f.brand, d.brand); set("status", f.status, d.status as ProductInput["status"] | null); set("taxRate", f.taxRate, d.taxRate);
    set("seoTitle", f.seoTitle, d.seoTitle); set("seoDescription", f.seoDescription, d.seoDescription);
    if (f.category && catId) next.categoryId = catId;
    if (f.slug && d.slug && d.slug !== next.slug) next.slug = await uniqueSlug(db, d.slug, d.variants[0]!.sku, current.id);
    // photos uploaded in the panel are never replaced by feed links; link-only galleries follow the XML
    if (f.images && d.images.length && !current.images.some((i) => i.mediaId) && JSON.stringify(current.images.map((i) => i.url)) !== JSON.stringify(d.images)) {
      next.images = d.images.map((url, i) => ({ url, mediaId: null, alt: null, position: i }));
    }
  }
  let changedStock = false;
  for (const dv of d.variants) {
    const ex = next.variants.find((v) => v.sku === dv.sku);
    if (!ex) {
      if (!all) continue; // price/stock-only updates never add variants
      next.variants.push({ sku: dv.sku, barcode: dv.barcode, title: dv.title, options: dv.options, weightGrams: dv.weightGrams, position: next.variants.length, active: true,
        prices: { website: dv.price!, trendyol: dv.trendyolPrice }, compareAtPrice: dv.compareAtPrice, ...(dv.stock != null ? { stock: { total: dv.stock } } : {}) });
      continue;
    }
    if (dv.price != null) ex.prices.website = dv.price;
    if (f.compareAtPrice) ex.compareAtPrice = dv.compareAtPrice; // mapped but empty in the XML = no strike-through price any more
    if (dv.trendyolPrice != null) ex.prices.trendyol = dv.trendyolPrice;
    if (dv.stock != null) {
      const cur = current.variants.find((v) => v.id === ex.id)!.stock.total;
      const total = Math.max(dv.stock, current.variants.find((v) => v.id === ex.id)!.stock.reserved); // never below what open orders hold
      if (total !== cur) { ex.stock = { total }; changedStock = true; }
    }
    if (all) {
      if (f.barcode && dv.barcode != null) ex.barcode = dv.barcode;
      if (f.variantTitle && dv.title != null) ex.title = dv.title;
      if (f.weightGrams && dv.weightGrams != null) ex.weightGrams = dv.weightGrams;
      if (schema.options.length && dv.options) ex.options = { ...(ex.options ?? {}), ...dv.options };
      if (!ex.active) ex.active = true; // back in the feed
    }
  }
  if (!changedStock && JSON.stringify(stripStock(next)) === JSON.stringify(stripStock(before))) { await link(current.id); return "unchanged"; }
  await writeProduct(db, ctx.d1, current.id, next, ctx.safety, note);
  await link(current.id);
  return "update";
}
const stripStock = (p: ProductInput) => ({ ...p, variants: p.variants.map(({ stock: _s, ...v }) => v) });

/** Products this feed wrote earlier that were not in this run's XML: zero their stock or archive them. Returns how many were handled. */
export async function handleMissing(db: Db, feedId: string, runId: string, mode: "keep" | "zeroStock" | "archive", note: string): Promise<number> {
  if (mode === "keep") return 0;
  const gone = await db.select({ productId: xmlFeedLinks.productId }).from(xmlFeedLinks)
    .where(and(eq(xmlFeedLinks.feedId, feedId), or(isNull(xmlFeedLinks.lastRunId), ne(xmlFeedLinks.lastRunId, runId)))).limit(500);
  const ids = [...new Set(gone.map((g) => g.productId))];
  if (!ids.length) return 0;
  if (mode === "archive") { await db.update(products).set({ status: "archived", updatedAt: new Date() }).where(and(inArray(products.id, ids), ne(products.status, "archived"))); return ids.length; }
  const rows = await db.select({ variantId: inventory.variantId, total: inventory.total, reserved: inventory.reserved }).from(inventory)
    .innerJoin(productVariants, eq(productVariants.id, inventory.variantId)).where(inArray(productVariants.productId, ids));
  for (const r of rows) {
    const target = Math.max(0, r.reserved); // never below what open orders hold
    if (r.total > target) await adjustInventory(db, r.variantId, target - r.total, note).catch(() => {});
  }
  return ids.length;
}

// ---------------------------------------------------------------- runs

export const RUN_CHUNK = 25;
/** A "running" run with no progress for this long is considered abandoned (tab closed, job lost) and may be replaced. */
const STALE_RUN_MS = 30 * 60_000;
const MAX_ERRORS = 100;

export const parseSchema = (raw: unknown): XmlFeedSchema => XmlFeedSchema.parse(raw);

export function runIsActive(run: XmlFeedRunResult | null | undefined, now = Date.now()): boolean {
  return !!run && run.state === "running" && now - Date.parse(run.updatedAt ?? run.startedAt) < STALE_RUN_MS;
}

/**
 * Processes one chunk of a feed run (RUN_CHUNK products from `offset`) and stores the progress in xml_feeds.last_run.
 * The XML is read again for every chunk, so a run never holds state between requests/jobs and every chunk stays well inside
 * Worker limits. Returns the next offset, or null when the run is finished.
 */
export async function runFeedChunk(env: Env, db: Db, feed: XmlFeedRow, opts: { runId?: string; offset?: number; trigger: "manual" | "schedule"; fetcher?: typeof fetch }):
  Promise<{ run: XmlFeedRunResult; next: number | null }> {
  const offset = Math.max(0, opts.offset ?? 0);
  const prev = feed.lastRun as XmlFeedRunResult | null;
  const starting = !opts.runId || offset === 0;
  if (starting && runIsActive(prev) && prev!.runId !== opts.runId) throw new ApiError(409, "run_in_progress", "This feed is already being imported");
  if (!starting && prev?.runId !== opts.runId) throw new ApiError(409, "run_replaced", "This run is no longer the feed's current run");
  const runId = opts.runId ?? crypto.randomUUID();
  const run: XmlFeedRunResult = starting
    ? { runId, state: "running", trigger: opts.trigger, startedAt: new Date().toISOString(), total: 0, processed: 0, created: 0, updated: 0, unchanged: 0, skipped: 0, missing: 0, errors: [] }
    : { ...prev!, state: "running" };
  const save = async () => { run.updatedAt = new Date().toISOString(); await db.update(xmlFeeds).set({ lastRun: run, lastRunAt: new Date() }).where(eq(xmlFeeds.id, feed.id)); };
  if (starting) await save();
  try {
    const schema = parseSchema(feed.schema);
    const root = await loadFeedXml(env, feed, opts.fetcher);
    const { drafts } = buildDrafts(root, schema);
    run.total = drafts.length;
    const safety = (await getSettings(db, "checkout")).safetyStock;
    const ctx: WriteCtx = { db, d1: env.DB, feed, schema, runId, safety, catCache: new Map() };
    const slice = drafts.slice(offset, offset + RUN_CHUNK);
    for (const d of slice) {
      try {
        const a = await applyDraft(ctx, d);
        if (a === "create") run.created++; else if (a === "update") run.updated++; else if (a === "unchanged") run.unchanged++; else run.skipped++;
      } catch (e) {
        run.skipped++;
        if (run.errors.length < MAX_ERRORS) run.errors.push({ key: d.key, message: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
      }
      run.processed++;
    }
    const next = offset + RUN_CHUNK < drafts.length ? offset + RUN_CHUNK : null;
    if (next == null) {
      // only a complete, successful read may treat absent products as gone
      run.missing = await handleMissing(db, feed.id, runId, schema.settings.missing, `XML: ${feed.name} (not in feed)`);
      run.state = "done"; run.finishedAt = new Date().toISOString();
    }
    await save();
    return { run, next };
  } catch (e) {
    run.state = "failed"; run.finishedAt = new Date().toISOString();
    run.error = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    await save();
    throw e;
  }
}

/** Feeds whose automatic sync is due (hourly: every hour; daily: once a day at 03:00 UTC = 06:00 TR). */
export function syncDue(autoSync: string, now: Date): boolean {
  if (now.getUTCMinutes() !== 0) return false;
  return autoSync === "hourly" || (autoSync === "daily" && now.getUTCHours() === 3);
}
