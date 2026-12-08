import { z } from "zod";
import type {
  AdapterDeps, AdapterFactory, CheckoutInput, CheckoutSession, HealthResult, IntegrationCredentials,
  IntegrationManifest, PaymentEvent, PaymentProvider, RefundInput, RefundResult,
} from "@openshelf/integration-sdk";
import { ALLOWED_HOSTS, CURRENCY_CODES, HOSTED_PAGE_PATH, HOSTS, METHODS } from "./endpoints";
import { callbackHash, requestHash, safeEqual, timeSpan, type CallbackFields } from "./auth";

export { callbackHash, requestHash, sha512Base64, timeSpan } from "./auth";

export const configSchema = z.object({
  config: z.object({
    environment: z.enum(["sandbox", "production"]).default("sandbox"),
    clientId: z.string().trim().regex(/^\d{1,19}$/, "Client ID is a number"),
    apiUser: z.string().trim().min(1).max(100),
  }),
  secrets: z.object({ apiPass: z.string().min(4) }),
});
type Parsed = z.infer<typeof configSchema>;

export const manifest: IntegrationManifest = {
  id: "tosla", name: "Tosla İşim",
  description: "Tosla İşim sanal POS, ortak ödeme sayfası (3D Secure, tek çekim). Kart bilgisi bu sunucuya hiç gelmez.",
  docsUrl: "https://tosla.com/isim-icin/gelistirici-merkezi",
  publicFields: [
    { key: "environment", label: "Ortam", type: "select", required: true, options: [{ value: "sandbox", label: "Test" }, { value: "production", label: "Canlı" }] },
    { key: "clientId", label: "Client ID", type: "text", required: true, help: "Tosla İşim paneli > İşyeri Bilgileri > API Bilgileri" },
    { key: "apiUser", label: "API User", type: "text", required: true },
  ],
  secretFields: [{ key: "apiPass", label: "API Pass", secret: true, required: true, type: "password" }],
  schema: configSchema,
};

export class ToslaError extends Error {
  constructor(message: string, public code?: string | number) { super(message); this.name = "ToslaError"; }
}
export class WebhookSignatureError extends ToslaError { constructor(m = "invalid Tosla callback signature") { super(m); this.name = "WebhookSignatureError"; } }
export class PaymentMismatchError extends ToslaError { constructor(m: string) { super(m); this.name = "PaymentMismatchError"; } }

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function hmac(key: string, data: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}

/** Tosla order id: max 20 chars. Our order numbers (OS-XXXXXXXXXXXX) fit; anything longer is cut to its alphanumerics. */
export function toslaOrderId(orderNumber: string): string {
  if (/^[A-Za-z0-9-]{1,20}$/.test(orderNumber)) return orderNumber;
  const s = orderNumber.replace(/[^A-Za-z0-9]/g, "");
  return s.slice(-20);
}

/** RequestStatus (inquiry) -> our payment status. */
export function mapRequestStatus(requestStatus: number, bankResponseCode: string | null | undefined): PaymentEvent["status"] {
  switch (requestStatus) {
    case 1: return bankResponseCode === "00" ? "succeeded" : "failed";
    case 3: case 5: case 6: case 7: case 14: return "succeeded"; // money was taken (partially refunded / post-authed / disputed / refund pending)
    case 2: case 4: case 15: case 16: return "refunded"; // cancelled or fully refunded
    case 10: case 11: case 12: return "pending"; // waiting for / in 3D
    case 0: return "failed";
    default: return "pending";
  }
}

