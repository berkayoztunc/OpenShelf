import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { callbackHash, factory, mapRequestStatus, requestHash, timeSpan, toslaOrderId, ToslaAdapter, PaymentMismatchError, WebhookSignatureError } from "../src/index";

const config = { environment: "sandbox", clientId: "1000000494", apiUser: "POS_ENT_Test_001" };
const secrets = { apiPass: "POS_ENT_Test_001!*!*" };
const NOW = new Date(Date.UTC(2026, 11, 8, 21, 30, 5)); // 2026-12-09 00:30:05 in Turkey
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mk = (fetchFn: any, cfg: any = config) => {
  const a = factory.create({ config: cfg, secrets }, { fetch: fetchFn, now: () => NOW }) as ToslaAdapter;
  a.retryDelayMs = 0;
  return a;
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
const sha = (s: string) => createHash("sha512").update(s, "utf8").digest("base64");
const refSig = (o: string, t: string, a: number, c: string) => createHmac("sha256", secrets.apiPass).update(`${o}|${t}|${a}|${c}`).digest("base64url");

describe("hashing", () => {
  it("timeSpan is Turkey time (GMT+3)", () => { expect(timeSpan(NOW)).toBe("20261209003005"); });
  it("request hash = base64(SHA512(apiPass+clientId+apiUser+rnd+timeSpan))", async () => {
    expect(await requestHash(secrets.apiPass, "1000000494", "POS_ENT_Test_001", "123456ABC", "20261012010436"))
      .toBe(sha("POS_ENT_Test_001!*!*1000000494POS_ENT_Test_001123456ABC20261012010436"));
  });
  it("callback hash matches the documented example field order", async () => {
    const f = { ClientId: "1000000061", ApiUser: "DGS_Api", OrderId: "P-2", MdStatus: "1", BankResponseCode: "00", BankResponseMessage: "Onaylandı", RequestStatus: "1" };
    expect(await callbackHash("DGSApi123.123", f)).toBe(sha("DGSApi123.123" + "1000000061" + "DGS_Api" + "P-2" + "1" + "00" + "Onaylandı" + "1"));
  });
});

describe("config", () => {
  it("rejects bad config", () => {
    expect(() => factory.create({ config: { ...config, clientId: "abc" }, secrets }, { fetch: fetch as never, now: () => NOW })).toThrow();
    expect(() => factory.create({ config, secrets: {} }, { fetch: fetch as never, now: () => NOW })).toThrow();
    expect(() => factory.create({ config: { ...config, environment: "mars" }, secrets }, { fetch: fetch as never, now: () => NOW })).toThrow();
  });
  it("uses test / live hosts and signs every call", async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const f = async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)) }); return json({ Code: 0 }); };
    expect((await mk(f).healthCheck()).ok).toBe(true);
    await mk(f, { ...config, environment: "production" }).healthCheck();
    expect(calls[0]!.url).toBe("https://prepentegrasyon.tosla.com/api/Payment/GetInstallmentOptions");
    expect(calls[1]!.url).toBe("https://entegrasyon.tosla.com/api/Payment/GetInstallmentOptions");
    const b = calls[0]!.body;
    expect(b.clientId).toBe(1000000494); expect(b.apiUser).toBe("POS_ENT_Test_001"); expect(b.timeSpan).toBe("20261209003005");
    expect(b.hash).toBe(sha(secrets.apiPass + "1000000494" + "POS_ENT_Test_001" + b.rnd + "20261209003005"));
    expect(String(b.rnd).length).toBeLessThanOrEqual(24);
    expect(calls[0]!.body.rnd).not.toBe(calls[1]!.body.rnd);
  });
  it("health check reports Tosla's error", async () => {
    const h = await mk(async () => json({ Code: 997, Message: "hash Hatası" })).healthCheck();
    expect(h).toEqual({ ok: false, detail: "997 hash Hatası" });
  });
});

