import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  carts, inventoryReservations, invoices, manualInvoices, manualShipments, marketingEvents, notificationLog, orderItems, orders,
  outboundEmails, paymentEvents, payments, refunds, shipments, utmAttributions,
} from "@openshelf/db";
import type { PaymentProvider } from "@openshelf/integration-sdk";
import type { ProviderId } from "@openshelf/shared";
import type { Db, Env } from "../env";
import { getPaymentAdapter } from "./integrations";

/**
 * Why an order cannot be deleted. Only abandoned checkouts can go: a website order that was cancelled without ever being paid,
 * shipped or invoiced. A "pending" payment is asked from the provider first: a lost callback can leave a PAID order cancelled
 * (seen live), and deleting it would erase the only record of money taken.
 */
export type DeleteBlock =
  | "not_found" | "not_cancelled" | "not_website" | "has_payment" | "has_refund" | "has_shipment" | "has_invoice"
  | "payment_taken" | "payment_unverified";

export interface DeletableCheck { ok: boolean; reason?: DeleteBlock; detail?: string; number?: string }

export async function checkOrderDeletable(env: Env, db: Db, orderId: string): Promise<DeletableCheck> {
  const [o] = await db.select({ id: orders.id, number: orders.number, status: orders.status, source: orders.source }).from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!o) return { ok: false, reason: "not_found" };
  const no = (reason: DeleteBlock, detail?: string): DeletableCheck => ({ ok: false, reason, number: o.number, ...(detail ? { detail } : {}) });
  if (o.status !== "cancelled") return no("not_cancelled");
  if (o.source !== "website") return no("not_website");
  const [ship] = await db.select({ id: shipments.id }).from(shipments).where(eq(shipments.orderId, orderId)).limit(1);
  if (ship) return no("has_shipment");
  const [mship] = await db.select({ id: manualShipments.id }).from(manualShipments).where(eq(manualShipments.orderId, orderId)).limit(1);
  if (mship) return no("has_shipment");
  const [inv] = await db.select({ id: invoices.id }).from(invoices).where(eq(invoices.orderId, orderId)).limit(1);
  if (inv) return no("has_invoice");
  const [minv] = await db.select({ id: manualInvoices.id }).from(manualInvoices).where(eq(manualInvoices.orderId, orderId)).limit(1);
  if (minv) return no("has_invoice");
  const [ref] = await db.select({ id: refunds.id }).from(refunds).where(eq(refunds.orderId, orderId)).limit(1);
  if (ref) return no("has_refund");
  const pays = await db.select().from(payments).where(eq(payments.orderId, orderId)).orderBy(desc(payments.createdAt));
  if (pays.some((p) => p.status === "succeeded" || p.status === "refunded")) return no("has_payment");
  for (const p of pays) {
    if (p.status !== "pending" || !p.providerToken || p.isMock) continue;
    const a = await getPaymentAdapter<PaymentProvider>(env, db, p.provider as ProviderId);
    if (!a) return no("payment_unverified", `payment provider ${p.provider} is not configured`);
    try {
      const ev = await a.adapter.retrieve(p.providerToken);
      if (ev.status === "succeeded" || ev.status === "pending") return no("payment_taken", ev.status);
    } catch (e) {
      return no("payment_unverified", (e instanceof Error ? e.message : String(e)).slice(0, 200));
    }
  }
  return { ok: true, number: o.number };
}

/** Removes the order and everything that only existed for it. Logs (audit, integration events, stock movements) are kept. */
export async function deleteOrderRows(db: Db, orderId: string): Promise<boolean> {
  const payIds = (await db.select({ id: payments.id }).from(payments).where(eq(payments.orderId, orderId))).map((p) => p.id);
  // Every statement runs only while the order is still cancelled: a payment arriving meanwhile revives it, then nothing is touched.
  const still = sql`EXISTS (SELECT 1 FROM orders WHERE id = ${orderId} AND status = 'cancelled')`;
  const res = await db.batch([
    ...(payIds.length ? [db.delete(paymentEvents).where(and(inArray(paymentEvents.paymentId, payIds), still))] : []),
    db.delete(payments).where(and(eq(payments.orderId, orderId), sql`${payments.status} NOT IN ('succeeded','refunded')`, still)),
    db.delete(orderItems).where(and(eq(orderItems.orderId, orderId), still)),
    db.delete(utmAttributions).where(and(eq(utmAttributions.orderId, orderId), still)),
    db.delete(notificationLog).where(and(eq(notificationLog.orderId, orderId), still)),
    db.delete(marketingEvents).where(and(eq(marketingEvents.orderId, orderId), still)),
    db.delete(inventoryReservations).where(and(eq(inventoryReservations.orderId, orderId), sql`${inventoryReservations.status} <> 'active'`, still)),
    db.update(outboundEmails).set({ orderId: null }).where(and(eq(outboundEmails.orderId, orderId), still)),
    db.update(carts).set({ checkedOutOrderId: null }).where(and(eq(carts.checkedOutOrderId, orderId), still)),
    db.delete(orders).where(and(eq(orders.id, orderId), eq(orders.status, "cancelled"))).returning({ id: orders.id }),
  ] as unknown as Parameters<Db["batch"]>[0]);
  const all = res as unknown as unknown[];
  const last = all[all.length - 1] as { id: string }[];
  return last.length > 0;
}
