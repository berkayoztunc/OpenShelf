/**
 * Cart promotions ("kasa önü fırsatı"): buy a trigger product, get target products cheaper in the same cart.
 * Pure functions (no DB) so the same rules price the cart, the checkout and the cart "offers" box.
 *
 * Rules:
 *  - each trigger unit unlocks `perTrigger` discounted target units
 *  - the CHEAPEST eligible target units are discounted first (protects margin)
 *  - a unit gets at most one promotion; promotions are evaluated in `position` order
 *  - a unit discounted by a promotion does not count as a trigger for a later one
 * All amounts are minor units.
 */
import type { PromotionDiscountType } from "@openshelf/shared";

export interface PromotionRule {
  id: string; labelTr: string; labelEn: string | null;
  triggerProductIds: string[]; targetProductIds: string[];
  discountType: PromotionDiscountType | string; discountValue: number; perTrigger: number;
  startsAt: Date | null; endsAt: Date | null; active: boolean; position: number;
}
export interface PromoLine { variantId: string; productId: string; quantity: number; unitPrice: number }
export interface AppliedPromotion { id: string; label: string; amount: number }
export interface PromotionResult {
  discount: number;
  applied: AppliedPromotion[];
  /** discount per cart line (variantId → minor units) */
  lineDiscounts: Map<string, number>;
  /** live promotions the cart has unlocked but not used up: `remaining` more target units would still be discounted */
  open: { rule: PromotionRule; remaining: number }[];
}

/** Live right now: active and inside its optional date window. */
export const isLive = (p: Pick<PromotionRule, "active" | "startsAt" | "endsAt">, now = new Date()) =>
  p.active && (!p.startsAt || p.startsAt.getTime() <= now.getTime()) && (!p.endsAt || p.endsAt.getTime() > now.getTime());

/** Discount on ONE unit at `unitPrice` (never more than the price, never negative). */
export function unitDiscount(rule: Pick<PromotionRule, "discountType" | "discountValue">, unitPrice: number): number {
  const raw = rule.discountType === "percent" ? Math.floor((unitPrice * Math.min(100, rule.discountValue)) / 100)
    : rule.discountType === "fixed_price" ? unitPrice - rule.discountValue
    : rule.discountValue; // fixed
  return Math.max(0, Math.min(unitPrice, raw));
}

export const promoLabel = (p: Pick<PromotionRule, "labelTr" | "labelEn">, locale?: "tr" | "en") => (locale === "en" && p.labelEn ? p.labelEn : p.labelTr);

export function applyPromotions(lines: PromoLine[], rules: PromotionRule[], opts: { now?: Date; locale?: "tr" | "en" } = {}): PromotionResult {
  const now = opts.now ?? new Date();
  const lineDiscounts = new Map<string, number>();
  const applied: AppliedPromotion[] = [];
  const open: PromotionResult["open"] = [];
  // units of each line already discounted (cannot be discounted again nor count as a trigger)
  const used = new Map<string, number>();
  const free = (l: PromoLine) => l.quantity - (used.get(l.variantId) ?? 0);
  const live = rules.filter((r) => isLive(r, now)).sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  for (const r of live) {
    const trig = new Set(r.triggerProductIds); const targ = new Set(r.targetProductIds);
    const triggerUnits = lines.filter((l) => trig.has(l.productId) && !targ.has(l.productId)).reduce((n, l) => n + free(l), 0);
    let capacity = triggerUnits * Math.max(1, r.perTrigger);
    if (capacity <= 0) continue;
    const candidates = lines.filter((l) => targ.has(l.productId) && !trig.has(l.productId) && free(l) > 0)
      .sort((a, b) => a.unitPrice - b.unitPrice || a.variantId.localeCompare(b.variantId));
    let amount = 0;
    for (const l of candidates) {
      if (capacity <= 0) break;
      const per = unitDiscount(r, l.unitPrice);
      if (per <= 0) continue;
      const n = Math.min(capacity, free(l));
      capacity -= n;
      used.set(l.variantId, (used.get(l.variantId) ?? 0) + n);
      lineDiscounts.set(l.variantId, (lineDiscounts.get(l.variantId) ?? 0) + per * n);
      amount += per * n;
    }
    if (amount > 0) applied.push({ id: r.id, label: promoLabel(r, opts.locale), amount });
    if (capacity > 0) open.push({ rule: r, remaining: capacity });
  }
  return { discount: applied.reduce((s, a) => s + a.amount, 0), applied, lineDiscounts, open };
}
