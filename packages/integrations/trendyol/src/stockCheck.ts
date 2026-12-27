import { eq } from "drizzle-orm";
import { outboxJobs, syncCursors } from "@openshelf/db";
import type { MarketplaceProvider } from "@openshelf/integration-sdk";
import { MAX_QUANTITY } from "./endpoints";
import { loadStockRows, ORDERS_CURSOR_KEY, type JobHandler } from "./handlers";

/** Result of the last comparison with the stock Trendyol REALLY shows (small JSON in sync_cursors). */
export const STOCK_CHECK_KEY = "trendyol:stock:check";
export interface StockCheckItem {
  variantId: string; productId: string; sku?: string; name: string; local: number; remote: number;
  /** when this exact pair of numbers was first seen, and in how many checks in a row */
  since: string; seen: number;
}
export interface StockCheck { at: string; checked: number; items: StockCheckItem[] }

/** A push needs a moment to show up on Trendyol: listings pushed this recently are left for the next check. */
export const SETTLE_MS = 10 * 60_000;
/** A difference must survive this long (and a second check) before it may be corrected automatically. */
export const CONFIRM_MS = 30 * 60_000;

export async function loadStockCheck(db: any): Promise<StockCheck | null> {
  const r = (await db.select().from(syncCursors).where(eq(syncCursors.key, STOCK_CHECK_KEY)).limit(1))[0];
  try { return r ? JSON.parse(r.value) as StockCheck : null; } catch { return null; }
}

/** Reads the whole seller catalog and compares its quantities with the sellable stock here. Writes nothing. */
export async function compareStock(db: any, provider: MarketplaceProvider, prev: StockCheck | null, now: Date): Promise<StockCheck> {
  const remote = new Map<string, number>();
  let cursor: string | undefined;
  do {
    const page = await provider.fetchProducts!(cursor);
    for (const p of page.products) for (const v of p.variants) if (v.active) remote.set(v.barcode, v.quantity); // archived listings show 0
    cursor = page.nextCursor;
  } while (cursor);

  const before = new Map((prev?.items ?? []).map((i) => [i.variantId, i]));
  const items: StockCheckItem[] = []; let checked = 0;
  for (const r of await loadStockRows(db)) {
    const there = r.barcode ? remote.get(r.barcode) : undefined;
    if (there === undefined) continue;
    if (r.lastSyncedAt && now.getTime() - r.lastSyncedAt.getTime() < SETTLE_MS) continue;
    checked++;
    const here = Math.min(r.available, MAX_QUANTITY);
    if (here === there) continue;
    const old = before.get(r.variantId);
    const same = old && old.local === here && old.remote === there;
    items.push({ variantId: r.variantId, productId: r.productId ?? "", sku: r.sku, name: r.name, local: here, remote: there, since: same ? old.since : now.toISOString(), seen: same ? old.seen + 1 : 1 });
  }
  return { at: now.toISOString(), checked, items: items.sort((a, b) => Math.abs(b.remote - b.local) - Math.abs(a.remote - a.local)) };
}

/**
 * payload: {}. The push sweep only compares with what WE last sent, so a quantity typed into Trendyol's own panel is invisible to it.
 * This job reads the real numbers and stores the differences for the panel. Only when the integration setting `autoFixStock` is on
 * is the stock here written back, and then only for a difference that held for two checks with an order import in between
 * (otherwise a Trendyol sale that is not imported yet would be undone and the product oversold).
 */
export const stockCheckJob: JobHandler = async (job, ctx) => {
  const provider = (await ctx.getAdapter("trendyol").catch(() => null)) as MarketplaceProvider | null;
  if (!provider?.fetchProducts) { await ctx.log("info", "trendyol.stock_check: trendyol not enabled"); return; }
  const now = new Date();
  const prev = await loadStockCheck(ctx.db);
  const res = await compareStock(ctx.db, provider, prev, now);
  const value = JSON.stringify(res);
  await ctx.db.insert(syncCursors).values({ key: STOCK_CHECK_KEY, value }).onConflictDoUpdate({ target: syncCursors.key, set: { value, updatedAt: now } });

  const known = new Set((prev?.items ?? []).map((i) => i.variantId));
  const fresh = res.items.filter((i) => !known.has(i.variantId));
  if (fresh.length) await ctx.log("warn", "trendyol.stock_check: stock on Trendyol differs from the stock here", { count: fresh.length, sample: fresh.slice(0, 20).map((i) => ({ sku: i.sku, here: i.local, trendyol: i.remote })) });

  if (!provider.autoFixStock || !prev) return;
  const cur = (await ctx.db.select().from(syncCursors).where(eq(syncCursors.key, ORDERS_CURSOR_KEY)).limit(1))[0];
  if (!cur || new Date(cur.updatedAt).getTime() <= new Date(prev.at).getTime()) return; // no order import since the last check
  const confirmed = res.items.filter((i) => i.seen >= 2 && now.getTime() - new Date(i.since).getTime() >= CONFIRM_MS);
  if (!confirmed.length) return;
  await ctx.db.insert(outboxJobs).values({ id: crypto.randomUUID(), kind: "trendyol.stock_push", dedupeKey: `trendyol.stock_push:after-check:${job.id}`, payload: { variantIds: confirmed.map((i) => i.variantId) } }).onConflictDoNothing();
  await ctx.log("warn", "trendyol.stock_check: stock here written to Trendyol", { count: confirmed.length, sample: confirmed.slice(0, 20).map((i) => ({ sku: i.sku, here: i.local, trendyol: i.remote })) });
};
