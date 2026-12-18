import { describe, expect, it } from "vitest";
import { applyPromotions, unitDiscount, type PromotionRule } from "@openshelf/core";
import { admin, call, checkout, createProduct, enablePayment, ensureOwner, fakePay, freshIp, j } from "./helpers";

const rule = (o: Partial<PromotionRule> = {}): PromotionRule => ({
  id: "p1", labelTr: "Çantaya askı %20", labelEn: "Strap 20% off with a bag", triggerProductIds: ["bag"], targetProductIds: ["strap"],
  discountType: "percent", discountValue: 20, perTrigger: 1, startsAt: null, endsAt: null, active: true, position: 0, ...o,
});
const line = (variantId: string, productId: string, unitPrice: number, quantity = 1) => ({ variantId, productId, unitPrice, quantity });

describe("promotion engine", () => {
  it("unit discount: percent / fixed / fixed_price, clamped to the price", () => {
    expect(unitDiscount({ discountType: "percent", discountValue: 20 }, 10000)).toBe(2000);
    expect(unitDiscount({ discountType: "fixed", discountValue: 15000 }, 10000)).toBe(10000);
    expect(unitDiscount({ discountType: "fixed_price", discountValue: 7500 }, 10000)).toBe(2500);
    expect(unitDiscount({ discountType: "fixed_price", discountValue: 12000 }, 10000)).toBe(0);
  });
  it("no trigger in the cart: nothing applies, nothing open", () => {
    const r = applyPromotions([line("s1", "strap", 10000)], [rule()]);
    expect(r.discount).toBe(0); expect(r.open).toEqual([]);
  });
  it("one bag discounts one strap; the cheapest strap variant gets it", () => {
    const r = applyPromotions([line("b1", "bag", 100000), line("s1", "strap", 30000), line("s2", "strap", 20000)], [rule()]);
    expect(r.discount).toBe(4000);
    expect(r.lineDiscounts.get("s2")).toBe(4000); expect(r.lineDiscounts.has("s1")).toBe(false);
    expect(r.applied).toEqual([{ id: "p1", label: "Çantaya askı %20", amount: 4000 }]);
    expect(r.open).toEqual([]);
  });
  it("two bags + one strap: strap discounted, one more slot open; english label", () => {
    const r = applyPromotions([line("b1", "bag", 100000, 2), line("s1", "strap", 20000)], [rule()], { locale: "en" });
    expect(r.discount).toBe(4000); expect(r.applied[0]!.label).toBe("Strap 20% off with a bag");
    expect(r.open.map((o) => o.remaining)).toEqual([1]);
  });
  it("perTrigger and quantity caps", () => {
    const r = applyPromotions([line("b1", "bag", 100000), line("s1", "strap", 10000, 5)], [rule({ perTrigger: 2 })]);
    expect(r.discount).toBe(4000); // 2 × 2000
  });
  it("respects the date window and active flag", () => {
    const now = new Date("2026-12-18T12:00:00Z");
    const lines = [line("b1", "bag", 100000), line("s1", "strap", 10000)];
    expect(applyPromotions(lines, [rule({ startsAt: new Date("2026-12-19T00:00:00Z") })], { now }).discount).toBe(0);
    expect(applyPromotions(lines, [rule({ endsAt: new Date("2026-12-18T11:00:00Z") })], { now }).discount).toBe(0);
    expect(applyPromotions(lines, [rule({ active: false })], { now }).discount).toBe(0);
    expect(applyPromotions(lines, [rule({ endsAt: new Date("2026-12-31T00:00:00Z") })], { now }).discount).toBe(2000);
  });
  it("a unit is discounted by at most one promotion (position order)", () => {
    const r = applyPromotions([line("b1", "bag", 100000), line("s1", "strap", 10000)],
      [rule({ id: "b", position: 1, discountValue: 50 }), rule({ id: "a", position: 0, discountValue: 10 })]);
    expect(r.applied.map((a) => a.id)).toEqual(["a"]); expect(r.discount).toBe(1000);
  });
});

