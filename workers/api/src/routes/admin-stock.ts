import { Hono } from "hono";
import { sql, type SQL } from "drizzle-orm";
import type { AppEnv } from "../env";
import { ApiError, paged, paging } from "../lib/http";
import { requireRole } from "../middleware/auth";

/**
 * Stock history: every change to a variant's stock is written to `inventory_movements` (website sale, refund, manual adjustment,
 * Trendyol sale / cancel / return, Trendyol stock pull). This route lists them newest first with the product, the order behind
 * the change and the stock left right after it.
 */
export const adminStock = new Hono<AppEnv>();

export const STOCK_REASONS = ["adjustment", "sale", "return", "trendyol_sale", "trendyol_cancel", "trendyol_return", "trendyol_sync"] as const;

const day = (v: string | undefined, endOfDay: boolean): number | undefined => {
  if (!v) return undefined;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z` : v);
  if (Number.isNaN(d.getTime())) throw new ApiError(400, "validation_error", "Invalid date");
  return Math.floor(d.getTime() / 1000);
};

interface Row {
  id: number; at: number; delta: number; reason: string; refType: string | null; refId: string | null; variantId: string;
  sku: string | null; variantTitle: string | null; productId: string | null; productName: string | null; orderNumber: string | null; stockAfter: number;
}

adminStock.get("/stock-movements", requireRole("staff"), async (c) => {
  const db = c.get("db"); const p = paging(c, 50, 200);
  const productId = c.req.query("productId") || undefined;
  const variantId = c.req.query("variantId") || undefined;
  const reasons = (c.req.query("reason") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  for (const r of reasons) if (!(STOCK_REASONS as readonly string[]).includes(r)) throw new ApiError(400, "validation_error", `Unknown reason ${r}`);
  const direction = c.req.query("direction") || undefined;
  if (direction && direction !== "in" && direction !== "out") throw new ApiError(400, "validation_error", "direction must be in or out");
  const from = day(c.req.query("from"), false), to = day(c.req.query("to"), true);

  const conds: SQL[] = [];
  if (productId) conds.push(sql`v.product_id = ${productId}`);
  if (variantId) conds.push(sql`m.variant_id = ${variantId}`);
  if (reasons.length) conds.push(sql`m.reason IN (${sql.join(reasons.map((r) => sql`${r}`), sql`, `)})`);
  if (direction === "in") conds.push(sql`m.delta > 0`);
  if (direction === "out") conds.push(sql`m.delta < 0`);
  if (from !== undefined) conds.push(sql`m.created_at >= ${from}`);
  if (to !== undefined) conds.push(sql`m.created_at <= ${to}`);
  const where = conds.length ? sql`WHERE ${sql.join(conds, sql` AND `)}` : sql``;
  const base = sql`FROM inventory_movements m LEFT JOIN product_variants v ON v.id = m.variant_id`;

  const [rows, [sum]] = await Promise.all([
    db.all(sql`SELECT m.id, m.created_at AS at, m.delta, m.reason, m.ref_type AS refType, m.ref_id AS refId, m.variant_id AS variantId,
        v.sku, v.title AS variantTitle, v.product_id AS productId, pr.name_tr AS productName, o.number AS orderNumber,
        COALESCE(i.total, 0) - COALESCE((SELECT SUM(m2.delta) FROM inventory_movements m2 WHERE m2.variant_id = m.variant_id AND m2.id > m.id), 0) AS stockAfter
      ${base}
      LEFT JOIN products pr ON pr.id = v.product_id
      LEFT JOIN inventory i ON i.variant_id = m.variant_id
      LEFT JOIN orders o ON m.ref_type = 'order' AND o.id = m.ref_id
      ${where} ORDER BY m.id DESC LIMIT ${p.pageSize} OFFSET ${p.offset}`) as Promise<Row[]>,
    db.all(sql`SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN m.delta > 0 THEN m.delta ELSE 0 END), 0) AS added,
        COALESCE(SUM(CASE WHEN m.delta < 0 THEN -m.delta ELSE 0 END), 0) AS removed ${base} ${where}`) as Promise<{ n: number; added: number; removed: number }[]>,
  ]);

  // With a product picked, show where its stock stands now, per variant.
  const current = productId ? (await db.all(sql`SELECT v.id AS variantId, v.sku, v.title, COALESCE(i.total, 0) AS total, COALESCE(i.reserved, 0) AS reserved,
      MAX(0, COALESCE(i.total, 0) - COALESCE(i.reserved, 0) - COALESCE(i.safety_stock, 0)) AS available
    FROM product_variants v LEFT JOIN inventory i ON i.variant_id = v.id WHERE v.product_id = ${productId} ORDER BY v.position, v.sku`)) : undefined;

  const items = rows.map((r) => ({
    ...r,
    at: new Date(r.at * 1000).toISOString(),
    orderId: r.refType === "order" ? r.refId : null,
    // manual adjustments keep the note typed by staff (or "product editor") in ref_id
    note: r.refType === "admin" ? r.refId : null,
  }));
  return c.json({ ...paged(items, sum?.n ?? 0, p), summary: { added: sum?.added ?? 0, removed: sum?.removed ?? 0, net: (sum?.added ?? 0) - (sum?.removed ?? 0) }, current });
});
