import { env } from "cloudflare:test";
import { afterAll, describe, expect, it } from "vitest";
import type { PaymentEvent } from "@openshelf/integration-sdk";
import { admin, checkout, createProduct, enablePayment, ensureOwner, fakePay, freshIp, j, newCart } from "./helpers";

const orderOf = (number: string) => env.DB.prepare("SELECT * FROM orders WHERE number = ?1").bind(number).first<any>();
const count = (table: string, id: string) => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE order_id = ?1`).bind(id).first<{ n: number }>().then((r) => r!.n);
const ev = (o: any, status: PaymentEvent["status"]): PaymentEvent => ({ eventId: `fake:${o.id}:${status}`, providerTxId: `tx_${o.id}`, orderId: o.id, status, amount: o.total, currency: o.currency });
async function place() {
  const s = await ensureOwner(); await enablePayment(s);
  const { variantId } = await createProduct(s, { price: 5000, stock: 5 });
  const r = await checkout(await newCart(freshIp(), variantId, 1), freshIp(), `odel-${crypto.randomUUID()}@example.com`);
  expect(r.status).toBe(201);
  return { s, variantId, order: await orderOf((await j<any>(r)).orderNumber) };
}
const cancel = (s: any, id: string) => admin(s, `/orders/${id}/status`, "POST", { status: "cancelled" });
const del = async (s: any, id: string) => { const r = await admin(s, `/orders/${id}`, "DELETE"); return { status: r.status, body: await j<any>(r) }; };
afterAll(async () => {
  fakePay.retrieve = null;
  const W = "(SELECT id FROM orders WHERE email LIKE 'odel-%')";
  await env.DB.exec(`DELETE FROM order_items WHERE order_id IN ${W}; DELETE FROM payment_events WHERE payment_id IN (SELECT id FROM payments WHERE order_id IN ${W}); DELETE FROM payments WHERE order_id IN ${W}; DELETE FROM outbox_jobs; DELETE FROM orders WHERE email LIKE 'odel-%';`);
});

describe("DELETE /orders/:id (abandoned checkouts)", () => {
  it("deletes a cancelled, unpaid website order and what belonged to it; the audit log keeps the number", async () => {
    const { s, order } = await place();
    expect((await cancel(s, order.id)).status).toBe(200);
    fakePay.retrieve = () => ev(order, "failed");
    const r = await del(s, order.id);
    expect(r).toMatchObject({ status: 200, body: { ok: true, number: order.number } });
    expect(await orderOf(order.number)).toBeNull();
    for (const t of ["order_items", "payments", "utm_attributions"]) expect(await count(t, order.id)).toBe(0);
    const cart = await env.DB.prepare("SELECT COUNT(*) AS n FROM carts WHERE checked_out_order_id = ?1").bind(order.id).first<{ n: number }>();
    expect(cart!.n).toBe(0);
    const au = await env.DB.prepare("SELECT meta FROM audit_logs WHERE action = 'order.delete' AND entity_id = ?1").bind(order.id).first<{ meta: string }>();
    expect(JSON.parse(au!.meta)).toMatchObject({ number: order.number });
    expect((await del(s, order.id)).status).toBe(404);
  });

  it("refuses orders that are not cancelled", async () => {
    const { s, order } = await place();
    expect((await del(s, order.id)).body.error.code).toBe("not_cancelled");
  });

  it("asks the provider first: a cancelled order whose money was taken (lost callback) is NOT deleted", async () => {
    const { s, order } = await place();
    await cancel(s, order.id);
    fakePay.retrieve = () => ev(order, "succeeded");
    expect((await del(s, order.id))).toMatchObject({ status: 409, body: { error: { code: "payment_taken" } } });
    fakePay.retrieve = () => { throw new Error("provider timeout"); };
    expect((await del(s, order.id)).body.error).toMatchObject({ code: "payment_unverified", details: { detail: "provider timeout" } });
    expect(await orderOf(order.number)).not.toBeNull();
  });

  it("refuses an order with a completed payment", async () => {
    const { s, order } = await place();
    await cancel(s, order.id);
    await env.DB.prepare("UPDATE payments SET status = 'succeeded' WHERE order_id = ?1").bind(order.id).run();
    expect((await del(s, order.id)).body.error.code).toBe("has_payment");
  });

  it("bulk: deletes the deletable ones and reports the rest with a reason", async () => {
    const a = await place(); const b = await place(); const c = await place();
    await cancel(a.s, a.order.id); await cancel(b.s, b.order.id); // c stays awaiting payment
    // provider: b was paid (lost callback), a was not
    fakePay.retrieve = (tok: string) => (tok && tok.includes(b.order.id) ? ev(b.order, "succeeded") : ev(a.order, "failed"));
    const r = await admin(a.s, "/orders/delete-cancelled", "POST", { ids: [a.order.id, b.order.id, c.order.id] });
    const body = await j<any>(r);
    expect(r.status).toBe(200);
    expect(body.deleted.map((d: any) => d.number)).toEqual([a.order.number]);
    expect(body.skipped.map((x: any) => x.reason).sort()).toEqual(["not_cancelled", "payment_taken"].sort());
  });
});