const input = {
  orderId: "11111111-2222-4333-8444-555555555555", orderNumber: "OS-MXEZPPGB1A2B", amount: 15050, currency: "TRY", callbackUrl: "https://shop.example/api/store/payment/callback/tosla",
  buyer: { id: "c1", name: "A", surname: "B", email: "a@b.c", ip: "1.1.1.1", address: "x", city: "Istanbul", country: "Turkey" },
  items: [{ id: "i1", name: "P", category: "c", price: 15050, quantity: 1 }],
};

describe("createCheckout", () => {
  it("opens a single-payment 3D session and redirects to the hosted page", async () => {
    let sent: Record<string, unknown> = {}; let url = "";
    const a = mk(async (u: string, init: RequestInit) => { url = u; sent = JSON.parse(String(init.body)); return json({ Code: 0, ThreeDSessionId: "SESS1", TransactionId: "2000" }); });
    const s = await a.createCheckout(input);
    expect(url).toMatch(/threeDPayment$/);
    expect(sent).toMatchObject({ orderId: "OS-MXEZPPGB1A2B", amount: 15050, currency: 949, installmentCount: 0, extraParameters: input.orderId });
    expect(sent.isCommission).toBeUndefined();
    expect(s).toEqual({ providerToken: "OS-MXEZPPGB1A2B", redirectUrl: "https://prepentegrasyon.tosla.com/api/Payment/threeDSecure/SESS1" });
    const cb = new URL(String(sent.callbackUrl));
    expect(cb.origin + cb.pathname).toBe(input.callbackUrl);
    expect(cb.searchParams.get("s")).toBe(refSig(input.orderId, "OS-MXEZPPGB1A2B", 15050, "TRY"));
  });
  it("rejects non-TRY, http callbacks and Tosla errors", async () => {
    const a = mk(async () => json({ Code: 998, Message: "Validasyon Hatası" }));
    await expect(a.createCheckout({ ...input, currency: "USD" })).rejects.toThrow(/unsupported currency/);
    await expect(a.createCheckout({ ...input, callbackUrl: "http://x" })).rejects.toThrow(/https/);
    await expect(a.createCheckout(input)).rejects.toThrow(/998/);
  });
  it("keeps Tosla order ids within 20 chars", () => {
    expect(toslaOrderId("OS-ABC")).toBe("OS-ABC");
    expect(toslaOrderId("OS-0123456789ABCDEFGHIJ").length).toBeLessThanOrEqual(20);
  });
});

describe("status mapping", () => {
  it("maps RequestStatus", () => {
    expect(mapRequestStatus(1, "00")).toBe("succeeded");
    expect(mapRequestStatus(1, "05")).toBe("failed");
    expect(mapRequestStatus(0, null)).toBe("failed");
    expect(mapRequestStatus(10, null)).toBe("pending");
    expect(mapRequestStatus(4, "00")).toBe("refunded");
    expect(mapRequestStatus(3, "00")).toBe("succeeded");
  });
});

const T = "OS-MXEZPPGB1A2B";
const callbackUrl = (o = input.orderId, t = T, a = 15050, c = "TRY") => `https://api.shop.example/api/store/payment/callback/tosla?o=${o}&t=${t}&a=${a}&c=${c}&s=${refSig(o, t, a, c)}`;
async function callback(fields: Record<string, string>, url = callbackUrl(), apiPass = secrets.apiPass) {
  const f = { ClientId: "1000000494", ApiUser: "POS_ENT_Test_001", OrderId: T, MdStatus: "1", BankResponseCode: "00", BankResponseMessage: "Onaylandı", RequestStatus: "1", ThreeDSessionId: "SESS1", ...fields };
  const Hash = fields.Hash ?? await callbackHash(apiPass, f);
  const body = new URLSearchParams({ ...f, Hash }).toString();
  return { req: new Request(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body }), body };
}

