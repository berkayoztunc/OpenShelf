import { describe, expect, it, vi } from "vitest";
import { jobHandlers, loadStockCheck, ORDERS_CURSOR_KEY, STOCK_CHECK_KEY, trendyolConfigSchema } from "../src";
import { makeDb, seedProduct, seedVariants } from "./db";

const CREDS = { config: { supplierId: "12345" }, secrets: { apiKey: "abcd", apiSecret: "abcd" } };
function setup(quantity: number, opts: { autoFixStock?: boolean; active?: boolean } = {}) {
  const { db, raw } = makeDb(); seedProduct(raw); seedVariants(raw, 2);
  for (const i of [1, 2]) raw.prepare("INSERT INTO product_mappings (id, variant_id, provider, external_sku, external_barcode) VALUES (?,?,?,?,?)").run(`m${i}`, `v${i}`, "trendyol", `SKU${i}`, `BC${i}`);
  raw.prepare("UPDATE channel_listings SET last_synced_at = unixepoch() - 7200").run();
  const variant = (barcode: string, q: number) => ({ barcode, quantity: q, salePrice: 1, active: opts.active ?? true });
  // two pages: the second one must be read too
  const fetchProducts = vi.fn(async (cursor?: string) => cursor
    ? { products: [{ externalId: "2", title: "B", images: [], variants: [variant("BC1", quantity)] }] }
    : { products: [{ externalId: "1", title: "A", images: [], variants: [variant("OTHER", 3)] }], nextCursor: "1" });
  const log = vi.fn(async () => {});
  const ctx = { db, env: {}, getAdapter: async () => ({ fetchProducts, autoFixStock: opts.autoFixStock }), log } as any;
  const run = (id = "j1") => jobHandlers["trendyol.stock_check"]!({ id, payload: {} } as any, ctx);
  const pushes = () => (raw.prepare("SELECT payload FROM outbox_jobs WHERE kind = 'trendyol.stock_push'").all() as any[]).map((r) => JSON.parse(r.payload));
  /** move the stored check into the past, as if the next hour had come */
  const age = () => {
    const c = JSON.parse((raw.prepare("SELECT value FROM sync_cursors WHERE key = ?").get(STOCK_CHECK_KEY) as any).value); const back = new Date(Date.now() - 3600_000).toISOString();
    raw.prepare("UPDATE sync_cursors SET value = ? WHERE key = ?").run(JSON.stringify({ ...c, at: back, items: c.items.map((i: any) => ({ ...i, since: back })) }), STOCK_CHECK_KEY);
  };
  const imported = () => raw.prepare("INSERT OR REPLACE INTO sync_cursors (key, value, updated_at) VALUES (?, '\"x\"', unixepoch())").run(ORDERS_CURSOR_KEY);
  return { db, raw, run, log, pushes, age, imported };
}

describe("stock check against the real Trendyol quantities", () => {
  it("finds a quantity changed on Trendyol's side, once in the log, and writes nothing by default", async () => {
    const s = setup(14, {});
    await s.run();
    const c = await loadStockCheck(s.db);
    expect(c).toMatchObject({ checked: 1, items: [{ variantId: "v1", productId: "p1", local: 8, remote: 14, seen: 1 }] });
    expect(c!.items[0]!.name).toContain("Local P1");
    expect(s.log).toHaveBeenCalledTimes(1);
    s.age(); s.imported(); await s.run("j2");
    expect((await loadStockCheck(s.db))!.items[0]!.seen).toBe(2);
    expect(s.log).toHaveBeenCalledTimes(1); // known difference: not logged again
    expect(s.pushes()).toEqual([]);
  });
  it("equal stock and archived listings are not differences", async () => {
    const same = setup(8); await same.run(); expect((await loadStockCheck(same.db))!.items).toEqual([]);
    const archived = setup(0, { active: false }); await archived.run(); expect(await loadStockCheck(archived.db)).toMatchObject({ checked: 0, items: [] });
  });
  it("leaves a listing pushed a moment ago for the next check", async () => {
    const s = setup(14); s.raw.prepare("UPDATE channel_listings SET last_synced_at = unixepoch()").run();
    await s.run(); expect((await loadStockCheck(s.db))!.items).toEqual([]);
  });
  it("auto correction needs a second sighting and an order import in between", async () => {
    const s = setup(14, { autoFixStock: true });
    await s.run(); expect(s.pushes()).toEqual([]);
    s.age(); await s.run("j2"); expect(s.pushes()).toEqual([]); // orders were not imported since
    s.age(); s.imported(); await s.run("j3"); expect(s.pushes()).toEqual([{ variantIds: ["v1"] }]);
  });
  it("the setting is off unless turned on", () => {
    expect(trendyolConfigSchema.parse(CREDS).config.autoFixStock).toBe(false);
  });
});
