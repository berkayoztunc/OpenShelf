import { Hono } from "hono";
import { z } from "zod";
import type { Context } from "hono";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { addresses, auditLogs, productImages, customerConsents, customers, integrationConfigs, inventory, invoices, manualInvoices, orderItems, orders, paymentEvents, payments, productVariants, products, refunds, shipmentEvents, shipments, utmAttributions } from "@openshelf/db";
import { InvalidTransitionError, enqueueJob, transitionOrder } from "@openshelf/core";
import type { PaymentProvider, ShipmentInput, ShippingProvider } from "@openshelf/integration-sdk";
import { HAND_DELIVERY_PROVIDER, HandDeliveryBody, ORDER_STATUSES, OrderAddressBody, orderPricesIncludeTax, OrderStatusBody, RefundBody, ShipmentBody, type OrderStatus } from "@openshelf/shared";
import { stepsTo } from "../lib/shipmentTracking";
import type { AppEnv } from "../env";
import { ApiError, body, likeEscape, notFound, paged, paging } from "../lib/http";
import { audit } from "../lib/audit";
import { requireRole } from "../middleware/auth";
import { getAdapter, getPaymentAdapter, isIntegrationEnabled, isMockModeFresh, logIntegrationEvent } from "../lib/integrations";
import { recheckPayment } from "../lib/payments";
import { checkOrderDeletable, deleteOrderRows, type DeleteBlock } from "../lib/orderDelete";
import { getSettings } from "../lib/settings";
import { INVOICING_PROVIDER_IDS, SHIPPING_PROVIDER_IDS } from "../integrations/registry";
import { availableOf } from "../lib/catalog";
import { buildAmounts, drizzleInvoiceRepo } from "@openshelf/integration-efaturam";

export const adminOrders = new Hono<AppEnv>();