describe("callback (test environment: no inquiry)", () => {
  const a = mk(async () => { throw new Error("no network expected"); });
  it("accepts a hash-verified success and takes amount from the signed reference", async () => {
    const { req, body } = await callback({});
    const ev = await a.verifyWebhook(req, body);
    expect(ev).toMatchObject({ status: "succeeded", orderId: input.orderId, providerTxId: T, amount: 15050, currency: "TRY", eventId: `tosla:${T}:succeeded` });
  });
  it("maps a bank decline to failed", async () => {
    const { req, body } = await callback({ BankResponseCode: "51", BankResponseMessage: "Yetersiz bakiye", RequestStatus: "0" });
    expect((await a.verifyWebhook(req, body)).status).toBe("failed");
  });
  it("reads multipart and JSON callbacks, field names case-insensitive", async () => {
    const f = { clientId: "1000000494", apiUser: "POS_ENT_Test_001", orderId: T, mdStatus: "1", bankResponseCode: "00", bankResponseMessage: "", requestStatus: "1" };
    const hash = await callbackHash(secrets.apiPass, { ClientId: f.clientId, ApiUser: f.apiUser, OrderId: T, MdStatus: "1", BankResponseCode: "00", BankResponseMessage: "", RequestStatus: "1" });
    const jsonBody = JSON.stringify({ ...f, hash });
    expect((await a.verifyWebhook(new Request(callbackUrl(), { method: "POST", headers: { "content-type": "application/json" }, body: jsonBody }), jsonBody)).status).toBe("succeeded");
    const fd = new FormData(); for (const [k, v] of Object.entries({ ...f, hash })) fd.set(k, v);
    const mp = new Request(callbackUrl(), { method: "POST", body: fd });
    const raw = await mp.clone().text();
    expect((await a.verifyWebhook(new Request(mp.url, { method: "POST", headers: mp.headers, body: raw }), raw)).status).toBe("succeeded");
  });
  it("rejects a wrong hash, a tampered amount and a missing reference", async () => {
    const bad = await callback({ Hash: "AAAA" });
    await expect(a.verifyWebhook(bad.req, bad.body)).rejects.toBeInstanceOf(WebhookSignatureError);
    const forged = await callback({}, callbackUrl().replace("a=15050", "a=1"));
    await expect(a.verifyWebhook(forged.req, forged.body)).rejects.toBeInstanceOf(WebhookSignatureError);
    const noRef = await callback({}, "https://api.shop.example/api/store/payment/callback/tosla");
    await expect(a.verifyWebhook(noRef.req, noRef.body)).rejects.toBeInstanceOf(WebhookSignatureError);
    const signedByOther = await callback({}, callbackUrl(), "other-pass");
    await expect(a.verifyWebhook(signedByOther.req, signedByOther.body)).rejects.toBeInstanceOf(WebhookSignatureError);
  });
  it("rejects a callback for another Tosla order or merchant", async () => {
    const other = await callback({ OrderId: "OS-OTHER" });
    await expect(a.verifyWebhook(other.req, other.body)).rejects.toBeInstanceOf(PaymentMismatchError);
    const merchant = await callback({ ClientId: "999" });
    await expect(a.verifyWebhook(merchant.req, merchant.body)).rejects.toBeInstanceOf(PaymentMismatchError);
  });
  it("retrieve is unavailable in the test environment", async () => {
    await expect(a.retrieve(T)).rejects.toThrow(/test ortam/);
  });
});

const inquiryOk = { Code: 0, Message: "", OrderId: T, BankResponseCode: "00", Amount: 15050, Currency: 949, RequestStatus: 1, ExtraParameters: input.orderId, TransactionId: 2000 };

