import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { CartOffer } from "../api/types";
import { useCart } from "../cart/CartContext";
import { useI18n } from "../i18n";
import { PlusIcon, SparkIcon } from "../lib/Icons";
import { useMoney } from "./Money";
import { ProductImage } from "./ProductImage";
import { Select } from "./Select";

type OfferProduct = CartOffer["products"][number];

/**
 * "Kasa önü fırsatları": products the cart has unlocked a discount for (cart promotions), with one-tap add.
 * Refetched whenever the cart contents change; renders nothing when there is no open offer.
 */
export function CartOffers({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  const { cart } = useCart();
  const [offers, setOffers] = useState<CartOffer[]>([]);
  const key = cart ? `${cart.id}|${cart.couponCode ?? ""}|${cart.items.map((i) => `${i.variantId}:${i.quantity}`).join(",")}` : "";
  useEffect(() => {
    if (!cart || !cart.items.length) { setOffers([]); return; }
    let live = true;
    api.cartOffers(cart.id).then((o) => { if (live) setOffers(o); }).catch(() => { if (live) setOffers([]); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!offers.length) return null;
  return (
    <section className={`space-y-3 ${className}`} aria-label={t("offers.title")}>
      {offers.map((o) => (
        <div key={o.promotionId} className="rounded-xl border border-brand-600/25 bg-brand-50 p-3.5">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-brand-ink"><SparkIcon size={15} aria-hidden />{t("offers.title")}</p>
          <p className="mt-0.5 text-[13px]">{o.label}{o.remaining > 1 && <span className="text-muted"> · {t("offers.remaining", { n: o.remaining })}</span>}</p>
          <ul className="mt-3 space-y-2">{o.products.map((p) => <OfferRow key={p.id} p={p} />)}</ul>
        </div>
      ))}
    </section>
  );
}

function OfferRow({ p }: { p: OfferProduct }) {
  const { t } = useI18n();
  const money = useMoney();
  const { currency, addItem, busy } = useCart();
  const [variantId, setVariantId] = useState(p.variants[0]!.id);
  const v = p.variants.find((x) => x.id === variantId) ?? p.variants[0]!;
  return (
    <li className="flex items-center gap-3 rounded-lg bg-raised p-2 ring-1 ring-ink/[.06]">
      <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-line"><ProductImage src={p.image} alt="" title={p.name} className="absolute inset-0 size-full object-cover" /></div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-1 text-sm font-medium">{p.name}</p>
        <p className="text-sm tabular-nums">
          {v.discountedPrice < v.price && <s className="mr-1.5 text-xs text-muted">{money(v.price, currency)}</s>}
          <span className="font-semibold text-success">{money(v.discountedPrice, currency)}</span>
        </p>
        {p.variants.length > 1 && (
          <Select aria-label={t("product.variant")} className="!min-h-8 !py-1 !text-xs" wrapperClassName="mt-1" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
            {p.variants.map((x) => <option key={x.id} value={x.id}>{x.title ?? x.id}</option>)}
          </Select>
        )}
      </div>
      <button type="button" className="btn-primary !min-h-9 shrink-0 !px-3 !text-sm" disabled={busy} onClick={() => void addItem(v.id, 1)} aria-label={t("offers.addLabel", { name: p.name })}>
        <PlusIcon size={15} aria-hidden />{t("offers.add")}
      </button>
    </li>
  );
}

/** Subtotal → discount rows: one per applied promotion, then the coupon. */
export function DiscountRows({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  const money = useMoney();
  const { cart, totals, currency } = useCart();
  const promos = cart?.promotions ?? [];
  const coupon = Math.max(0, totals.discount - (cart?.promotionDiscount ?? 0));
  return (
    <>
      {promos.map((p) => (
        <div key={p.id} className={`flex justify-between gap-3 text-success ${className}`}><dt className="min-w-0">{p.label}</dt><dd className="shrink-0 tabular-nums">−{money(p.amount, currency)}</dd></div>
      ))}
      {coupon > 0 && <div className={`flex justify-between text-success ${className}`}><dt>{cart?.couponCode ? t("order.coupon", { code: cart.couponCode }) : t("cart.discount")}</dt><dd className="tabular-nums">−{money(coupon, currency)}</dd></div>}
    </>
  );
}