/** Callback POST fields, any of form-urlencoded / multipart / JSON, read case-insensitively. */
async function readCallback(request: Request, rawBody: string): Promise<CallbackFields> {
  const ct = (request.headers.get("content-type") ?? "").toLowerCase();
  const out: Record<string, string> = {};
  const put = (k: string, v: unknown) => { if (v !== undefined && v !== null && typeof v !== "object") out[k.toLowerCase()] = String(v); };
  if (ct.includes("multipart/form-data")) {
    const fd = await new Request("https://callback.invalid/", { method: "POST", headers: { "content-type": request.headers.get("content-type")! }, body: rawBody }).formData();
    fd.forEach((v, k) => put(k, v));
  } else if (ct.includes("application/json") || rawBody.trimStart().startsWith("{")) {
    let j: Record<string, unknown>;
    try { j = JSON.parse(rawBody); } catch { throw new ToslaError("invalid callback JSON"); }
    for (const [k, v] of Object.entries(j)) put(k, v);
  } else {
    new URLSearchParams(rawBody).forEach((v, k) => put(k, v));
  }
  const g = (k: string) => out[k.toLowerCase()];
  return {
    ClientId: g("ClientId"), ApiUser: g("ApiUser"), OrderId: g("OrderId"), MdStatus: g("MdStatus"), BankResponseCode: g("BankResponseCode"),
    BankResponseMessage: g("BankResponseMessage"), RequestStatus: g("RequestStatus"), ThreeDSessionId: g("ThreeDSessionId"), Hash: g("Hash"),
  };
}

/** What we bound into the callback URL at checkout: our order id, Tosla's order id, amount, currency, signed with the API pass. */
interface CallbackRef { o: string; t: string; a: number; c: string }

export class ToslaAdapter implements PaymentProvider {
  readonly id = "tosla" as const;
  private base: string;
  constructor(private p: Parsed, private deps: AdapterDeps) {
    this.base = HOSTS[p.config.environment];
    if (!ALLOWED_HOSTS.includes(new URL(this.base).hostname)) throw new ToslaError("host not allowlisted");
  }
  private get sandbox() { return this.p.config.environment === "sandbox"; }

  async validateConfig(): Promise<void> { configSchema.parse({ config: this.p.config, secrets: this.p.secrets }); }

  /** pause before retry n is n x this (tests set it to 0) */
  retryDelayMs = 700;