describe("callback + inquiry (live)", () => {
  const live = { ...config, environment: "production" };
  it("the inquiry decides", async () => {
    let sent: Record<string, unknown> = {};
    const a = mk(async (_u: string, init: RequestInit) => { sent = JSON.parse(String(init.body)); return json(inquiryOk); }, live);
    const { req, body } = await callback({});
    expect(await a.verifyWebhook(req, body)).toMatchObject({ status: "succeeded", orderId: input.orderId, amount: 15050, currency: "TRY" });
    expect(sent.orderId).toBe(T);
  });
  it("a declined inquiry wins over a success callback", async () => {
    const a = mk(async () => json({ ...inquiryOk, RequestStatus: 0, BankResponseCode: "05" }), live);
    const { req, body } = await callback({});
    expect((await a.verifyWebhook(req, body)).status).toBe("failed");
  });
  it("rejects an inquiry amount that differs from the signed reference", async () => {
    const a = mk(async () => json({ ...inquiryOk, Amount: 100 }), live);
    const { req, body } = await callback({});
    await expect(a.verifyWebhook(req, body)).rejects.toBeInstanceOf(PaymentMismatchError);
  });
  it("works without the URL reference (inquiry maps the order through ExtraParameters)", async () => {
    const a = mk(async () => json(inquiryOk), live);
    const { req, body } = await callback({}, "https://api.shop.example/api/store/payment/callback/tosla");
    expect((await a.verifyWebhook(req, body)).orderId).toBe(input.orderId);
  });
  it("throws on inquiry service errors instead of marking the payment failed", async () => {
    const a = mk(async () => json({ Code: 997, Message: "hash Hatası" }), live);
    await expect(a.retrieve(T)).rejects.toThrow(/997/);
  });
});

describe("refund", () => {
  const calls: string[] = [];
  const ok = { Code: 0, BankResponseCode: "00", TransactionId: 7 };
  const base = { providerTxId: T, currency: "TRY", ip: "1.1.1.1" };
  it("same-day full refund goes as void", async () => {
    calls.length = 0;
    const a = mk(async (u: string) => { calls.push(u.split("/").pop()!); return json(ok); });
    expect(await a.refund({ ...base, amount: 15050, paymentAmount: 15050, alreadyRefunded: 0 })).toEqual({ ok: true, refundId: "7" });
    expect(calls).toEqual(["void"]);
  });
  it("falls back to refund when the void is refused (day closed)", async () => {
    calls.length = 0;
    const a = mk(async (u: string) => { const m = u.split("/").pop()!; calls.push(m); return json(m === "void" ? { Code: 0, BankResponseCode: "99" } : ok); });
    expect((await a.refund({ ...base, amount: 15050, paymentAmount: 15050, alreadyRefunded: 0 })).ok).toBe(true);
    expect(calls).toEqual(["void", "refund"]);
  });
  it("partial refunds and refunds after an earlier refund never void", async () => {
    calls.length = 0;
    const sent: Record<string, unknown>[] = [];
    const a = mk(async (u: string, init: RequestInit) => { calls.push(u.split("/").pop()!); sent.push(JSON.parse(String(init.body))); return json(ok); });
    await a.refund({ ...base, amount: 5000, paymentAmount: 15050, alreadyRefunded: 0 });
    await a.refund({ ...base, amount: 10050, paymentAmount: 15050, alreadyRefunded: 5000 });
    await a.refund({ ...base, amount: 15050 });
    expect(calls).toEqual(["refund", "refund", "refund"]);
    expect(sent[0]).toMatchObject({ orderId: T, amount: 5000 });
  });
  it("does not refund after a void that failed on the network", async () => {
    calls.length = 0;
    const a = mk(async (u: string) => { calls.push(u.split("/").pop()!); throw new Error("reset"); });
    await expect(a.refund({ ...base, amount: 15050, paymentAmount: 15050, alreadyRefunded: 0 })).rejects.toThrow(/unreachable/);
    expect(calls).toEqual(["void"]);
  });
  it("reports a refused refund", async () => {
    const a = mk(async () => json({ Code: 101, Message: "Orjinal Kayıt Bulunamadı" }));
    expect(await a.refund({ ...base, amount: 100 })).toEqual({ ok: false, detail: "101 Orjinal Kayıt Bulunamadı" });
  });
});