const PAY_FILTER = ["succeeded", "pending", "failed", "refunded"] as const;
const SHIP_FILTER = ["created", "in_transit", "delivered", "returned", "cancelled"] as const;
const INV_FILTER = ["draft", "issuing", "issued", "failed", "cancelled"] as const;
const oneOf = (v: string | undefined, allowed: readonly string[], what: string) => {
  if (!v) return undefined;
  if (v === "none" || allowed.includes(v)) return v;
  throw new ApiError(400, "validation_error", `Unknown ${what}`);
};
const dateParam = (v: string | undefined, endOfDay: boolean) => {
  if (!v) return undefined;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z` : v);
  if (Number.isNaN(d.getTime())) throw new ApiError(400, "validation_error", "Invalid date");
  return d;
};
const intParam = (v: string | undefined) => { if (v === undefined || v === "") return undefined; const n = Number(v); if (!Number.isInteger(n) || n < 0) throw new ApiError(400, "validation_error", "Invalid amount"); return n; };
/** child-table filter: "none" = no row, otherwise a row with that status exists */
const childFilter = (table: "payments" | "shipments" | "invoices", v: string) => {
  // an issued manual invoice linked to the order counts as the order's invoice (drafts don't)
  const manual = table === "invoices"
    ? (v === "none" ? sql` AND NOT EXISTS (SELECT 1 FROM manual_invoices m WHERE m.order_id = ${orders.id} AND m.status <> 'draft')` : sql` OR EXISTS (SELECT 1 FROM manual_invoices m WHERE m.order_id = ${orders.id} AND m.status = ${v})`)
    : sql``;
  return v === "none"
    ? sql`(NOT EXISTS (SELECT 1 FROM ${sql.raw(table)} x WHERE x.order_id = ${orders.id})${manual})`
    : sql`(EXISTS (SELECT 1 FROM ${sql.raw(table)} x WHERE x.order_id = ${orders.id} AND x.status = ${v})${manual})`;
};
/** Invoices of these orders: automatic ones plus non-draft manual invoices linked to the order (same row shape, `manual: true`). */
async function orderInvoicesOf(db: AppEnv["Variables"]["db"], ids: string[]) {
  if (!ids.length) return [];
  const [auto, manual] = await Promise.all([
    db.select().from(invoices).where(inArray(invoices.orderId, ids)),
    db.select().from(manualInvoices).where(and(inArray(manualInvoices.orderId, ids), sql`${manualInvoices.status} <> 'draft'`)),
  ]);
  return [
    ...auto.map((i) => ({ ...i, manual: false })),
    ...manual.map((m) => ({ id: m.id, orderId: m.orderId!, type: m.type ?? "e_arsiv", provider: m.provider ?? "efaturam", providerInvoiceId: m.providerInvoiceId, number: m.number, pdfUrl: m.pdfUrl, status: m.status, createdAt: m.issuedAt ?? m.createdAt, manual: true })),
  ];
}

function orderListFilters(c: { req: { query(k: string): string | undefined } }, opts: { withStatus: boolean }) {
  const conds = [];
  const source = c.req.query("source"); const q = c.req.query("q")?.trim();
  if (opts.withStatus) {
    const status = c.req.query("status");
    if (status) {
      const list = status.split(",").map((x) => x.trim()).filter(Boolean);
      if (list.some((x) => !(ORDER_STATUSES as readonly string[]).includes(x))) throw new ApiError(400, "validation_error", "Unknown status");
      conds.push(list.length === 1 ? eq(orders.status, list[0]!) : inArray(orders.status, list));
    }
  }
  if (source) conds.push(eq(orders.source, source));
  if (q) {
    const l = `%${likeEscape(q)}%`;
    conds.push(sql`(${orders.number} LIKE ${l} ESCAPE '\\' OR ${orders.email} LIKE ${l} ESCAPE '\\'
      OR json_extract(${orders.shippingAddress}, '$.name') LIKE ${l} ESCAPE '\\' OR json_extract(${orders.shippingAddress}, '$.surname') LIKE ${l} ESCAPE '\\'
      OR json_extract(${orders.shippingAddress}, '$.phone') LIKE ${l} ESCAPE '\\' OR json_extract(${orders.shippingAddress}, '$.city') LIKE ${l} ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = ${orders.id} AND (i.sku LIKE ${l} ESCAPE '\\' OR i.name LIKE ${l} ESCAPE '\\'))
      OR EXISTS (SELECT 1 FROM shipments sh WHERE sh.order_id = ${orders.id} AND sh.tracking_number LIKE ${l} ESCAPE '\\'))`);
  }
  const payment = oneOf(c.req.query("payment"), PAY_FILTER, "payment status"); if (payment) conds.push(childFilter("payments", payment));
  const shipping = oneOf(c.req.query("shipping"), SHIP_FILTER, "shipment status"); if (shipping) conds.push(childFilter("shipments", shipping));
  const invoice = oneOf(c.req.query("invoice"), INV_FILTER, "invoice status"); if (invoice) conds.push(childFilter("invoices", invoice));
  const from = dateParam(c.req.query("from"), false); if (from) conds.push(sql`${orders.createdAt} >= ${Math.floor(from.getTime() / 1000)}`);
  const to = dateParam(c.req.query("to"), true); if (to) conds.push(sql`${orders.createdAt} <= ${Math.floor(to.getTime() / 1000)}`);
  const min = intParam(c.req.query("minTotal")); if (min !== undefined) conds.push(sql`${orders.total} >= ${min}`);
  const max = intParam(c.req.query("maxTotal")); if (max !== undefined) conds.push(sql`${orders.total} <= ${max}`);
  return conds.length ? and(...conds) : undefined;
}

type Addr = { name?: string; surname?: string; city?: string; district?: string; phone?: string } | null;
const latestBy = <T extends { orderId: string; createdAt: Date }>(rows: T[]) => {
  const m = new Map<string, T>();
  for (const r of rows) { const cur = m.get(r.orderId); if (!cur || r.createdAt.getTime() >= cur.createdAt.getTime()) m.set(r.orderId, r); }
  return m;
};

adminOrders.get("/orders", requireRole("staff"), async (c) => {
  const p = paging(c); const db = c.get("db");
  const where = orderListFilters(c, { withStatus: true });
  const rows = await db.select().from(orders).where(where).orderBy(desc(orders.createdAt)).limit(p.pageSize).offset(p.offset);
  const [t] = await db.select({ n: sql<number>`count(*)` }).from(orders).where(where);
  const ids = rows.map((r) => r.id);
  const [pays, items, ships, invs] = ids.length ? await Promise.all([
    db.select().from(payments).where(inArray(payments.orderId, ids)),
    db.select().from(orderItems).where(inArray(orderItems.orderId, ids)),
    db.select().from(shipments).where(inArray(shipments.orderId, ids)),
    orderInvoicesOf(db, ids),
  ]) : [[], [], [], []];
  const mockIds = new Set(pays.filter((x) => x.isMock).map((x) => x.orderId));
  const lastPay = latestBy(pays); const lastShip = latestBy(ships); const lastInv = latestBy(invs);
  const itemsBy = new Map<string, typeof items>();
  for (const i of items) { const a = itemsBy.get(i.orderId); if (a) a.push(i); else itemsBy.set(i.orderId, [i]); }
  return c.json(paged(rows.map(({ trackingToken: _t, ...o }) => {
    const addr = o.shippingAddress as Addr; const its = itemsBy.get(o.id) ?? [];
    const pay = lastPay.get(o.id); const sh = lastShip.get(o.id); const inv = lastInv.get(o.id);
    return {
      ...o, isMock: mockIds.has(o.id),
      customerName: [addr?.name, addr?.surname].filter(Boolean).join(" ") || null, city: addr?.city ?? null, district: addr?.district ?? null, phone: addr?.phone ?? null,
      itemCount: its.reduce((n, i) => n + i.quantity, 0), lineCount: its.length,
      lines: its.slice(0, 3).map((i) => ({ name: i.name, sku: i.sku, quantity: i.quantity })),
      payment: pay ? { status: pay.status, provider: pay.provider } : null,
      shipment: sh ? { status: sh.status, provider: sh.provider ?? null, carrier: sh.carrier ?? null, trackingNumber: sh.trackingNumber ?? null, trackingUrl: sh.trackingUrl ?? null } : null,
      invoice: inv ? { status: inv.status, number: inv.number ?? null } : null,
    };
  }), t?.n ?? 0, p));
});

/** Per-status order counts for the list tabs (honours every filter except status itself). */
adminOrders.get("/orders/counts", requireRole("staff"), async (c) => {
  const db = c.get("db");
  const where = orderListFilters(c, { withStatus: false });
  const rows = await db.select({ status: orders.status, n: sql<number>`count(*)` }).from(orders).where(where).groupBy(orders.status);
  const byStatus: Record<string, number> = {};
  for (const r of rows) byStatus[r.status] = r.n;
  return c.json({ byStatus, total: rows.reduce((n, r) => n + r.n, 0) });
});

/**
 * Product id + first photo for each order line, for thumbnails in the order detail. Lines are matched by variant id,
 * or by SKU when the variant link is missing (e.g. a marketplace order for an unmapped product). Unmatched lines get nulls.
 */
async function lineProducts(db: AppEnv["Variables"]["db"], items: { variantId: string | null; sku: string }[]) {
  const vids = [...new Set(items.map((i) => i.variantId).filter((v): v is string => !!v))];
  const skus = [...new Set(items.filter((i) => !i.variantId).map((i) => i.sku).filter(Boolean))];
  const byVariant = new Map<string, string>(); const bySku = new Map<string, string>();
  if (vids.length || skus.length) {
    const vs = await db.select({ id: productVariants.id, sku: productVariants.sku, productId: productVariants.productId }).from(productVariants)
      .where(vids.length && skus.length ? or(inArray(productVariants.id, vids), inArray(productVariants.sku, skus)) : vids.length ? inArray(productVariants.id, vids) : inArray(productVariants.sku, skus));
    for (const v of vs) { byVariant.set(v.id, v.productId); if (v.sku) bySku.set(v.sku, v.productId); }
  }
  const pids = [...new Set([...byVariant.values(), ...bySku.values()])];
  const firstImage = new Map<string, string>();
  if (pids.length) {
    const imgs = await db.select({ productId: productImages.productId, mediaId: productImages.mediaId, url: productImages.url }).from(productImages)
      .where(inArray(productImages.productId, pids)).orderBy(asc(productImages.position));
    for (const i of imgs) if (!firstImage.has(i.productId)) { const u = i.mediaId ? `/media/${i.mediaId}` : i.url; if (u) firstImage.set(i.productId, u); }
  }
  return (i: { variantId: string | null; sku: string }) => {
    const productId = (i.variantId ? byVariant.get(i.variantId) : undefined) ?? bySku.get(i.sku) ?? null;
    return { productId, imageUrl: productId ? firstImage.get(productId) ?? null : null };
  };
}

adminOrders.get("/orders/:id", requireRole("staff"), async (c) => {
  const db = c.get("db"); const id = c.req.param("id");
  const [o] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!o) throw notFound("Order");
  const [items, pays, ships, invs, refs] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, id)),
    db.select().from(payments).where(eq(payments.orderId, id)),
    db.select().from(shipments).where(eq(shipments.orderId, id)),
    orderInvoicesOf(db, [id]),
    db.select().from(refunds).where(eq(refunds.orderId, id)),
  ]);
  const payIds = pays.map((x) => x.id);
  const pe = payIds.length ? await db.select().from(paymentEvents).where(inArray(paymentEvents.paymentId, payIds)) : [];
  const au = await db.select().from(auditLogs).where(and(eq(auditLogs.entity, "order"), eq(auditLogs.entityId, id))).orderBy(desc(auditLogs.id)).limit(100);
  const events = [
    ...pe.map((e) => ({ at: e.at, type: `payment.${e.type}`, detail: e.payload })),
    ...au.map((e) => ({ at: e.at, type: e.action, detail: e.meta, adminId: e.adminId })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const { trackingToken: _t, ...order } = o;
  const line = await lineProducts(db, items);
  return c.json({ ...order, isMock: pays.some((x) => x.isMock), items: items.map((i) => ({ ...i, ...line(i) })), payments: pays, shipments: ships, invoices: invs, refunds: refs, events });
});

adminOrders.post("/orders/:id/status", requireRole("staff"), async (c) => {
  const id = c.req.param("id"); const { status } = await body(c, OrderStatusBody);
  if (status === "paid" || status === "refunded") throw new ApiError(400, "use_payment_flow", `Status ${status} is set by the payment/refund flow`);
  try {
    const { from } = await transitionOrder(c.get("db"), id, status as OrderStatus);
    await audit(c, "order.status", "order", id, { from, to: status });
    return c.json({ id, status });
  } catch (e) {
    if (e instanceof InvalidTransitionError) throw new ApiError(409, "invalid_transition", e.message, { from: e.from, to: e.to });
    if (e instanceof Error && e.message === "order_not_found") throw notFound("Order");
    throw e;
  }
});

const DELETE_MESSAGES: Record<DeleteBlock, string> = {
  not_found: "Order not found",
  not_cancelled: "Only cancelled orders can be deleted",
  not_website: "Marketplace orders cannot be deleted",
  has_payment: "The order has a completed payment",
  has_refund: "The order has a refund",
  has_shipment: "The order has a shipment",
  has_invoice: "The order has an invoice",
  payment_taken: "The payment provider reports this order as paid: re-check the payment instead of deleting",
  payment_unverified: "Could not confirm with the payment provider that this order was not paid",
};
const DeleteCancelledBody = z.object({ ids: z.array(z.string().min(1).max(100)).min(1).max(100).optional() });

/**
 * Delete an abandoned checkout: a website order that was cancelled without being paid, shipped or invoiced. It disappears from
 * lists and statistics. A pending payment is asked from the provider first (a lost callback can leave a paid order cancelled).
 */
adminOrders.delete("/orders/:id", requireRole("admin"), async (c) => {
  const id = c.req.param("id"); const db = c.get("db");
  const chk = await checkOrderDeletable(c.env, db, id);
  if (!chk.ok) {
    if (chk.reason === "not_found") throw notFound("Order");
    throw new ApiError(409, chk.reason!, DELETE_MESSAGES[chk.reason!], chk.detail ? { detail: chk.detail } : undefined);
  }
  if (!(await deleteOrderRows(db, id))) throw new ApiError(409, "not_cancelled", DELETE_MESSAGES.not_cancelled);
  await audit(c, "order.delete", "order", id, { number: chk.number });
  return c.json({ ok: true, id, number: chk.number });
});

/** Bulk clean-up: the given cancelled orders, or (no ids) every cancelled website order, oldest first, at most 100 per call. */
adminOrders.post("/orders/delete-cancelled", requireRole("admin"), async (c) => {
  const db = c.get("db"); const b = await body(c, DeleteCancelledBody);
  const ids = b.ids ?? (await db.select({ id: orders.id }).from(orders).where(and(eq(orders.status, "cancelled"), eq(orders.source, "website"))).orderBy(asc(orders.createdAt)).limit(100)).map((r) => r.id);
  const deleted: { id: string; number?: string }[] = []; const skipped: { id: string; number?: string; reason: DeleteBlock; detail?: string }[] = [];
  for (const id of ids) {
    const chk = await checkOrderDeletable(c.env, db, id);
    if (!chk.ok) { skipped.push({ id, number: chk.number, reason: chk.reason!, ...(chk.detail ? { detail: chk.detail } : {}) }); continue; }
    if (await deleteOrderRows(db, id)) { deleted.push({ id, number: chk.number }); await audit(c, "order.delete", "order", id, { number: chk.number, bulk: true }); }
    else skipped.push({ id, number: chk.number, reason: "not_cancelled" });
  }
  return c.json({ deleted, skipped });
});

/** Ask the payment provider again whether this order was paid; completes the order when the money was taken (lost callback). */
adminOrders.post("/orders/:id/payment/recheck", requireRole("staff"), async (c) => {
  const id = c.req.param("id");
  let r;
  try { r = await recheckPayment(c.env, c.get("db"), id); }
  catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    if (reason === "order_not_found") throw notFound("Order");
    const [p] = await c.get("db").select({ provider: payments.provider }).from(payments).where(eq(payments.orderId, id)).orderBy(desc(payments.createdAt)).limit(1);
    await logIntegrationEvent(c.get("db"), p?.provider ?? "iyzico", "warn", `Payment re-check failed: ${reason}`.slice(0, 500)).catch(() => {});
    throw new ApiError(502, "payment_provider_error", `Could not check the payment: ${reason}`.slice(0, 300));
  }
  await audit(c, "order.payment_recheck", "order", id, { result: r.result, providerStatus: r.providerStatus });
  return c.json({ id, ...r });
});

adminOrders.post("/orders/:id/refund", requireRole("admin"), async (c) => {
  const id = c.req.param("id"); const b = await body(c, RefundBody); const db = c.get("db");
  const [o] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!o) throw notFound("Order");
  const [pay] = await db.select().from(payments).where(and(eq(payments.orderId, id), eq(payments.status, "succeeded"))).limit(1);
  if (!pay || !pay.providerTxId) throw new ApiError(409, "no_payment", "Order has no successful payment to refund");
  const mockNow = await isMockModeFresh(db);
  if (pay.isMock !== mockNow) {
    throw new ApiError(409, "mock_mismatch", pay.isMock
      ? "This payment was made in MOCK mode (no real money moved); it cannot be refunded while mock mode is off. Turn mock mode on to refund it."
      : "This is a REAL payment; it cannot be refunded while mock mode is on (the mock adapter would pretend to refund). Turn mock mode off first.");
  }
  // the provider that took the payment, even if the store has since switched to another one
  const a = await getPaymentAdapter<PaymentProvider>(c.env, db, pay.provider as never);
  if (!a?.adapter.refund) throw new ApiError(501, "refund_unsupported", "Payment provider does not support refunds");
  const refundId = crypto.randomUUID();
  // Single conditional INSERT...SELECT: the cap check and the pending row are one atomic statement (no TOCTOU between concurrent refunds).
  const ins = await c.env.DB.prepare(
    `INSERT INTO refunds (id, payment_id, order_id, amount, reason, status, created_by, created_at)
     SELECT ?1, ?2, ?3, ?4, ?5, 'pending', ?6, unixepoch()
     WHERE COALESCE((SELECT SUM(amount) FROM refunds WHERE payment_id = ?2 AND status <> 'failed'), 0) + ?4 <= (SELECT amount FROM payments WHERE id = ?2)`)
    .bind(refundId, pay.id, id, b.amount, b.reason ?? null, c.get("admin")!.id).run();
  if (!ins.meta.changes) throw new ApiError(400, "refund_exceeds_payment", "Refund exceeds paid amount");
  const [prior] = await db.select({ s: sql<number>`COALESCE(SUM(amount),0)` }).from(refunds).where(and(eq(refunds.paymentId, pay.id), sql`${refunds.status} <> 'failed'`, sql`${refunds.id} <> ${refundId}`));
  const r = await a.adapter.refund({ providerTxId: pay.providerTxId, amount: b.amount, currency: pay.currency, reason: b.reason, ip: c.get("ip"), paymentAmount: pay.amount, alreadyRefunded: prior?.s ?? 0 }).catch((e: unknown) => ({ ok: false, detail: e instanceof Error ? e.message : "error" }) as { ok: boolean; refundId?: string; detail?: string });
  await db.update(refunds).set({ status: r.ok ? "succeeded" : "failed", providerRefundId: r.refundId ?? null }).where(eq(refunds.id, refundId));
  if (!r.ok) { await audit(c, "order.refund_failed", "order", id, { amount: b.amount }); throw new ApiError(502, "refund_failed", "Provider rejected the refund", { detail: r.detail }); }
  const [total] = await db.select({ s: sql<number>`COALESCE(SUM(amount),0)` }).from(refunds).where(and(eq(refunds.paymentId, pay.id), eq(refunds.status, "succeeded")));
  const full = (total?.s ?? 0) >= pay.amount;
  if (full) {
    await db.update(payments).set({ status: "refunded", updatedAt: new Date() }).where(eq(payments.id, pay.id));
    await transitionOrder(db, id, "refunded").catch(() => {});
  }
  await audit(c, "order.refund", "order", id, { amount: b.amount, full });
  return c.json({ id: refundId, ok: true, full });
});

/** Correct the delivery address of a website order that has not shipped yet (typo, wrong district the carrier rejects...). */
adminOrders.put("/orders/:id/shipping-address", requireRole("staff"), async (c) => {
  const id = c.req.param("id"); const b = await body(c, OrderAddressBody); const db = c.get("db");
  const [o] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!o) throw notFound("Order");
  if (o.source !== "website") throw new ApiError(409, "channel_managed", `The address of ${o.source} orders is managed by the marketplace`);
  if (!["pending", "awaiting_payment", "paid", "fulfilling"].includes(o.status)) throw new ApiError(409, "invalid_order_state", "The address can only be changed before the order ships");
  const prev = (o.shippingAddress ?? {}) as Record<string, unknown>;
  const clean = (v: string | undefined) => { const t = v?.trim(); return t ? t : undefined; };
  const next: Record<string, unknown> = { ...prev, name: b.name.trim(), phone: b.phone.trim(), line1: b.line1.trim(), city: b.city.trim() };
  for (const k of ["surname", "line2", "district", "zip"] as const) { const v = clean(b[k]); if (v === undefined) delete next[k]; else next[k] = v; }
  const changed = Object.keys(next).concat(Object.keys(prev)).filter((k, i, a) => a.indexOf(k) === i && prev[k] !== next[k]);
  if (changed.length) {
    await db.update(orders).set({ shippingAddress: next as typeof o.shippingAddress, updatedAt: new Date() }).where(eq(orders.id, id));
    await audit(c, "order.address", "order", id, { changed }); // field names only: no personal data in the audit log
  }
  return c.json({ id, shippingAddress: next, changed });
});

/** Order + enabled shipping provider + the parcel/recipient data both the quote list and the shipment creation use. */
async function shipmentContext(c: Context<AppEnv>, id: string) {
  const db = c.get("db");
  const [o] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!o) throw notFound("Order");
  if (o.source !== "website") throw new ApiError(409, "channel_managed", `Shipping for ${o.source} orders is managed by the marketplace`);
  if (!["paid", "fulfilling"].includes(o.status)) throw new ApiError(409, "invalid_order_state", "Order must be paid before shipping");
  const [hand] = await db.select({ id: shipments.id }).from(shipments).where(and(eq(shipments.orderId, id), eq(shipments.provider, HAND_DELIVERY_PROVIDER))).limit(1);
  if (hand) throw new ApiError(409, "hand_delivered", "This order was handed over in person; no carrier shipment is needed");
  let a = null; let pid = "geliver";
  for (const p of SHIPPING_PROVIDER_IDS) { a = await getAdapter<ShippingProvider>(c.env, db, p); if (a) { pid = p; break; } }
  if (!a) throw new ApiError(503, "shipping_unavailable", "No shipping provider enabled");
  const addr = o.shippingAddress as { name: string; surname?: string; phone: string; line1: string; line2?: string; city: string; district?: string; zip?: string };
  const items = await db.select({ q: orderItems.quantity, w: productVariants.weightGrams }).from(orderItems).leftJoin(productVariants, eq(productVariants.id, orderItems.variantId)).where(eq(orderItems.orderId, id));
  const grams = items.reduce((s, i) => s + (i.w ?? 500) * i.q, 0);
  const input: ShipmentInput = { orderId: id, recipient: { name: [addr.name, addr.surname].filter(Boolean).join(" "), phone: addr.phone, email: o.email, address: [addr.line1, addr.line2].filter(Boolean).join(" "), city: addr.city, district: addr.district, zip: addr.zip }, parcels: [{ weightKg: Math.max(0.1, grams / 1000) }] };
  return { db, o, adapter: a.adapter, pid, input };
}

/** Carrier offers for this order's parcel, cheapest first: the choices of the "create shipment" dialog. */
adminOrders.get("/orders/:id/shipment/quotes", requireRole("staff"), async (c) => {
  const { adapter, pid, input } = await shipmentContext(c, c.req.param("id"));
  let quotes;
  try { quotes = await adapter.quote(input); }
  catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    await logIntegrationEvent(c.get("db"), pid, "warn", `Shipping quotes failed: ${reason}`.slice(0, 500)).catch(() => {});
    throw new ApiError(502, "shipping_provider_error", `Could not load shipping offers: ${reason}`.slice(0, 300));
  }
  const seen = new Set<string>();
  const items = quotes.filter((q) => q.serviceId && !seen.has(q.serviceId) && seen.add(q.serviceId)).sort((x, y) => x.price - y.price);
  // Geliver test mode: labels are free test labels, no real carrier pick-up
  const testMode = (adapter as { testMode?: boolean }).testMode === true;
  return c.json({ provider: pid, weightKg: input.parcels[0]!.weightKg, testMode, items });
});

adminOrders.post("/orders/:id/shipment", requireRole("staff"), async (c) => {
  const id = c.req.param("id"); const b = await body(c, ShipmentBody);
  const { db, o, adapter, pid, input } = await shipmentContext(c, id);
  let res;
  try { res = await adapter.createShipment(input, b.serviceId); }
  catch (e) {
    // show the carrier's own reason (bad address, phone, service code, balance...) instead of a blank server error
    const reason = e instanceof Error ? e.message : String(e);
    await logIntegrationEvent(db, pid, "error", `Shipment for order ${o.number} failed: ${reason}`.slice(0, 500), { serviceId: b.serviceId }).catch(() => {});
    throw new ApiError(502, "shipping_provider_error", `Could not create the shipment: ${reason}`.slice(0, 300));
  }
  const sid = crypto.randomUUID();
  await db.insert(shipments).values({ id: sid, orderId: id, provider: pid, providerShipmentId: res.providerShipmentId, carrier: res.carrier ?? null, trackingNumber: res.trackingNumber ?? null, labelUrl: res.labelUrl ?? null, status: "created" });
  if (o.status === "paid") await transitionOrder(db, id, "fulfilling").catch(() => {});
  await audit(c, "order.shipment", "order", id, { shipmentId: sid, serviceId: b.serviceId });
  return c.json({ id: sid, ...res }, 201);
});

/**
 * Hand delivery (website orders only): the store gave the parcel to the customer itself — no carrier, no tracking code.
 * Records a delivered "hand" shipment and walks the order to delivered. Intermediate steps stay silent (no "shipped, here is your
 * tracking link" mail without a link); the customer gets only the "delivered" message, and only when `notify` is on.
 */
adminOrders.post("/orders/:id/hand-delivery", requireRole("staff"), async (c) => {
  const id = c.req.param("id"); const b = await body(c, HandDeliveryBody); const db = c.get("db");
  const [o] = await db.select({ id: orders.id, number: orders.number, source: orders.source, status: orders.status }).from(orders).where(eq(orders.id, id)).limit(1);
  if (!o) throw notFound("Order");
  if (o.source !== "website") throw new ApiError(409, "channel_managed", `Delivery of ${o.source} orders is managed by the marketplace`);
  if (!["paid", "fulfilling", "shipped"].includes(o.status)) throw new ApiError(409, "invalid_order_state", "Only paid orders that are not delivered yet can be handed over");
  const existing = await db.select({ provider: shipments.provider, status: shipments.status }).from(shipments).where(eq(shipments.orderId, id));
  if (existing.some((s) => s.provider === HAND_DELIVERY_PROVIDER)) throw new ApiError(409, "hand_delivered", "This order is already marked as handed over");
  if (existing.some((s) => !["cancelled", "returned"].includes(s.status))) throw new ApiError(409, "carrier_shipment_exists", "A carrier shipment exists for this order; cancel it first");
  const steps = stepsTo(o.status as OrderStatus, "delivered");
  try {
    for (const next of steps) await transitionOrder(db, id, next, new Date(), { notify: next === "delivered" && b.notify });
  } catch (e) {
    if (e instanceof InvalidTransitionError) throw new ApiError(409, "invalid_transition", e.message, { from: e.from, to: e.to });
    throw e;
  }
  const sid = crypto.randomUUID();
  await db.insert(shipments).values({ id: sid, orderId: id, provider: HAND_DELIVERY_PROVIDER, carrier: "Elden teslimat", trackingNumber: null, status: "delivered" });
  await db.insert(shipmentEvents).values({ shipmentId: sid, status: "delivered", detail: (b.note || "Elden teslim edildi").slice(0, 300) });
  await audit(c, "order.hand_delivery", "order", id, { from: o.status, notify: b.notify, ...(b.note ? { note: b.note } : {}) });
  return c.json({ id, status: "delivered", shipmentId: sid }, 201);
});

/** What the automatic invoice for this order will contain: KDV-inclusive basis, lines, KDV per rate and the total (must equal what was paid). */
adminOrders.get("/orders/:id/invoice/preview", requireRole("staff"), async (c) => {
  const id = c.req.param("id"); const db = c.get("db");
  const [o] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!o) throw notFound("Order");
  if (o.source !== "website") throw new ApiError(409, "channel_managed", `Invoicing for ${o.source} orders is managed by the marketplace`);
  const input = await drizzleInvoiceRepo(db).loadOrder(id);
  if (!input) throw notFound("Order");
  let amounts;
  try { amounts = buildAmounts(input.lines); } catch (e) { throw new ApiError(409, "invoice_not_possible", e instanceof Error ? e.message : "Invoice cannot be built"); }
  const total = amounts.invoiceTotal.payableAmount;
  return c.json({
    pricesIncludeTax: orderPricesIncludeTax(o), currency: o.currency, orderTotal: o.total,
    lines: amounts.invoiceLines.map((l) => ({ name: l.itemName, quantity: l.quantity, net: l.taxableAmount, tax: l.taxAmount, rate: l.taxPercent, total: l.taxableAmount + l.taxAmount })),
    byRate: amounts.totalTax.subTotalTaxes.map((s) => ({ rate: s.percent, net: s.taxableAmount, tax: s.taxAmount })),
    net: amounts.invoiceTotal.taxExclusiveAmount, tax: amounts.totalTax.totalTaxAmount, total, matchesOrder: total === o.total,
  });
});

adminOrders.post("/orders/:id/invoice", requireRole("staff"), async (c) => {
  const id = c.req.param("id"); const db = c.get("db");
  const [o] = await db.select({ status: orders.status, source: orders.source }).from(orders).where(eq(orders.id, id)).limit(1);
  if (!o) throw notFound("Order");
  if (o.source !== "website") throw new ApiError(409, "channel_managed", `Invoicing for ${o.source} orders is managed by the marketplace`);
  if (["pending", "awaiting_payment", "cancelled"].includes(o.status)) throw new ApiError(409, "invalid_order_state", "Order is not paid");
  let on = false;
  for (const p of INVOICING_PROVIDER_IDS) if (await isIntegrationEnabled(c.env, db, p)) { on = true; break; }
  if (!on) throw new ApiError(503, "invoicing_unavailable", "No invoicing provider enabled");
  const [m] = await db.select({ number: manualInvoices.number }).from(manualInvoices).where(and(eq(manualInvoices.orderId, id), inArray(manualInvoices.status, ["issuing", "issued", "cancelling"]))).limit(1);
  if (m) throw new ApiError(409, "already_invoiced", `This order already has a manual invoice${m.number ? ` (${m.number})` : ""}`);
  await enqueueJob(db, { kind: "invoice.issue", payload: { orderId: id }, dedupeKey: `invoice.issue:${id}` });
  await audit(c, "order.invoice", "order", id);
  return c.json({ queued: true }, 202);
});

// ---------- customers ----------
adminOrders.get("/customers", requireRole("staff"), async (c) => {
  const p = paging(c); const db = c.get("db"); const q = c.req.query("q")?.trim();
  const where = q ? sql`(${customers.email} LIKE ${`%${likeEscape(q)}%`} ESCAPE '\\' OR ${customers.name} LIKE ${`%${likeEscape(q)}%`} ESCAPE '\\')` : undefined;
  const rows = await db.select().from(customers).where(where).orderBy(desc(customers.createdAt)).limit(p.pageSize).offset(p.offset);
  const [t] = await db.select({ n: sql<number>`count(*)` }).from(customers).where(where);
  return c.json(paged(rows, t?.n ?? 0, p));
});
adminOrders.get("/customers/:id", requireRole("staff"), async (c) => {
  const db = c.get("db"); const id = c.req.param("id");
  const [cu] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
  if (!cu) throw notFound("Customer");
  const os = await db.select({ id: orders.id, number: orders.number, status: orders.status, total: orders.total, currency: orders.currency, createdAt: orders.createdAt }).from(orders).where(eq(orders.customerId, id)).orderBy(desc(orders.createdAt)).limit(100);
  const adds = await db.select().from(addresses).where(eq(addresses.customerId, id));
  return c.json({ ...cu, orders: os, addresses: adds });
});
/** KVKK: irreversible anonymization of personal data; order financial records are retained. */
adminOrders.post("/customers/:id/anonymize", requireRole("admin"), async (c) => {
  const db = c.get("db"); const id = c.req.param("id");
  const [cu] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
  if (!cu) throw notFound("Customer");
  const anon = `anonymized+${id.slice(0, 8)}@anonymized.invalid`;
  const os = await db.select({ id: orders.id }).from(orders).where(eq(orders.customerId, id));
  const oids = os.map((o) => o.id);
  const stmts: unknown[] = [
    db.update(customers).set({ email: anon, name: null, surname: null, phone: null, anonymizedAt: new Date() }).where(eq(customers.id, id)),
    db.delete(addresses).where(eq(addresses.customerId, id)),
    db.delete(customerConsents).where(eq(customerConsents.customerId, id)),
    db.update(orders).set({ email: anon, shippingAddress: { anonymized: true }, billingAddress: null, clientIp: null, userAgent: null, attribution: null, notes: null }).where(eq(orders.customerId, id)),
  ];
  if (oids.length) stmts.push(db.delete(utmAttributions).where(inArray(utmAttributions.orderId, oids)));
  await db.batch(stmts as never);
  await audit(c, "customer.anonymize", "customer", id, { orders: oids.length });
  return c.json({ ok: true });
});

// ---------- dashboard ----------
function startOfDay(now: Date, tz: string): Date {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(now);
    const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
    const sinceMidnightMs = ((g("hour") * 60 + g("minute")) * 60 + g("second")) * 1000 + now.getMilliseconds();
    return new Date(now.getTime() - sinceMidnightMs);
  } catch { const d = new Date(now); d.setUTCHours(0, 0, 0, 0); return d; }
}
const REVENUE_STATUSES = ["paid", "fulfilling", "shipped", "delivered"] as const;
const DAY = 86400;
const ymd = (unix: number, tz: string) => { try { return new Date(unix * 1000).toLocaleDateString("en-CA", { timeZone: tz }); } catch { return new Date(unix * 1000).toISOString().slice(0, 10); } };

/**
 * Dashboard analytics for the last `days` days (7|30|90) in the store time zone, compared with the same-length period before it.
 * Revenue/orders count paid-or-later orders and exclude mock-mode orders (no real money moved).
 */
adminOrders.get("/dashboard/insights", requireRole("staff"), async (c) => {
  const days = Number(c.req.query("days") ?? 30);
  if (![7, 30, 90].includes(days)) throw new ApiError(400, "validation_error", "days must be 7, 30 or 90");
  const db = c.get("db"); const now = new Date();
  const tz = (await getSettings(db, "general")).timezone;
  const today = Math.floor(startOfDay(now, tz).getTime() / 1000);
  const start = today - (days - 1) * DAY; const prevStart = start - days * DAY; const end = today + DAY;
  const real = sql`o.status IN ('paid','fulfilling','shipped','delivered') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.is_mock = 1)`;

  // one row per (day index since prevStart, channel)
  const daily = await db.all<{ idx: number; source: string; revenue: number; n: number }>(sql`
    SELECT CAST((o.created_at - ${prevStart}) / ${DAY} AS INTEGER) AS idx, o.source AS source, COALESCE(SUM(o.total), 0) AS revenue, COUNT(*) AS n
    FROM orders o WHERE o.created_at >= ${prevStart} AND o.created_at < ${end} AND ${real} GROUP BY idx, o.source`);
  const series = Array.from({ length: days }, (_, i) => ({ date: ymd(start + i * DAY + 3600, tz), revenue: 0, orders: 0, website: 0, trendyol: 0 }));
  const previous = Array.from({ length: days }, (_, i) => ({ date: ymd(prevStart + i * DAY + 3600, tz), revenue: 0, orders: 0 }));
  const channels = { website: { revenue: 0, orders: 0 }, trendyol: { revenue: 0, orders: 0 } };
  const cur = { revenue: 0, orders: 0 }; const prev = { revenue: 0, orders: 0 };
  for (const r of daily) {
    if (r.idx < 0) continue;
    const key: "website" | "trendyol" = r.source === "trendyol" ? "trendyol" : "website";
    if (r.idx >= days) { const row = series[r.idx - days]; if (!row) continue; row.revenue += r.revenue; row.orders += r.n; row[key] += r.revenue; cur.revenue += r.revenue; cur.orders += r.n; channels[key].revenue += r.revenue; channels[key].orders += r.n; }
    else { const row = previous[r.idx]; if (!row) continue; row.revenue += r.revenue; row.orders += r.n; prev.revenue += r.revenue; prev.orders += r.n; }
  }
  const units = await db.all<{ cur: number; qty: number }>(sql`
    SELECT (o.created_at >= ${start}) AS cur, COALESCE(SUM(oi.quantity), 0) AS qty FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE o.created_at >= ${prevStart} AND o.created_at < ${end} AND ${real} GROUP BY cur`);
  const unitsOf = (isCur: number) => units.find((u) => u.cur === isCur)?.qty ?? 0;
  const topProducts = await db.all<{ id: string | null; name: string; qty: number; revenue: number }>(sql`
    SELECT p.id AS id, COALESCE(p.name_tr, oi.name) AS name, SUM(oi.quantity) AS qty, SUM(oi.quantity * oi.unit_price) AS revenue
    FROM order_items oi JOIN orders o ON o.id = oi.order_id LEFT JOIN product_variants v ON v.id = oi.variant_id LEFT JOIN products p ON p.id = v.product_id
    WHERE o.created_at >= ${start} AND o.created_at < ${end} AND ${real} GROUP BY COALESCE(p.id, oi.sku), COALESCE(p.name_tr, oi.name) ORDER BY revenue DESC LIMIT 6`);
  const topCities = await db.all<{ city: string | null; n: number; revenue: number }>(sql`
    SELECT json_extract(o.shipping_address, '$.city') AS city, COUNT(*) AS n, COALESCE(SUM(o.total), 0) AS revenue FROM orders o
    WHERE o.created_at >= ${start} AND o.created_at < ${end} AND ${real} AND json_extract(o.shipping_address, '$.city') IS NOT NULL GROUP BY city ORDER BY n DESC, revenue DESC LIMIT 5`);
  const cust = await db.all<{ cur: number; n: number }>(sql`SELECT (created_at >= ${start}) AS cur, COUNT(*) AS n FROM customers WHERE created_at >= ${prevStart} AND created_at < ${end} AND anonymized_at IS NULL GROUP BY cur`);
  const custOf = (isCur: number) => cust.find((x) => x.cur === isCur)?.n ?? 0;
  const [a] = await db.all<Record<string, number>>(sql`SELECT
    (SELECT COUNT(*) FROM orders o WHERE o.source = 'website' AND o.status IN ('paid','fulfilling') AND NOT EXISTS (SELECT 1 FROM shipments s WHERE s.order_id = o.id)) AS to_ship,
    (SELECT COUNT(*) FROM orders o WHERE o.status IN ('pending','awaiting_payment')) AS awaiting_payment,
    (SELECT COUNT(*) FROM orders o WHERE o.source = 'website' AND o.status IN ('paid','fulfilling','shipped','delivered') AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.order_id = o.id) AND NOT EXISTS (SELECT 1 FROM manual_invoices m WHERE m.order_id = o.id AND m.status IN ('issuing','issued','cancelling'))) AS to_invoice,
    (SELECT COUNT(*) FROM outbox_jobs WHERE status = 'dead') AS failed_jobs,
    (SELECT COUNT(*) FROM inventory i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id WHERE v.active = 1 AND p.status = 'active' AND i.total - i.reserved - i.safety_stock <= 0) AS out_of_stock,
    (SELECT COUNT(*) FROM inventory i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id WHERE v.active = 1 AND p.status = 'active' AND i.total - i.reserved - i.safety_stock BETWEEN 1 AND 5) AS low_stock,
    (SELECT COUNT(*) FROM products p WHERE p.status = 'active' AND NOT EXISTS (SELECT 1 FROM product_images im WHERE im.product_id = p.id)) AS no_image,
    (SELECT COUNT(*) FROM products WHERE status = 'draft') AS drafts`);
  const activity = await db.all<{ id: number; action: string; entity: string | null; entity_id: string | null; at: number; admin_name: string | null }>(sql`
    SELECT l.id AS id, l.action AS action, l.entity AS entity, l.entity_id AS entity_id, l.created_at AS at, ad.name AS admin_name FROM audit_logs l LEFT JOIN admins ad ON ad.id = l.admin_id ORDER BY l.id DESC LIMIT 8`);
  const aov = (x: { revenue: number; orders: number }) => (x.orders ? Math.round(x.revenue / x.orders) : 0);
  return c.json({
    range: { days, timezone: tz, from: ymd(start + 3600, tz), to: ymd(today + 3600, tz) },
    kpis: {
      revenue: { cur: cur.revenue, prev: prev.revenue }, orders: { cur: cur.orders, prev: prev.orders }, aov: { cur: aov(cur), prev: aov(prev) },
      units: { cur: unitsOf(1), prev: unitsOf(0) }, customers: { cur: custOf(1), prev: custOf(0) },
    },
    series, previous, channels,
    topProducts: topProducts.map((t) => ({ productId: t.id, name: t.name, units: t.qty, revenue: t.revenue })),
    topCities: topCities.map((t) => ({ city: t.city, orders: t.n, revenue: t.revenue })),
    attention: { toShip: a?.to_ship ?? 0, awaitingPayment: a?.awaiting_payment ?? 0, toInvoice: a?.to_invoice ?? 0, failedJobs: a?.failed_jobs ?? 0, outOfStock: a?.out_of_stock ?? 0, lowStock: a?.low_stock ?? 0, noImage: a?.no_image ?? 0, drafts: a?.drafts ?? 0 },
    activity: activity.map((x) => ({ id: x.id, action: x.action, entity: x.entity, entityId: x.entity_id, at: new Date(x.at * 1000).toISOString(), admin: x.admin_name })),
  });
});

adminOrders.get("/dashboard", requireRole("staff"), async (c) => {
  const db = c.get("db"); const now = new Date();
  const general = await getSettings(db, "general");
  const today = startOfDay(now, general.timezone);
  const week = new Date(today.getTime() - 6 * 86400_000);
  const isMockOrder = sql`EXISTS (SELECT 1 FROM payments p WHERE p.order_id = ${orders.id} AND p.is_mock = 1)`;
  // Revenue excludes orders paid through the mock provider (no real money); they are reported separately.
  const sales = async (since: Date, mock = false) => {
    const [r] = await db.select({ total: sql<number>`COALESCE(SUM(${orders.total}),0)`, count: sql<number>`count(*)` }).from(orders)
      .where(and(sql`${orders.createdAt} >= ${Math.floor(since.getTime() / 1000)}`, inArray(orders.status, ["paid", "fulfilling", "shipped", "delivered"]), mock ? isMockOrder : sql`NOT ${isMockOrder}`));
    return { total: r?.total ?? 0, count: r?.count ?? 0 };
  };
  const byStatus = await db.select({ s: orders.status, n: sql<number>`count(*)` }).from(orders).groupBy(orders.status);
  const ordersByStatus = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<string, number>;
  for (const r of byStatus) ordersByStatus[r.s] = r.n;
  const low = await db.select({ variantId: inventory.variantId, sku: productVariants.sku, name: products.nameTr, total: inventory.total, reserved: inventory.reserved, safetyStock: inventory.safetyStock })
    .from(inventory).innerJoin(productVariants, eq(productVariants.id, inventory.variantId)).innerJoin(products, eq(products.id, productVariants.productId))
    .where(and(eq(productVariants.active, true), sql`${inventory.total} - ${inventory.reserved} - ${inventory.safetyStock} <= 5`)).orderBy(sql`${inventory.total} - ${inventory.reserved} - ${inventory.safetyStock}`).limit(20);
  const cfgs = await db.select().from(integrationConfigs);
  const drift = await db.all<{ variant_id: string; sku: string; reserved: number; expected: number; total: number }>(sql`
    SELECT i.variant_id, v.sku, i.reserved, i.total,
      COALESCE((SELECT SUM(r.quantity) FROM inventory_reservations r WHERE r.variant_id = i.variant_id AND r.status = 'active'), 0) AS expected
    FROM inventory i JOIN product_variants v ON v.id = i.variant_id
    WHERE i.reserved != COALESCE((SELECT SUM(r.quantity) FROM inventory_reservations r WHERE r.variant_id = i.variant_id AND r.status = 'active'), 0) OR i.total < 0 OR i.reserved < 0 LIMIT 50`);
  return c.json({
    salesToday: await sales(today), salesWeek: await sales(week), mockSalesWeek: await sales(week, true), mockMode: await isMockModeFresh(db),
    originNotice: c.get("derivedWorkersDev") === true ? "derived_origins_workers_dev" : null, ordersByStatus,
    lowStock: low.map((l) => ({ ...l, available: availableOf(l) })),
    integrationHealth: cfgs.map((r) => ({ provider: r.provider, enabled: r.enabled, ok: r.lastHealthOk, detail: r.lastHealthDetail, at: r.lastHealthAt })),
    stockDrift: drift.map((d) => ({ variantId: d.variant_id, sku: d.sku, reserved: d.reserved, expectedReserved: d.expected, total: d.total })),
  });
});