  /**
   * Signed JSON POST. Every attempt gets a fresh rnd/timeSpan/hash (Tosla accepts each hash once).
   * `retries` only for idempotent reads (inquiry, health).
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async call(method: string, payload: Record<string, unknown>, retries = 0): Promise<any> {
    const { clientId, apiUser } = this.p.config;
    let last: Error = new ToslaError("Tosla request failed");
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, this.retryDelayMs * attempt));
      const rnd = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
      const ts = timeSpan(this.deps.now());
      const hash = await requestHash(this.p.secrets.apiPass, clientId, apiUser, rnd, ts);
      const body = JSON.stringify({ clientId: Number(clientId), apiUser, rnd, timeSpan: ts, hash, ...payload });
      let res: Response;
      try {
        res = await this.deps.fetch(this.base + method, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body });
      } catch (e) { last = new ToslaError(`Tosla unreachable: ${e instanceof Error ? e.message : "network error"}`); continue; }
      let j;
      try { j = await res.json(); } catch { last = new ToslaError(`Tosla HTTP ${res.status}: non-JSON response`); continue; }
      return j;
    }
    throw last;
  }

  async healthCheck(): Promise<HealthResult> {
    try {
      const r = await this.call(METHODS.installmentOptions, { amount: 100 }, 1);
      return r?.Code === 0 ? { ok: true } : { ok: false, detail: `${r?.Code ?? ""} ${r?.Message ?? ""}`.trim() || "unexpected response" };
    } catch (e) { return { ok: false, detail: (e as Error).message }; }
  }

  private refString(r: CallbackRef) { return `${r.o}|${r.t}|${r.a}|${r.c}`; }

  async createCheckout(input: CheckoutInput): Promise<CheckoutSession> {
    const currency = CURRENCY_CODES[input.currency.toUpperCase()];
    if (!currency) throw new ToslaError(`unsupported currency ${input.currency}`);
    if (!/^https:\/\//.test(input.callbackUrl)) throw new ToslaError("callbackUrl must be https");
    if (!Number.isInteger(input.amount) || input.amount <= 0) throw new ToslaError("invalid amount");
    const t = toslaOrderId(input.orderNumber);
    const ref: CallbackRef = { o: input.orderId, t, a: input.amount, c: input.currency.toUpperCase() };
    const cb = new URL(input.callbackUrl);
    cb.searchParams.set("o", ref.o); cb.searchParams.set("t", ref.t); cb.searchParams.set("a", String(ref.a)); cb.searchParams.set("c", ref.c);
    cb.searchParams.set("s", await hmac(this.p.secrets.apiPass, this.refString(ref)));
    const r = await this.call(METHODS.threeDPayment, {
      orderId: t,
      callbackUrl: cb.toString(),
      amount: input.amount, // minor units: 1522 = 15,22 TL
      currency,
      installmentCount: 0, // always a single payment (tek çekim)
      description: `Sipariş ${input.orderNumber}`.slice(0, 256),
      extraParameters: input.orderId, // echoed back by inquiry: maps Tosla's order to ours
    });
    if (r?.Code !== 0 || !r.ThreeDSessionId) throw new ToslaError(`Tosla threeDPayment failed: ${r?.Code ?? ""} ${r?.Message ?? "unknown"}`.trim(), r?.Code);
    return { providerToken: t, redirectUrl: this.base + HOSTED_PAGE_PATH + encodeURIComponent(r.ThreeDSessionId) };
  }

  /** Server-to-server status by Tosla order id. Not available in Tosla's test environment. */
  async retrieve(providerToken: string, expected?: { orderId: string; amount: number; currency: string }): Promise<PaymentEvent> {
    if (this.sandbox) throw new ToslaError("Tosla test ortamında ödeme sorgulama (inquiry) yok; durum yalnızca callback ile gelir");
    const r = await this.call(METHODS.inquiry, { orderId: providerToken }, 2);
    if (r?.Code !== 0) throw new ToslaError(`Tosla inquiry failed: ${r?.Code ?? ""} ${r?.Message ?? ""}`.trim(), r?.Code);
    if (r.OrderId && String(r.OrderId) !== providerToken) throw new PaymentMismatchError("inquiry returned a different order");
    const orderId = typeof r.ExtraParameters === "string" ? r.ExtraParameters.trim() : "";
    if (!orderId) throw new PaymentMismatchError("inquiry without our order reference");
    const status = mapRequestStatus(Number(r.RequestStatus), r.BankResponseCode);
    const currency = Object.entries(CURRENCY_CODES).find(([, n]) => n === Number(r.Currency))?.[0] ?? String(r.Currency);
    const ev: PaymentEvent = {
      eventId: `tosla:${providerToken}:${status}`, providerTxId: providerToken, orderId, status, amount: Number(r.Amount), currency,
      raw: { requestStatus: r.RequestStatus, bankResponseCode: r.BankResponseCode, bankResponseMessage: r.BankResponseMessage, transactionId: r.TransactionId, installmentCount: r.InstallmentCount },
    };
    if (expected) {
      if (ev.orderId !== expected.orderId) throw new PaymentMismatchError("order mismatch");
      if (ev.amount !== expected.amount) throw new PaymentMismatchError(`amount mismatch: expected ${expected.amount}, got ${ev.amount}`);
      if (ev.currency !== expected.currency) throw new PaymentMismatchError("currency mismatch");
    }
    return ev;
  }

