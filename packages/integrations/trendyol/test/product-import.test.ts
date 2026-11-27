import { describe, it, expect, vi } from "vitest";
import { eq } from "drizzle-orm";
import { categories, channelListings, channelPrices, inventory, inventoryMovements, outboxJobs, productImages, productMappings, productVariants, products, syncCursors } from "@openshelf/db";
import { applyTrendyolProducts, factory, jobHandlers, loadImportStatus, mapContent, PRODUCTS_STATUS_KEY } from "../src";
import { makeDb, seedProduct, seedVariants } from "./db";

const creds = (sot?: string) => ({ config: { supplierId: "12345", ...(sot ? { sourceOfTruth: sot } : {}) }, secrets: { apiKey: "key1", apiSecret: "sec1" } });
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s });
const now = () => new Date("2026-01-10T00:00:00Z");
const provider = (f: any, sot?: string) => factory.create(creds(sot), { fetch: f, now, sleep: async () => {} } as any);
const ctxOf = (db: any, p: any) => ({ db, env: {}, getAdapter: async () => p, log: vi.fn(async () => {}) });

const content = (id: number, variants: any[], extra: any = {}) => ({
  contentId: id, productMainId: `MAIN${id}`, title: `Local Çiçeği ${id}`, description: "desc", brand: { id: 1, name: "Marka" }, category: { id: 2, name: "Giyim" },
  images: [{ url: "https://cdn.dsmcdn.com/a.jpg" }, { url: "http://insecure/b.jpg" }], variants, ...extra,
});
const variant = (barcode: string, qty: number, sale = 199.9, list = 249.9, extra: any = {}) => ({
  barcode, stockCode: `S-${barcode}`, vatRate: 20, attributes: [{ attributeName: "Beden", attributeValue: "M" }],
  stock: { quantity: qty }, price: { salePrice: sale, listPrice: list }, archived: false, blacklisted: false, ...extra,
});

describe("mapContent", () => {
  it("maps minor units, https-only images and variant options", () => {
    const m = mapContent(content(1, [variant("B1", 5)]));
    expect(m.externalId).toBe("1");
    expect(m.images).toEqual(["https://cdn.dsmcdn.com/a.jpg"]);
    expect(m.variants[0]).toMatchObject({ barcode: "B1", quantity: 5, salePrice: 19990, listPrice: 24990, options: { Beden: "M" }, active: true });
  });
  it("list price never below sale price; archived variant inactive", () => {
    const m = mapContent(content(1, [variant("B1", 1, 100, 50, { archived: true })]));
    expect(m.variants[0]).toMatchObject({ salePrice: 10000, listPrice: 10000, active: false });
  });
});

describe("fetchProducts", () => {
  it("pages through approved products with page cursor", async () => {
    const f = vi.fn(async (_url: string, _init?: unknown) => json({ content: [content(1, [variant("B1", 1)])], totalPages: 2, page: 0 }));
    const r = await provider(f).fetchProducts();
    expect(String(f.mock.calls[0]![0])).toContain("/product/sellers/12345/products/approved?page=0&size=100");
    expect(r.nextCursor).toBe("1");
    const f2 = vi.fn(async () => json({ content: [content(2, [variant("B2", 1)])], totalPages: 2, page: 1 }));
    expect((await provider(f2).fetchProducts("1")).nextCursor).toBeUndefined();
  });
});

