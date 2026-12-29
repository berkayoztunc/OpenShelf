import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { admin, call, ensureOwner, j, type Session } from "./helpers";

// D1 allows 100 bound parameters per query: every product read must work far beyond that.
const N = 1000;
let owner: Session;
const pid = (i: number) => `large-product-with-a-long-id-${i}`;

beforeAll(async () => {
  owner = await ensureOwner();
  const st: D1PreparedStatement[] = [];
  for (let i = 0; i < N; i++) {
    st.push(env.DB.prepare("INSERT INTO products (id, slug, name_tr, status, created_at, updated_at) VALUES (?1, ?1, ?2, 'active', unixepoch(), unixepoch())").bind(pid(i), `LRG Uzun isimli el yapımı seramik ürün ${i}`));
    st.push(env.DB.prepare("INSERT INTO product_images (id, product_id, url, position) VALUES (?1, ?2, 'https://x.example/a.png', 0)").bind(`lim-${i}`, pid(i)));
    for (let k = 0; k < 3; k++) {
      const v = `lv-${i}-${k}`;
      st.push(env.DB.prepare("INSERT INTO product_variants (id, product_id, sku, position, active) VALUES (?1, ?2, ?3, ?4, 1)").bind(v, pid(i), `LRG-${i}-${k}`, k));
      st.push(env.DB.prepare("INSERT INTO channel_prices (variant_id, channel, price, currency) VALUES (?1, 'website', ?2, 'TRY')").bind(v, 1000 + k));
      st.push(env.DB.prepare("INSERT INTO inventory (variant_id, total, reserved, safety_stock) VALUES (?1, 5, 1, 0)").bind(v));
    }
  }
  for (let i = 0; i < st.length; i += 1000) await env.DB.batch(st.slice(i, i + 1000));
}, 60_000);

describe("large catalogs", () => {
  it("admin list returns 1000 complete products in one request", async () => {
    const res = await admin(owner, `/products?q=LRG&pageSize=${N}`);
    expect(res.status).toBe(200);
    const b = await j<any>(res);
    expect(b).toMatchObject({ total: N, pageSize: N });
    expect(new Set(b.items.map((p: any) => p.id)).size).toBe(N);
    for (const p of b.items) {
      expect(p.variants.map((v: any) => v.prices.website)).toEqual([1000, 1001, 1002]);
      expect(p.variants.every((v: any) => v.stock.total === 5)).toBe(true);
      expect(p.images).toHaveLength(1);
    }
  });
  it("compact view: short rows; unknown view is refused", async () => {
    const b = await j<any>(await admin(owner, `/products?q=LRG&pageSize=${N}&view=compact`));
    expect(b.items).toHaveLength(N);
    expect(b.items[0]).toMatchObject({ priceFrom: 1000, priceTo: 1002, available: 12, images: 1, onTrendyol: false });
    expect(b.items[0].variants).toBeUndefined();
    expect((await admin(owner, "/products?view=x")).status).toBe(400);
  });
  it("ids filter and bulk update work at 100+ ids", async () => {
    const ids = Array.from({ length: 150 }, (_, i) => pid(i));
    expect((await j<any>(await admin(owner, `/products?pageSize=200&ids=${ids.join(",")}`))).items).toHaveLength(150);
    const r = await j<any>(await admin(owner, "/products/bulk", "POST", { ids: ids.slice(0, 100), action: "taxRate", taxRate: 10 }));
    expect(r.updated).toBe(100);
  });
  it("export, ad feed and storefront list read the whole catalog", async () => {
    const ex = await admin(owner, "/export/products.json");
    expect(ex.status).toBe(200);
    expect((await j<any[]>(ex)).filter((p) => p.nameTr.startsWith("LRG"))).toHaveLength(N);
    const feed = await call("/feeds/meta.xml");
    expect(feed.status).toBe(200);
    expect((await feed.text()).split("<item>").length - 1).toBeGreaterThanOrEqual(N * 3);
    expect((await j<any>(await call("/api/store/products?pageSize=60"))).items).toHaveLength(60);
  });
  it("MCP list_products returns 1000 products as complete JSON (compact rows)", async () => {
    const { token } = await j<any>(await admin(owner, "/tokens", "POST", { name: "large", level: "read" }));
    const r = await j<any>(await call("/mcp", { method: "POST", origin: null, headers: { Authorization: `Bearer ${token}` }, json: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_products", arguments: { q: "LRG", pageSize: N } } } }));
    expect(r.result.isError).toBeUndefined();
    const b = JSON.parse(r.result.content[0].text);
    expect(b.items).toHaveLength(N); expect(b.items[0].skus).toHaveLength(3);
  });
});