  /**
   * The browser POSTs Tosla's 3D result to the callback URL. Checks, in order:
   *  1. our signed reference in the callback URL (order, Tosla order, amount, currency),
   *  2. Tosla's hash over the result fields (needs the API pass),
   *  3. in production, an inquiry: the authoritative status and amount.
   * Tosla's test environment has no inquiry, there the hash-verified callback decides.
   */
  async verifyWebhook(request: Request, rawBody: string): Promise<PaymentEvent> {
    const q = new URL(request.url).searchParams;
    const sig = q.get("s");
    let ref: CallbackRef | null = null;
    if (sig) {
      const r: CallbackRef = { o: q.get("o") ?? "", t: q.get("t") ?? "", a: Number(q.get("a")), c: q.get("c") ?? "" };
      if (!r.o || !r.t || !Number.isInteger(r.a) || !r.c) throw new WebhookSignatureError("incomplete callback reference");
      if (!safeEqual(await hmac(this.p.secrets.apiPass, this.refString(r)), sig)) throw new WebhookSignatureError("callback reference signature mismatch");
      ref = r;
    }

    const f = await readCallback(request, rawBody);
    if (!f.Hash) throw new WebhookSignatureError("callback without Hash");
    if (!safeEqual(await callbackHash(this.p.secrets.apiPass, f), f.Hash)) throw new WebhookSignatureError();
    if (f.ClientId !== this.p.config.clientId) throw new PaymentMismatchError("callback for another merchant");
    if (!f.OrderId) throw new ToslaError("callback without OrderId");
    if (ref && f.OrderId !== ref.t) throw new PaymentMismatchError("callback order mismatch");

    // Production: the inquiry decides (status, amount, our order id via ExtraParameters); the URL reference, when present, must agree.
    if (!this.sandbox) return this.retrieve(f.OrderId, ref ? { orderId: ref.o, amount: ref.a, currency: ref.c } : undefined);
    // Test environment has no inquiry: only a signed URL reference can tie the result to an order and an amount.
    if (!ref) throw new WebhookSignatureError("callback URL without our reference (required in the test environment)");
    const status: PaymentEvent["status"] = f.BankResponseCode === "00" ? "succeeded" : "failed";
    return {
      eventId: `tosla:${ref.t}:${status}`, providerTxId: ref.t, orderId: ref.o, status, amount: ref.a, currency: ref.c,
      raw: { sandbox: true, mdStatus: f.MdStatus, requestStatus: f.RequestStatus, bankResponseCode: f.BankResponseCode, bankResponseMessage: f.BankResponseMessage },
    };
  }

  /**
   * Full refund with nothing refunded yet: `void` first (works until the bank's end of day, no fee), then `refund` if the bank says
   * the day is closed. Partial refunds always use `refund`. A network failure on `void` is NOT followed by `refund` (the void may have
   * gone through), the error is returned for staff to check.
   */
  async refund(input: RefundInput): Promise<RefundResult> {
    const ok = (r: { Code?: number; BankResponseCode?: string | null }) => r?.Code === 0 && r.BankResponseCode === "00";
    const detail = (r: { Code?: number; Message?: string; BankResponseCode?: string | null; BankResponseMessage?: string | null }) =>
      `${r?.Code ?? ""} ${r?.Message ?? ""} ${r?.BankResponseCode ?? ""} ${r?.BankResponseMessage ?? ""}`.replace(/\s+/g, " ").trim();
    if (input.paymentAmount !== undefined && input.amount === input.paymentAmount && !input.alreadyRefunded) {
      const v = await this.call(METHODS.void, { orderId: input.providerTxId });
      if (ok(v)) return { ok: true, refundId: String(v.TransactionId ?? v.OrderId ?? input.providerTxId) };
    }
    const r = await this.call(METHODS.refund, { orderId: input.providerTxId, amount: input.amount });
    if (ok(r)) return { ok: true, refundId: String(r.TransactionId ?? r.OrderId ?? input.providerTxId) };
    return { ok: false, detail: detail(r) };
  }
}

export const factory: AdapterFactory<ToslaAdapter> = {
  manifest,
  create(creds: IntegrationCredentials, deps: AdapterDeps) {
    return new ToslaAdapter(configSchema.parse({ config: creds.config, secrets: creds.secrets }), deps);
  },
};

