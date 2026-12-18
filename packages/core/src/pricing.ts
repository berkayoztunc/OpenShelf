import { and, eq, inArray, asc } from "drizzle-orm";
import { products, productVariants, channelPrices, inventory, coupons, productImages, promotions } from "@openshelf/db";
import { applyPromotions, type AppliedPromotion, type PromotionRule } from "./promotions";
import type { CheckoutSettings_ } from "./settings-types";
import type { Db } from "./types";

export class CouponError extends Error { constructor(public code: string, message: string) { super(message); } }

export interface PricedLine {
  variantId: string; productId: string; slug: string; sku: string; name: string; variantTitle: string | null;
  quantity: number; unitPrice: number; compareAtPrice: number | null; lineTotal: number; taxRate: number; available: number; imageUrl: string | null;
  /** cart-promotion discount on this line (minor units, already part of the cart `discount`) */
  promoDiscount: number;
}
export interface PricedCart {
  currency: string; lines: PricedLine[]; invalid: string[]; subtotal: number; discount: number; shipping: number; tax: number; total: number;
  couponCode: string | null; couponError: string | null;
  /** cart promotions applied ("kasa önü fırsatı"); their sum is `promotionDiscount`, which is included in `discount` */
  promotions: AppliedPromotion[]; promotionDiscount: number;
  /** promotions are never combined with a coupon: what the promotions would have taken off had no coupon been applied */
  promotionsSkipped: number;
}

/** Live-or-not promotion rows as engine rules (the engine filters by date/active itself). */
export async function loadPromotionRules(db: Db): Promise<PromotionRule[]> {
  const rows = await db.select().from(promotions).where(eq(promotions.active, true));
  return rows.map((r) => ({ ...r, triggerProductIds: r.triggerProductIds ?? [], targetProductIds: r.targetProductIds ?? [] }));
}

/** `free_shipping` coupons take nothing off the goods; they only zero the shipping fee. */
export async function evaluateCoupon(db: Db, code: string, subtotal: number, now = new Date()): Promise<{ code: string; discount: number; freeShipping: boolean }> {
  const [c] = await db.select().from(coupons).where(eq(coupons.code, code.toUpperCase())).limit(1)
    .then(async (r) => (r.length ? r : await db.select().from(coupons).where(eq(coupons.code, code)).limit(1)));
  if (!c || !c.active) throw new CouponError("coupon_invalid", "Coupon is not valid");
  if (c.expiresAt && c.expiresAt.getTime() <= now.getTime()) throw new CouponError("coupon_expired", "Coupon has expired");
  if (c.maxUses != null && c.used >= c.maxUses) throw new CouponError("coupon_exhausted", "Coupon usage limit reached");
  if (subtotal < c.minSubtotal) throw new CouponError("coupon_min_subtotal", "Minimum cart total not reached");
  if (c.type === "free_shipping") return { code: c.code, discount: 0, freeShipping: true };
  const raw = c.type === "percent" ? Math.floor((subtotal * c.value) / 100) : c.value;
  return { code: c.code, discount: Math.max(0, Math.min(raw, subtotal)), freeShipping: false };
}