describe("cart promotions end to end", () => {
  const ORIGIN = "http://shop.test";
  const put = (cart: string, variantId: string, quantity: number, ip: string) => call(`/api/store/cart/${cart}/items`, { method: "PUT", json: { variantId, quantity }, ip, origin: ORIGIN });

  it("validates input (no product both trigger and target, percent ≤ 100, products must exist)", async () => {
    const s = await ensureOwner();
    const { product } = await createProduct(s);
    const base = { name: "x", labelTr: "x", triggerProductIds: [product.id], targetProductIds: [product.id], discountType: "percent", discountValue: 10 };
    expect((await admin(s, "/promotions", "POST", base)).status).toBe(400);
    expect((await admin(s, "/promotions", "POST", { ...base, targetProductIds: ["nope"], discountValue: 101 })).status).toBe(400);
    const r = await admin(s, "/promotions", "POST", { ...base, targetProductIds: ["does-not-exist"] });
    expect(r.status).toBe(400); expect((await j(r)).error.code).toBe("unknown_products");
  });

  it("offers the strap, discounts it, charges the right amount and snapshots the promotion on the order; coupon switches it off", async () => {
    const s = await ensureOwner(); await enablePayment(s);
    const bag = await createProduct(s, { price: 100000 });
    const strap = await createProduct(s, { price: 25000 });
    const created = await admin(s, "/promotions", "POST", {
      name: "Çanta + askı", labelTr: "Çantanıza makrome askı %20 indirimli", triggerProductIds: [bag.product.id], targetProductIds: [strap.product.id],
      discountType: "percent", discountValue: 20,
    });
    expect(created.status).toBe(201);
    const promo = await j(created);

    const ip = freshIp();
    const { id: cart } = await j<{ id: string }>(await call("/api/store/cart", { method: "POST", json: {}, ip, origin: ORIGIN }));
    await put(cart, bag.variantId, 1, ip);
    // offer box: the strap at its promotion price
    const offers = await j(await call(`/api/store/cart/${cart}/offers`, { ip, origin: ORIGIN }));
    expect(offers.items).toHaveLength(1);
    expect(offers.items[0].products[0]).toMatchObject({ id: strap.product.id });
    expect(offers.items[0].products[0].variants[0]).toMatchObject({ id: strap.variantId, price: 25000, discountedPrice: 20000 });

    const priced = await j(await put(cart, strap.variantId, 1, ip));
    expect(priced.promotionDiscount).toBe(5000); expect(priced.discount).toBe(5000);
    expect(priced.promotions).toEqual([{ id: promo.id, label: "Çantanıza makrome askı %20 indirimli", amount: 5000 }]);
    expect(priced.lines.find((l: any) => l.variantId === strap.variantId).promoDiscount).toBe(5000);
    expect(priced.total).toBe(120000);
    expect((await j(await call(`/api/store/cart/${cart}/offers`, { ip, origin: ORIGIN }))).items).toEqual([]); // used up

    // a coupon switches promotions off and the cart reports what they would have saved
    const code = `PROMO${Date.now() % 100000}`;
    expect((await admin(s, "/coupons", "POST", { code, type: "fixed", value: 1000 })).status).toBe(201);
    const withCoupon = await j(await call(`/api/store/cart/${cart}/coupon`, { json: { code }, ip, origin: ORIGIN }));
    expect(withCoupon.promotionDiscount).toBe(0); expect(withCoupon.promotionsSkipped).toBe(5000); expect(withCoupon.discount).toBe(1000);
    await call(`/api/store/cart/${cart}/coupon`, { json: { code: null }, ip, origin: ORIGIN });

    const r = await checkout(cart, ip, `promo-${Date.now()}@example.com`);
    expect(r.status).toBe(201);
    expect(fakePay.lastInput!.amount).toBe(120000);
    expect(fakePay.lastInput!.items.reduce((t, i) => t + i.price * i.quantity, 0)).toBe(120000);
    expect(fakePay.lastInput!.items.find((i) => i.id === strap.variantId)!.price).toBe(20000);
    const order = await j(await admin(s, `/orders?q=${encodeURIComponent(fakePay.lastInput!.orderNumber)}`));
    const id = (order.items ?? order)[0].id;
    const detail = await j(await admin(s, `/orders/${id}`));
    expect((detail.order ?? detail).discountTotal).toBe(5000);
    expect((detail.order ?? detail).promotions).toEqual([{ id: promo.id, label: "Çantanıza makrome askı %20 indirimli", amount: 5000 }]);

    // pausing it stops it
    expect((await admin(s, `/promotions/${promo.id}`, "PUT", { name: "Çanta + askı", labelTr: "x", triggerProductIds: [bag.product.id], targetProductIds: [strap.product.id], discountType: "percent", discountValue: 20, active: false })).status).toBe(200);
    expect((await admin(s, `/promotions/${promo.id}`, "DELETE")).status).toBe(204);
  });
});
