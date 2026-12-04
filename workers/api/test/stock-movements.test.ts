import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { admin, ensureOwner, j, type Session } from "./helpers";

let owner: Session;
const list = async (qs = "") => j<any>(await admin(owner, `/stock-movements?productId=sm-p${qs ? "&" + qs : ""}`));

beforeAll(async () => {
  owner = await ensureOwner();
  await env.DB.prepare("INSERT INTO products (id, slug, name_tr, status, created_at, updated_at) VALUES ('sm-p','sm-p','SM Vazo','active',unixepoch(),unixepoch())").run();
  await env.DB.prepare("INSERT INTO product_variants (id, product_id, sku, position, active) VALUES ('sm-v','sm-p','SM-1',0,1)").run();
  await env.DB.prepare("INSERT INTO inventory (variant_id, total, reserved, safety_stock) VALUES ('sm-v', 0, 0, 0)").run();
  await env.DB.prepare("INSERT INTO orders (id, number, source, external_order_id, status, email, shipping_address, currency, subtotal, total, tracking_token, created_at, updated_at) VALUES ('sm-o','TY-555','trendyol','555','paid','a@b.c','{}','TRY',100,100,'sm-t',unixepoch(),unixepoch())").run();
  // +10 by hand, then a Trendyol sale of 3, then that order is cancelled (+3)
  expect((await admin(owner, "/inventory/sm-v/adjust", "POST", { delta: 10, reason: "first count" })).status).toBe(200);
  await env.DB.batch([
    env.DB.prepare("UPDATE inventory SET total = total - 3 WHERE variant_id = 'sm-v'"),
    env.DB.prepare("INSERT INTO inventory_movements (variant_id, delta, reason, ref_type, ref_id) VALUES ('sm-v', -3, 'trendyol_sale', 'order', 'sm-o')"),
  ]);
  await env.DB.batch([
    env.DB.prepare("UPDATE inventory SET total = total + 3 WHERE variant_id = 'sm-v'"),
    env.DB.prepare("INSERT INTO inventory_movements (variant_id, delta, reason, ref_type, ref_id) VALUES ('sm-v', 3, 'trendyol_cancel', 'order', 'sm-o')"),
  ]);
});

describe("GET /stock-movements", () => {
  it("lists a product's changes newest first with order, note and stock after each change", async () => {
    const r = await list();
    expect(r.items.map((m: any) => [m.reason, m.delta, m.stockAfter])).toEqual([["trendyol_cancel", 3, 10], ["trendyol_sale", -3, 7], ["adjustment", 10, 10]]);
    expect(r.items[0]).toMatchObject({ orderId: "sm-o", orderNumber: "TY-555", productName: "SM Vazo", sku: "SM-1" });
    expect(r.items[2]).toMatchObject({ note: "first count", orderId: null });
    expect(r.summary).toEqual({ added: 13, removed: 3, net: 10 });
    expect(r.current).toEqual([{ variantId: "sm-v", sku: "SM-1", title: null, total: 10, reserved: 0, available: 10 }]);
  });
  it("filters by direction and reason", async () => {
    expect((await list("direction=out")).items.map((m: any) => m.reason)).toEqual(["trendyol_sale"]);
    expect((await list("direction=in")).total).toBe(2);
    expect((await list("reason=trendyol_sale,trendyol_cancel")).total).toBe(2);
    expect((await list("from=2000-01-01&to=2000-01-02")).total).toBe(0);
  });
  it("rejects unknown filter values", async () => {
    for (const qs of ["reason=nope", "direction=up", "from=yesterday"]) expect((await admin(owner, `/stock-movements?${qs}`)).status).toBe(400);
  });
});
