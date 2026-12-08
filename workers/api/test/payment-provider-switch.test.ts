import { env } from "cloudflare:test";
import { afterAll, describe, expect, it } from "vitest";
import type { AdapterFactory, PaymentProvider, RefundInput } from "@openshelf/integration-sdk";
import { registerFactory } from "../src/integrations/registry";
import { admin, call, checkout, createProduct, enablePayment, ensureOwner, fakePaymentFactory, freshIp, j, newCart, webhook } from "./helpers";

/** A second fake card provider under the "tosla" id; records refund inputs. */
const toslaRefunds: RefundInput[] = [];
const iyzicoRefunds: RefundInput[] = [];
const asProvider = (id: "iyzico" | "tosla", refunds: RefundInput[]): AdapterFactory<PaymentProvider> => ({
  manifest: { ...fakePaymentFactory.manifest, id, name: `Fake ${id}` },
  create: (creds, deps) => {
    const base = fakePaymentFactory.create(creds, deps);
    return Object.assign(base, { id, async refund(input: RefundInput) { refunds.push(input); return { ok: true, refundId: `${id}-r` }; } });
  },
});
const CREDS = { config: { sandbox: true }, secrets: { apiKey: "key-123456", secretKey: "secret-abcdef" } };
const storeConfig = async () => j<any>(await call("/api/store/config", { ip: freshIp(), origin: "http://shop.test" }));

afterAll(async () => {
  // the DB is shared with other suites: leave iyzico (the default fake) as the only enabled payment provider
  const s = await ensureOwner();
  await admin(s, "/integrations/tosla", "PUT", { enabled: false, config: CREDS.config });
  registerFactory("iyzico", fakePaymentFactory as never);
  await admin(s, "/integrations/iyzico", "PUT", { enabled: true, ...CREDS });
  const W = "(SELECT id FROM orders WHERE email LIKE 'switch-%')";
  await env.DB.exec(`DELETE FROM refunds WHERE order_id IN ${W}; DELETE FROM order_items WHERE order_id IN ${W}; DELETE FROM payment_events WHERE payment_id IN (SELECT id FROM payments WHERE order_id IN ${W}); DELETE FROM payments WHERE order_id IN ${W}; DELETE FROM outbox_jobs; DELETE FROM orders WHERE email LIKE 'switch-%';`);
});

describe("one payment provider at a time (iyzico or tosla)", () => {
  it("refuses to enable a second payment provider; storefront reports the enabled one", async () => {
    const s = await ensureOwner(); await enablePayment(s);
    registerFactory("tosla", asProvider("tosla", toslaRefunds) as never);
    const r = await admin(s, "/integrations/tosla", "PUT", { enabled: true, ...CREDS });
    expect(r.status).toBe(409);
    expect((await j<any>(r)).error.code).toBe("payment_provider_conflict");
    // saving it disabled is fine (credentials can be prepared before the switch)
    expect((await admin(s, "/integrations/tosla", "PUT", { enabled: false, ...CREDS })).status).toBe(200);
    expect((await storeConfig()).paymentProvider).toBe("iyzico");
  });

  it("after switching to tosla: new checkouts use tosla, the old iyzico payment still refunds through iyzico", async () => {
    const s = await ensureOwner(); await enablePayment(s);
    registerFactory("iyzico", asProvider("iyzico", iyzicoRefunds) as never);
    registerFactory("tosla", asProvider("tosla", toslaRefunds) as never);
    const { variantId } = await createProduct(s, { price: 9000, stock: 5 });

    // paid with iyzico
    const r1 = await checkout(await newCart(freshIp(), variantId, 1), freshIp(), `switch-${crypto.randomUUID()}@example.com`);
    expect(r1.status).toBe(201);
    const o1 = await env.DB.prepare("SELECT * FROM orders WHERE number = ?1").bind((await j<any>(r1)).orderNumber).first<any>();
    expect((await webhook({ eventId: `sw:${o1.id}`, orderId: o1.id, status: "succeeded", amount: o1.total, currency: o1.currency, providerTxId: `tx_${o1.id}` })).status).toBe(200);

    // switch: iyzico off, tosla on
    expect((await admin(s, "/integrations/iyzico", "PUT", { enabled: false, ...CREDS })).status).toBe(200);
    expect((await admin(s, "/integrations/tosla", "PUT", { enabled: true, ...CREDS })).status).toBe(200);
    expect((await storeConfig()).paymentProvider).toBe("tosla");

    const r2 = await checkout(await newCart(freshIp(), variantId, 1), freshIp(), `switch-${crypto.randomUUID()}@example.com`);
    expect(r2.status).toBe(201);
    const p2 = await env.DB.prepare("SELECT p.provider FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.number = ?1").bind((await j<any>(r2)).orderNumber).first<any>();
    expect(p2.provider).toBe("tosla");

    // refund of the iyzico order goes to iyzico (disabled but configured), with the void hints
    const rf = await admin(s, `/orders/${o1.id}/refund`, "POST", { amount: o1.total });
    expect(rf.status).toBe(200);
    expect(iyzicoRefunds.at(-1)).toMatchObject({ providerTxId: `tx_${o1.id}`, amount: o1.total, paymentAmount: o1.total, alreadyRefunded: 0 });
    expect(toslaRefunds).toHaveLength(0);

    // re-enabling iyzico while tosla is on is refused
    expect((await admin(s, "/integrations/iyzico", "PUT", { enabled: true, ...CREDS })).status).toBe(409);
  });
});