describe("applyTrendyolProducts", () => {
  it("link-only (source local): links by barcode, never touches stock/price/content", async () => {
    const { db, raw } = makeDb(); seedProduct(raw); seedVariants(raw);
    const r = await applyTrendyolProducts(db, [mapContent(content(1, [variant("BC1", 99, 1, 2)]))], { sourceOfTruth: "local", createMissing: false, dryRun: false });
    expect(r).toMatchObject({ linked: 1, created: 0, updated: 0, skipped: 0 });
    expect((await db.select().from(productMappings))[0]).toMatchObject({ variantId: "v1", externalBarcode: "BC1", externalId: "1" });
    expect((await db.select().from(inventory).where(eq(inventory.variantId, "v1")))[0]!.total).toBe(10);
    expect((await db.select().from(channelPrices).where(eq(channelPrices.variantId, "v1")))[0]!.price).toBe(10990);
    expect((await db.select().from(products))[0]!.nameTr).toBe("Local P1");
  });

  it("refuses a NEW barcode link when the names share no word, reports it and creates nothing; existing mappings stay", async () => {
    const { db, raw } = makeDb(); seedProduct(raw); seedVariants(raw);
    const remote = [mapContent(content(1, [variant("BC1", 18, 1190, 1190)], { title: "Taşlı Makrome Kısa Askı" }))];
    const suspect: any[] = [];
    const r = await applyTrendyolProducts(db, remote, { sourceOfTruth: "local", createMissing: true, dryRun: false, suspect });
    expect(r).toMatchObject({ linked: 0, created: 0, skipped: 1 });
    expect(suspect).toEqual([expect.objectContaining({ barcode: "BC1", variantId: "v1", remoteTitle: "Taşlı Makrome Kısa Askı" })]);
    expect(await db.select().from(productMappings)).toEqual([]);
    expect((await db.select().from(products)).map((x: any) => x.id)).toEqual(["p1"]);
    // a mapping the admin made on purpose is kept even when the names differ
    await db.insert(productMappings).values({ id: "m1", variantId: "v1", provider: "trendyol", externalBarcode: "BC1", externalId: "1" });
    const again: any[] = [];
    expect(await applyTrendyolProducts(db, remote, { sourceOfTruth: "local", createMissing: false, dryRun: false, suspect: again })).toMatchObject({ linked: 1, skipped: 0 });
    expect(again).toEqual([]);
  });

  it("KDV: fills the product's rate from Trendyol only where it has none; new products get it too", async () => {
    const { db, raw } = makeDb(); seedProduct(raw); seedVariants(raw);
    await applyTrendyolProducts(db, [mapContent(content(1, [variant("BC1", 1, 1, 2, { vatRate: 10 })])), mapContent(content(7, [variant("NEW7", 1, 1, 2, { vatRate: 10 })]))], { sourceOfTruth: "local", createMissing: true, dryRun: false });
    expect((await db.select().from(products).where(eq(products.id, "p1")))[0]!.taxRate).toBe(10);
    expect((await db.select().from(products).where(eq(products.id, "ty-7")))[0]!.taxRate).toBe(10);
    // our own rate wins over Trendyol's; an unknown Trendyol rate is ignored
    await db.update(products).set({ taxRate: 20 }).where(eq(products.id, "p1"));
    await applyTrendyolProducts(db, [mapContent(content(1, [variant("BC1", 1, 1, 2, { vatRate: 10 })]))], { sourceOfTruth: "local", createMissing: false, dryRun: false });
    expect((await db.select().from(products).where(eq(products.id, "p1")))[0]!.taxRate).toBe(20);
    await applyTrendyolProducts(db, [mapContent(content(8, [variant("NEW8", 1, 1, 2, { vatRate: 18 })]))], { sourceOfTruth: "local", createMissing: true, dryRun: false });
    expect((await db.select().from(products).where(eq(products.id, "ty-8")))[0]!.taxRate).toBeNull();
  });

  it("matches by sku == stockCode when barcode differs", async () => {
    const { db, raw } = makeDb(); seedProduct(raw); seedVariants(raw);
    const m = mapContent(content(1, [variant("OTHER", 1)])); m.variants[0]!.stockCode = "SKU2";
    const r = await applyTrendyolProducts(db, [m], { sourceOfTruth: "local", createMissing: false, dryRun: false });
    expect(r.linked).toBe(1);
    expect((await db.select().from(productMappings))[0]!.variantId).toBe("v2");
  });

  it("source trendyol: overwrites stock via ledger (keeping reserved+safety), prices and content", async () => {
    const { db, raw } = makeDb(); seedProduct(raw); seedVariants(raw); // v1 total 10 reserved 1 safety 1
    const r = await applyTrendyolProducts(db, [mapContent(content(1, [variant("BC1", 5, 150, 200)]))], { sourceOfTruth: "trendyol", createMissing: false, dryRun: false });
    expect(r).toMatchObject({ linked: 1, updated: 1, stockChanged: 1 });
    const inv = (await db.select().from(inventory).where(eq(inventory.variantId, "v1")))[0]!;
    expect(inv.total - inv.reserved - inv.safetyStock).toBe(5); // available == Trendyol quantity
    const mv = (await db.select().from(inventoryMovements))[0]!;
    expect(mv).toMatchObject({ variantId: "v1", reason: "trendyol_sync", delta: inv.total - 10 });
    const prices = await db.select().from(channelPrices).where(eq(channelPrices.variantId, "v1"));
    expect(prices.map((p) => [p.channel, p.price, p.compareAtPrice]).sort()).toEqual([["trendyol", 15000, 20000], ["website", 15000, 20000]]);
    expect((await db.select().from(products))[0]).toMatchObject({ nameTr: "Local Çiçeği 1", brand: "Marka" });
    expect((await db.select().from(productImages)).map((i) => i.url)).toEqual(["https://cdn.dsmcdn.com/a.jpg"]);
    expect((await db.select().from(channelListings).where(eq(channelListings.variantId, "v1")))[0]!.lastSyncedStock).toBe(5);
  });

  it("is idempotent: second run changes no stock and writes no extra movement", async () => {
    const { db, raw } = makeDb(); seedProduct(raw); seedVariants(raw);
    const rem = [mapContent(content(1, [variant("BC1", 5)]))];
    await applyTrendyolProducts(db, rem, { sourceOfTruth: "trendyol", createMissing: false, dryRun: false });
    const r2 = await applyTrendyolProducts(db, rem, { sourceOfTruth: "trendyol", createMissing: false, dryRun: false });
    expect(r2.stockChanged).toBe(0);
    expect(await db.select().from(inventoryMovements)).toHaveLength(1);
    expect(await db.select().from(productMappings)).toHaveLength(1);
  });

  it("createMissing: creates a DRAFT product with variants, stock, prices, images, category and mapping; re-run does not duplicate", async () => {
    const { db } = makeDb();
    const rem = [mapContent(content(7, [variant("NEW1", 4), variant("NEW2", 0)]))];
    const r = await applyTrendyolProducts(db, rem, { sourceOfTruth: "local", createMissing: true, dryRun: false });
    expect(r).toMatchObject({ created: 2, linked: 0 });
    const p = (await db.select().from(products))[0]!;
    expect(p).toMatchObject({ id: "ty-7", status: "draft", nameTr: "Local Çiçeği 7", slug: "local-cicegi-7-7" });
    expect(p.categoryId).toBeTruthy();
    expect((await db.select().from(productVariants)).map((v) => v.sku).sort()).toEqual(["S-NEW1", "S-NEW2"]);
    expect((await db.select().from(inventory).where(eq(inventory.variantId, "tyv-NEW1")))[0]!.total).toBe(4);
    expect((await db.select().from(channelPrices))).toHaveLength(4);
    expect(await db.select().from(productMappings)).toHaveLength(2);
    const r2 = await applyTrendyolProducts(db, rem, { sourceOfTruth: "local", createMissing: true, dryRun: false });
    expect(r2.created).toBe(0); expect(r2.linked).toBe(2);
    expect(await db.select().from(products)).toHaveLength(1);
    expect(await db.select().from(productVariants)).toHaveLength(2);
  });

  it("unmatched variants are skipped without createMissing", async () => {
    const { db } = makeDb();
    const r = await applyTrendyolProducts(db, [mapContent(content(1, [variant("X", 1)]))], { sourceOfTruth: "local", createMissing: false, dryRun: false });
    expect(r).toMatchObject({ skipped: 1, created: 0 });
    expect(await db.select().from(products)).toHaveLength(0);
  });

  it("dryRun counts but writes nothing", async () => {
    const { db, raw } = makeDb(); seedProduct(raw); seedVariants(raw);
    const r = await applyTrendyolProducts(db, [mapContent(content(1, [variant("BC1", 5), variant("NEW", 1)]))], { sourceOfTruth: "trendyol", createMissing: true, dryRun: true });
    expect(r).toMatchObject({ linked: 1, created: 1 });
    expect(await db.select().from(productMappings)).toHaveLength(0);
    expect(await db.select().from(inventoryMovements)).toHaveLength(0);
    expect(await db.select().from(products)).toHaveLength(1);
  });

  it("duplicate stock codes within one run create only one variant", async () => {
    const { db } = makeDb();
    const a = mapContent(content(1, [variant("A1", 1)])); const b = mapContent(content(2, [variant("A2", 1)]));
    a.variants[0]!.stockCode = "DUP"; b.variants[0]!.stockCode = "DUP";
    const r = await applyTrendyolProducts(db, [a, b], { sourceOfTruth: "local", createMissing: true, dryRun: false });
    expect(r).toMatchObject({ created: 1, skipped: 1 });
  });
});

