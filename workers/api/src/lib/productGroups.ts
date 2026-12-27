import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { productGroupItems, productGroups, products } from "@openshelf/db";
import type { Db } from "../env";
import { availableOf, hydrateProducts } from "./catalog";

export interface FamilyMember { id: string; slug: string; name: string; label: string; image: string | null; price: number | null; inStock: boolean }

/** The family of a product as shown under its photo: active members with a website price, in family order. Null when there is nothing to switch to. */
export async function familyOf(db: Db, productId: string, locale: "tr" | "en"): Promise<{ title: string; items: FamilyMember[] } | null> {
  const [own] = await db.select({ groupId: productGroupItems.groupId, titleTr: productGroups.titleTr, titleEn: productGroups.titleEn }).from(productGroupItems)
    .innerJoin(productGroups, eq(productGroups.id, productGroupItems.groupId)).where(eq(productGroupItems.productId, productId)).limit(1);
  if (!own) return null;
  const rows = await db.select({ p: products, labelTr: productGroupItems.labelTr, labelEn: productGroupItems.labelEn }).from(productGroupItems)
    .innerJoin(products, eq(products.id, productGroupItems.productId))
    .where(and(eq(productGroupItems.groupId, own.groupId), eq(products.status, "active"))).orderBy(asc(productGroupItems.position));
  const pick = (tr: string | null, en: string | null) => (locale === "en" && en ? en : tr) ?? "";
  // in chunks: hydration binds one parameter per variant and D1 allows 100 per statement
  const views = []; for (let i = 0; i < rows.length; i += 10) views.push(...await hydrateProducts(db, rows.slice(i, i + 10).map((r) => r.p)));
  const items = views.flatMap((p, i): FamilyMember[] => {
    const vs = p.variants.filter((v) => v.active && v.prices.website != null);
    if (!vs.length) return [];
    return [{
      id: p.id, slug: p.slug, name: pick(p.nameTr, p.nameEn), label: pick(rows[i]!.labelTr, rows[i]!.labelEn), image: p.images[0]?.url ?? null,
      price: Math.min(...vs.map((v) => v.prices.website!)), inStock: vs.some((v) => availableOf(v.stock) > 0),
    }];
  });
  if (!items.some((x) => x.id !== productId)) return null;
  return { title: pick(own.titleTr, own.titleEn), items };
}

export interface GroupSuggestion { name: string; items: { productId: string; name: string; labelTr: string }[] }
/** Words with their end offset, so a label can be cut from the original text. */
const words = (s: string) => [...s.matchAll(/[^\s\-–/|,]+/g)].map((m) => ({ w: m[0].toLocaleLowerCase("tr"), end: m.index + m[0].length }));
const ARTICLES = new Set(["the", "a", "an", "la", "le", "my"]);

/**
 * Families guessed from product names: products of the same category that start with the same word(s) ("Uniq Black", "Uniq Red" -> family
 * "Uniq", labels "Black", "Red"). Only a proposal: the merchant reviews it before it is saved.
 */
export function suggestGroups(rows: { id: string; name: string; categoryId: string | null }[]): GroupSuggestion[] {
  const buckets = new Map<string, { id: string; name: string; ws: ReturnType<typeof words> }[]>();
  for (const r of rows) {
    const name = r.name.trim(); const ws = words(name); if (!ws.length) continue;
    const key = `${r.categoryId ?? ""}|${ws.slice(0, ARTICLES.has(ws[0]!.w) ? 2 : 1).map((x) => x.w).join(" ")}`;
    buckets.set(key, [...(buckets.get(key) ?? []), { id: r.id, name, ws }]);
  }
  const out: GroupSuggestion[] = [];
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    let n = 0; const first = list[0]!;
    while (first.ws[n] && list.every((x) => x.ws[n]?.w === first.ws[n]!.w)) n++;
    out.push({
      name: first.name.slice(0, first.ws[n - 1]!.end).slice(0, 80),
      items: list.slice(0, 40).map((x) => ({ productId: x.id, name: x.name, labelTr: x.name.slice(x.ws[n - 1]!.end).replace(/^[\s\-–/|,]+/, "").slice(0, 40).trim() })),
    });
  }
  return out.sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, "tr"));
}

/** Products of `ids` that already belong to another family. */
export const takenElsewhere = (db: Db, ids: string[], exceptGroup: string | null) =>
  db.select({ productId: productGroupItems.productId, product: products.nameTr, group: productGroups.name }).from(productGroupItems)
    .innerJoin(productGroups, eq(productGroups.id, productGroupItems.groupId)).innerJoin(products, eq(products.id, productGroupItems.productId))
    .where(and(inArray(productGroupItems.productId, ids), exceptGroup ? ne(productGroupItems.groupId, exceptGroup) : undefined));