/** Server-authoritative pricing: reads prices/stock/tax from DB only. */
export async function priceItems(db: Db, items: { variantId: string; quantity: number }[], opts: {
  settings: CheckoutSettings_; currency: string; defaultTaxRate: number; pricesIncludeTax: boolean; couponCode?: string | null; locale?: "tr" | "en"; now?: Date;
}): Promise<PricedCart> {
  const ids = [...new Set(items.map((i) => i.variantId))];
  const empty: PricedCart = { currency: opts.currency, lines: [], invalid: [], subtotal: 0, discount: 0, shipping: 0, tax: 0, total: 0, couponCode: null, couponError: null, promotions: [], promotionDiscount: 0, promotionsSkipped: 0 };
  if (!ids.length) return empty;
  const rows = await db.select({
    v: productVariants, p: products, price: channelPrices.price, compare: channelPrices.compareAtPrice,
    total: inventory.total, reserved: inventory.reserved, safety: inventory.safetyStock,
  }).from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .leftJoin(channelPrices, and(eq(channelPrices.variantId, productVariants.id), eq(channelPrices.channel, "website")))
    .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
    .where(inArray(productVariants.id, ids));
  const byId = new Map(rows.map((r) => [r.v.id, r]));
  const imgs = await db.select().from(productImages).where(inArray(productImages.productId, [...new Set(rows.map((r) => r.p.id))])).orderBy(asc(productImages.position));
  const firstImg = new Map<string, string>();
  for (const im of imgs) if (!firstImg.has(im.productId)) firstImg.set(im.productId, im.mediaId ? `/media/${im.mediaId}` : im.url ?? "");

  const merged = new Map<string, number>();
  for (const i of items) merged.set(i.variantId, (merged.get(i.variantId) ?? 0) + i.quantity);
  const lines: PricedLine[] = [];
  const invalid: string[] = [];
  let rawTax = 0;
  for (const [variantId, quantity] of merged) {
    const r = byId.get(variantId);
    if (!r || !r.v.active || r.p.status !== "active" || r.price == null || quantity <= 0) { invalid.push(variantId); continue; }
    const taxRate = r.p.taxRate ?? opts.defaultTaxRate;
    const lineTotal = r.price * quantity;
    const name = opts.locale === "en" && r.p.nameEn ? r.p.nameEn : r.p.nameTr;
    lines.push({
      variantId, productId: r.p.id, slug: r.p.slug, sku: r.v.sku, name, variantTitle: r.v.title ?? null, quantity, unitPrice: r.price,
      compareAtPrice: r.compare ?? null, lineTotal, taxRate, imageUrl: firstImg.get(r.p.id) ?? null, promoDiscount: 0,
      available: Math.max(0, (r.total ?? 0) - (r.reserved ?? 0) - (r.safety ?? 0)),
    });
  }
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  let discount = 0; let freeShipping = false; let couponCode: string | null = null; let couponError: string | null = null;
  if (opts.couponCode && subtotal > 0) {
    try { const c = await evaluateCoupon(db, opts.couponCode, subtotal, opts.now); discount = c.discount; freeShipping = c.freeShipping; couponCode = c.code; }
    catch (e) { if (e instanceof CouponError) couponError = e.code; else throw e; }
  }
  // Cart promotions: automatic, but never together with a coupon (a valid coupon wins; we still report what it cost).
  const rules = lines.length ? await loadPromotionRules(db) : [];
  const promo = applyPromotions(lines.map((l) => ({ variantId: l.variantId, productId: l.productId, quantity: l.quantity, unitPrice: l.unitPrice })), rules, { now: opts.now, locale: opts.locale });
  let promotionsSkipped = 0; let applied: AppliedPromotion[] = [];
  if (couponCode) promotionsSkipped = promo.discount;
  else if (promo.discount > 0) {
    applied = promo.applied;
    for (const l of lines) l.promoDiscount = promo.lineDiscounts.get(l.variantId) ?? 0;
  }
  const promotionDiscount = applied.reduce((s, a) => s + a.amount, 0);
  for (const l of lines) {
    const net = l.lineTotal - l.promoDiscount;
    rawTax += opts.pricesIncludeTax ? Math.round((net * l.taxRate) / (100 + l.taxRate)) : Math.round((net * l.taxRate) / 100);
  }
  const afterPromo = subtotal - promotionDiscount;
  const after = afterPromo - discount;
  discount += promotionDiscount;
  const itemTax = afterPromo > 0 ? Math.round(rawTax * (after / afterPromo)) : 0;
  const { freeShippingThreshold, flatShippingFee } = opts.settings;
  const shipping = subtotal === 0 || freeShipping ? 0 : freeShippingThreshold != null && after >= freeShippingThreshold ? 0 : flatShippingFee;
  // Shipping is charged as a final amount (nothing is added on top), but its KDV is part of what the customer pays and of the invoice:
  // count it in the order's KDV at the items' rate, like the invoice does.
  const shipRate = lines[0]?.taxRate ?? 0;
  const shipTax = shipping > 0 ? Math.round((shipping * shipRate) / (100 + shipRate)) : 0;
  const total = after + shipping + (opts.pricesIncludeTax ? 0 : itemTax);
  return { currency: opts.currency, lines, invalid, subtotal, discount, shipping, tax: itemTax + shipTax, total, couponCode, couponError, promotions: applied, promotionDiscount, promotionsSkipped };
}