describe("categories", () => {
  const tree = [{ externalId: "1", parentId: null, name: "Giyim" }, { externalId: "2", parentId: "1", name: "Erkek Giyim" }, { externalId: "411", parentId: "2", name: "Tişört" }, { externalId: "9", parentId: "1", name: "Kadın Giyim" }];
  const prod = (cid = 411, name = "Tişört") => mapContent(content(5, [variant("CAT1", 1)], { category: { id: cid, name } }));
  const opts = (fetchCategories: any) => ({ sourceOfTruth: "local" as const, createMissing: true, dryRun: false, fetchCategories });

  it("creates the leaf and ALL ancestors (parents first), only the ones needed, and assigns the leaf", async () => {
    const { db } = makeDb(); const fetchCategories = vi.fn(async () => tree);
    const r = await applyTrendyolProducts(db, [prod()], opts(fetchCategories));
    expect(r.categories).toBe(3);
    const rows = await db.select().from(categories);
    expect(Object.fromEntries(rows.map((c) => [c.id, c.parentId]))).toEqual({ "ty-cat-1": null, "ty-cat-2": "ty-cat-1", "ty-cat-411": "ty-cat-2" });
    expect(rows.find((c) => c.id === "ty-cat-411")!.slug).toBe("tisort-411");
    expect((await db.select().from(products))[0]!.categoryId).toBe("ty-cat-411");
  });

  it("does not refetch the tree once the categories exist", async () => {
    const { db } = makeDb(); const fetchCategories = vi.fn(async () => tree);
    await applyTrendyolProducts(db, [prod()], opts(fetchCategories));
    const r = await applyTrendyolProducts(db, [prod()], opts(fetchCategories));
    expect(fetchCategories).toHaveBeenCalledTimes(1);
    expect(r.categories).toBe(0);
  });

  it("reuses a local category with the same name instead of creating one", async () => {
    const { db, raw } = makeDb();
    raw.prepare("INSERT INTO categories (id, slug, name_tr) VALUES ('mine','tisortler','tişört')").run();
    const fetchCategories = vi.fn(async () => tree);
    const r = await applyTrendyolProducts(db, [prod()], opts(fetchCategories));
    expect(r.categories).toBe(0); expect(fetchCategories).not.toHaveBeenCalled();
    expect((await db.select().from(products))[0]!.categoryId).toBe("mine");
  });

  it("falls back to a flat category when the tree cannot be fetched", async () => {
    const { db } = makeDb();
    const r = await applyTrendyolProducts(db, [prod()], opts(vi.fn(async () => { throw new Error("boom"); })));
    expect(r.categories).toBe(1);
    expect((await db.select().from(categories))[0]).toMatchObject({ id: "ty-cat-411", parentId: null, nameTr: "Tişört" });
  });

  it("source trendyol moves linked products to the Trendyol category", async () => {
    const { db, raw } = makeDb(); seedProduct(raw); seedVariants(raw);
    const m = mapContent(content(1, [variant("BC1", 5)], { category: { id: 9, name: "Kadın Giyim" } }));
    await applyTrendyolProducts(db, [m], { sourceOfTruth: "trendyol", createMissing: false, dryRun: false, fetchCategories: async () => tree });
    expect((await db.select().from(products))[0]!.categoryId).toBe("ty-cat-9");
    expect((await db.select().from(categories)).map((c) => c.id).sort()).toEqual(["ty-cat-1", "ty-cat-9"]);
  });
});

