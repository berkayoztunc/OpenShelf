import { asc, eq, sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { channelPrices, inventory, productImages, productVariants, products } from "@openshelf/db";
import type { Db } from "../env";
import { proxyPath } from "./imageProxy";

export interface VariantView {
  id: string; sku: string; barcode: string | null; title: string | null; options: Record<string, string> | null; weightGrams: number | null; position: number; active: boolean;
  prices: { website: number | null; trendyol: number | null }; compareAtPrice: number | null;
  stock: { total: number; reserved: number; safetyStock: number };
}
export interface ImageView { id: string; mediaId: string | null; url: string; alt: string | null; position: number; /** same image served through this store (Trendyol-hosted photos only) */ proxyUrl: string | null }

/**
 * `column IN (ids)` with ONE bound parameter however long the list is. D1 allows 100 bound parameters per query, so
 * drizzle's inArray() (one parameter per id) fails on longer lists: use this for any list that can grow with the catalog.
 */
export const inIds = (column: SQLiteColumn, ids: string[]) => sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`;

function groupBy<T>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, T[]>();
  for (const r of rows) { const k = key(r); const l = m.get(k); if (l) l.push(r); else m.set(k, [r]); }
  return m;
}

/** Batched hydration of variants/prices/stock/images for a set of product rows: always 4 queries, for any number of products. */
export async function hydrateProducts(db: Db, rows: (typeof products.$inferSelect)[]) {
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const ofProducts = sql`(SELECT v.id FROM product_variants v WHERE v.product_id IN (SELECT value FROM json_each(${JSON.stringify(ids)})))`;
  const [vs, prices, inv, imgs] = await Promise.all([
    db.select().from(productVariants).where(inIds(productVariants.productId, ids)).orderBy(asc(productVariants.position)),
    db.select().from(channelPrices).where(sql`${channelPrices.variantId} IN ${ofProducts}`),
    db.select().from(inventory).where(sql`${inventory.variantId} IN ${ofProducts}`),
    db.select().from(productImages).where(inIds(productImages.productId, ids)).orderBy(asc(productImages.position)),
  ]);
  const variantsBy = groupBy(vs, (v) => v.productId);
  const imagesBy = groupBy(imgs, (i) => i.productId);
  const priceBy = new Map<string, { website: number | null; trendyol: number | null; compare: number | null }>();
  for (const p of prices) {
    const e = priceBy.get(p.variantId) ?? { website: null, trendyol: null, compare: null };
    if (p.channel === "website") { e.website = p.price; e.compare = p.compareAtPrice ?? null; }
    if (p.channel === "trendyol") e.trendyol = p.price;
    priceBy.set(p.variantId, e);
  }
  const invBy = new Map(inv.map((i) => [i.variantId, i]));
  return rows.map((p) => ({
    ...p,
    variants: (variantsBy.get(p.id) ?? []).map((v): VariantView => ({
      id: v.id, sku: v.sku, barcode: v.barcode, title: v.title, options: (v.options as Record<string, string> | null) ?? null, weightGrams: v.weightGrams,
      position: v.position, active: v.active,
      prices: { website: priceBy.get(v.id)?.website ?? null, trendyol: priceBy.get(v.id)?.trendyol ?? null }, compareAtPrice: priceBy.get(v.id)?.compare ?? null,
      stock: { total: invBy.get(v.id)?.total ?? 0, reserved: invBy.get(v.id)?.reserved ?? 0, safetyStock: invBy.get(v.id)?.safetyStock ?? 0 },
    })),
    images: (imagesBy.get(p.id) ?? []).map((i): ImageView => ({ id: i.id, mediaId: i.mediaId, url: i.mediaId ? `/media/${i.mediaId}` : i.url ?? "", alt: i.alt, position: i.position, proxyUrl: proxyPath(i) })),
  }));
}
export type ProductView = Awaited<ReturnType<typeof hydrateProducts>>[number];
export const availableOf = (s: { total: number; reserved: number; safetyStock: number }) => Math.max(0, s.total - s.reserved - s.safetyStock);
void eq;