describe("trendyol.import_products job", () => {
  it("processes a page, chains the next page and records final status", async () => {
    const { db } = makeDb();
    let call = 0;
    const f = vi.fn(async () => json({ content: [content(++call, [variant(`PB${call}`, 3)])], totalPages: 2 }));
    const p = provider(f, "trendyol");
    const h = jobHandlers["trendyol.import_products"]!;
    await h({ id: "j1", kind: "k", payload: { runId: "run1", createMissing: true }, attempts: 1 }, ctxOf(db, p));
    expect((await loadImportStatus(db))!.state).toBe("running");
    const next = (await db.select().from(outboxJobs))[0]!;
    expect(next).toMatchObject({ kind: "trendyol.import_products", dedupeKey: "trendyol.import_products:run1:1" });
    await h({ id: "j2", kind: "k", payload: next.payload as any, attempts: 1 }, ctxOf(db, p));
    const st = (await loadImportStatus(db))!;
    expect(st).toMatchObject({ state: "done", sourceOfTruth: "local", createMissing: true });
    expect(st.totals).toMatchObject({ pages: 2, contents: 2, created: 2 });
    expect(await db.select().from(outboxJobs)).toHaveLength(1); // no third page
  });

  it("no-op when trendyol disabled; error is rethrown for outbox retry", async () => {
    const { db } = makeDb();
    const h = jobHandlers["trendyol.import_products"]!;
    await h({ id: "j", kind: "k", payload: {}, attempts: 1 }, ctxOf(db, null));
    expect(await db.select().from(syncCursors).where(eq(syncCursors.key, PRODUCTS_STATUS_KEY))).toHaveLength(0);
    const bad = provider(vi.fn(async () => json({}, 500)));
    await expect(h({ id: "j", kind: "k", payload: {}, attempts: 1 }, ctxOf(db, bad))).rejects.toThrow("Trendyol HTTP 500");
    expect((await loadImportStatus(db))!.error).toContain("500");
  });

  it("stock_push still pushes even if a legacy config says sourceOfTruth=trendyol (OpenShelf is always the truth)", async () => {
    const { db, raw } = makeDb(); seedProduct(raw); seedVariants(raw);
    raw.prepare("INSERT INTO product_mappings (id, variant_id, provider, external_sku, external_barcode) VALUES ('m1','v1','trendyol','SKU1','BC1')").run();
    const f = vi.fn(async () => json({ batchRequestId: "b" }));
    await jobHandlers["trendyol.stock_push"]!({ id: "j", kind: "k", payload: {}, attempts: 1 }, ctxOf(db, provider(f, "trendyol")));
    expect(f).toHaveBeenCalled();
  });
});
