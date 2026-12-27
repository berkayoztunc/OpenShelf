import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { Address, CheckoutResponse } from "../api/types";
import { useCart } from "../cart/CartContext";
import { CouponField } from "../components/CouponField";
import { CartOffers, DiscountRows } from "../components/CartOffers";
import { TR_GEO } from "@openshelf/shared/src/trGeo";
import { CheckoutSteps } from "../components/CheckoutSteps";
import { Select } from "../components/Select";
import { PaymentMarks } from "../components/PaymentMarks";
import { useMoney } from "../components/Money";
import { ProductImage } from "../components/ProductImage";
import { ChevronIcon, LockIcon } from "../lib/Icons";
import { Turnstile, turnstileEnabled } from "../components/Turnstile";
import { useI18n } from "../i18n";
import { useHead } from "../lib/head";
import { readCheckout, saveCheckout } from "../lib/savedCheckout";
import { pageTitle } from "../lib/seo";
import { legalTitle, useConfig } from "../store/ConfigContext";
import { getAttribution, getConsent, track } from "../tracking";

const isTurkey = (country?: string) => /^(tr|türkiye|turkiye|turkey)$/i.test((country ?? "").trim());
/** Same rule as the API (zod email): a looser check let addresses through that the server then rejected as "Invalid request". */
export const EMAIL_RE = /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9-]*\.)+[A-Z]{2,}$/i;
const TR_CITIES = TR_GEO.map((c) => c[1]);
/** Missing required address fields. In Turkey the province and district must be ones from the list. */
export function addressProblems(a: Address): (keyof Address)[] {
  const bad = (["fullName", "phone", "line1", "city", "country"] as const).filter((k) => !a[k]?.trim()) as (keyof Address)[];
  // the API's minimum lengths, checked here so the shopper sees which field to fix
  if (!bad.includes("phone") && a.phone.trim().length < 5) bad.push("phone");
  if (!bad.includes("line1") && a.line1.trim().length < 3) bad.push("line1");
  if (!bad.includes("country") && !isTurkey(a.country) && !/^[a-z]{2}$/i.test(a.country.trim())) bad.push("country");
  if (isTurkey(a.country)) {
    const city = TR_GEO.find((c) => c[1] === a.city);
    if (!city && !bad.includes("city")) bad.push("city");
    if (!city?.[2].includes(a.district ?? "")) bad.push("district");
  }
  return bad;
}

function AddressFields({ prefix, value, onChange, errors }: { prefix: string; value: Address; onChange: (a: Address) => void; errors: Set<string> }) {
  const { t } = useI18n();
  const f = (k: keyof Address, label: string, o: { required?: boolean; auto?: string; type?: string; span?: boolean } = {}) => {
    const id = `${prefix}-${k}`; const bad = errors.has(`${prefix}.${k}`);
    return (
      <div className={o.span ? "sm:col-span-2" : ""}>
        <label className="label" htmlFor={id}>{label}{o.required && <span aria-hidden> *</span>}</label>
        <input id={id} name={id} className="field" type={o.type ?? "text"} autoComplete={o.auto} required={o.required} aria-invalid={bad} aria-describedby={bad ? `${id}-e` : undefined}
          value={value[k] ?? ""} onChange={(e) => onChange({ ...value, [k]: e.target.value })} />
        {bad && <p id={`${id}-e`} className="mt-1 text-xs text-danger">{t("checkout.required")}</p>}
      </div>
    );
  };
  const p = prefix === "ship" ? "shipping" : "billing";
  // Turkey: province and district are picked from the list the carrier accepts (free text caused undeliverable districts).
  const turkey = isTurkey(value.country);
  const districts = turkey ? TR_GEO.find((c) => c[1] === value.city)?.[2] ?? [] : [];
  const pick = (k: "city" | "district", label: string, options: readonly string[], auto: string, disabled = false) => {
    const id = `${prefix}-${k}`; const bad = errors.has(`${prefix}.${k}`);
    return (
      <div>
        <label className="label" htmlFor={id}>{label}<span aria-hidden> *</span></label>
        <Select id={id} name={id} wrapperClassName="block w-full" className="w-full" autoComplete={auto} required disabled={disabled} aria-invalid={bad} aria-describedby={bad ? `${id}-e` : undefined}
          value={options.includes(value[k] ?? "") ? value[k] : ""} onChange={(e) => onChange(k === "city" ? { ...value, city: e.target.value, district: "" } : { ...value, district: e.target.value })}>
          <option value="">{t("checkout.choose")}</option>
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
        </Select>
        {bad && <p id={`${id}-e`} className="mt-1 text-xs text-danger">{t("checkout.required")}</p>}
      </div>
    );
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {f("fullName", t("checkout.fullName"), { required: true, auto: `${p} name`, span: true })}
      {/* No country field: the store ships within Turkey only, country is always TR (savedCheckout.ts). A visible field only let
          browser autofill write "Türkiye" into it, which the API rejected. */}
      {f("phone", t("checkout.phone"), { required: true, auto: "tel", type: "tel", span: true })}
      {turkey ? pick("city", t("checkout.city"), TR_CITIES, `${p} address-level1`) : f("city", t("checkout.city"), { required: true, auto: `${p} address-level1` })}
      {turkey ? pick("district", t("checkout.district"), districts, `${p} address-level2`, !districts.length) : f("district", t("checkout.district"), { auto: `${p} address-level2` })}
      {f("line1", t("checkout.line1"), { required: true, auto: `${p} address-line1`, span: true })}
      {f("line2", t("checkout.line2"), { auto: `${p} address-line2`, span: true })}
      {f("postalCode", t("checkout.postalCode"), { auto: `${p} postal-code` })}
    </div>
  );
}

const Section = ({ title, n, children }: { title: string; n: number; children: ReactNode }) => (
  <section className="card p-5 sm:p-7">
    <h2 className="mb-5 flex items-center gap-3 font-display text-xl font-semibold"><span aria-hidden className="grid size-7 place-items-center rounded-full bg-brand-50 font-sans text-xs font-bold text-brand-ink">{n}</span>{title}</h2>
    {children}
  </section>
);

export default function Checkout() {
  const { t } = useI18n();
  const { config } = useConfig();
  const money = useMoney();
  const { cart, totals, currency } = useCart();
  const [saved] = useState(readCheckout); // details from the last order attempt in this browser
  const [email, setEmail] = useState(saved.email);
  const [ship, setShip] = useState<Address>(saved.ship);
  const [bill, setBill] = useState<Address>(saved.bill);
  const [same, setSame] = useState(saved.same);
  const [terms, setTerms] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [errors, setErrors] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payment, setPayment] = useState<CheckoutResponse["payment"] | null>(null);
  useHead({ title: pageTitle(config, t("checkout.title")), noindex: true });

  const items = cart?.items ?? [];
  const trackItems = items.map((i) => ({ id: i.variantId, name: i.title, price: i.unitPrice / 100, quantity: i.quantity, ...(i.category && { category: i.category }), ...(i.variantTitle && { variant: i.variantTitle }) }));

  // begin_checkout once per cart view (client only; `purchase` is NEVER fired here).
  const cartId = cart?.id;
  useEffect(() => {
    if (!cartId || !items.length) return;
    track("begin_checkout", { currency, value: totals.total / 100, items: trackItems }, { dedupeKey: cartId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartId, items.length]);

  if (!config.checkout.guestCheckout) return <div className="container-x py-20 text-center text-muted">{t("checkout.guestOff")}</div>;
  if (!items.length) return <div className="container-x py-20 text-center"><p className="text-muted">{t("checkout.emptyCart")}</p><Link to="/products" className="btn-primary mt-6">{t("cart.continue")}</Link></div>;

  if (payment) {
    return (
      <div className="container-x max-w-3xl py-10">
        <CheckoutSteps current={3} />
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4"><h1 className="font-display text-3xl font-semibold">{t("checkout.payment")}</h1><PaymentMarks variant="pay" className="h-6" /></div>
        <p className="mt-2 text-sm text-muted">{t("checkout.secure")}</p>
        {/* Hosted iyzico form: sandboxed, no same-origin access to our storage/cookies. */}
        {payment.htmlContent && <iframe title={t("checkout.payment")} srcDoc={payment.htmlContent} sandbox="allow-scripts allow-forms allow-popups allow-top-navigation-by-user-activation" className="mt-6 h-[720px] w-full rounded-xl border border-line bg-white" />}
      </div>
    );
  }

  const validate = () => {
    const e = new Set<string>();
    for (const k of addressProblems(ship)) e.add(`ship.${k}`);
    if (!same) for (const k of addressProblems(bill)) e.add(`bill.${k}`);
    if (!EMAIL_RE.test(email.trim())) e.add("email");
    if (!terms) e.add("terms");
    if (turnstileEnabled() && !token) e.add("captcha");
    setErrors(e);
    return e.size === 0;
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault(); setError(null);
    if (!validate() || !cart) { document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus(); return; }
    setSubmitting(true);
    saveCheckout({ email: email.trim(), ship, bill, same });
    track("add_payment_info", { currency, value: totals.total / 100, items: trackItems }, { dedupeKey: cart.id });
    const c = getConsent();
    try {
      const res = await api.checkout({
        cartId: cart.id, email: email.trim(), shippingAddress: ship, ...(same ? {} : { billingAddress: bill }),
        // Consent snapshot is stored on the order; server events honour it.
        consent: { analytics: c.analytics, marketing: c.marketing },
        attribution: getAttribution(),
        ...(token && { turnstileToken: token }), acceptedTerms: true,
      });
      try { sessionStorage.setItem("os_last_order", JSON.stringify({ n: res.orderNumber, t: res.trackingToken })); } catch { /* ignore */ }
      if (res.payment.redirectUrl) { window.location.assign(res.payment.redirectUrl); return; }
      if (res.payment.htmlContent) { setPayment(res.payment); setSubmitting(false); window.scrollTo({ top: 0 }); return; }
      window.location.assign(`/order/${encodeURIComponent(res.orderNumber)}?t=${encodeURIComponent(res.trackingToken)}`);
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === "validation_error") {
        // never show the raw "Invalid request": mark the fields the API rejected
        const wire: Record<string, keyof Address> = { name: "fullName", surname: "fullName", phone: "phone", line1: "line1", line2: "line2", city: "city", district: "district", zip: "postalCode", country: "country" };
        const marked = new Set<string>();
        for (const d of Array.isArray(e.details) ? (e.details as { path?: string }[]) : []) {
          const [head, field] = (d.path ?? "").split(".");
          if (head === "email") marked.add("email");
          else if ((head === "shippingAddress" || head === "billingAddress") && field && wire[field]) marked.add(`${head === "shippingAddress" ? "ship" : "bill"}.${wire[field]}`);
        }
        if (marked.size) { setErrors(marked); setTimeout(() => document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus(), 0); }
        setError(t(marked.size ? "checkout.invalidFields" : "checkout.error"));
        return;
      }
      setError(e instanceof ApiError && e.status !== 500 ? e.message : t("checkout.error"));
    }
  };

  const termsLabel = legalTitle(config, "distanceSales") && legalTitle(config, "kvkk") ? (() => {
    const parts = t("checkout.terms", { distance: "\u0000", kvkk: "\u0001" }).split(/(\u0000|\u0001)/);
    return parts.map((p, i) => p === "\u0000" ? <Link key={i} className="underline" target="_blank" to="/legal/distanceSales">{legalTitle(config, "distanceSales")}</Link>
      : p === "\u0001" ? <Link key={i} className="underline" target="_blank" to="/legal/kvkk">{legalTitle(config, "kvkk")}</Link> : <span key={i}>{p}</span>);
  })() : t("checkout.termsPlain");

  return (
    <div className="container-x py-8 sm:py-12">
      <Link to="/cart" className="inline-flex items-center gap-1 text-sm text-muted transition hover:text-ink"><ChevronIcon dir="left" size={16} />{t("checkout.back")}</Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{t("checkout.title")}</h1>
        <CheckoutSteps current={2} />
      </div>
      <form onSubmit={(e) => void submit(e)} noValidate className="mt-8 grid items-start gap-8 lg:grid-cols-[1fr_420px] lg:gap-10">
        <div className="space-y-6">
          <Section n={1} title={t("checkout.contact")}>
            <label className="label" htmlFor="email">{t("checkout.email")} *</label>
            <input id="email" name="email" type="email" className="field" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={errors.has("email")} />
            {errors.has("email") && <p className="mt-1 text-xs text-danger">{t("checkout.required")}</p>}
          </Section>
          <Section n={2} title={t("checkout.shipping")}><AddressFields prefix="ship" value={ship} onChange={setShip} errors={errors} /></Section>
          <Section n={3} title={t("checkout.billing")}>
            <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="size-5 accent-[var(--color-brand-600)]" checked={same} onChange={(e) => setSame(e.target.checked)} />{t("checkout.sameBilling")}</label>
            {!same && <div className="mt-4"><AddressFields prefix="bill" value={bill} onChange={setBill} errors={errors} /></div>}
          </Section>
        </div>
        <aside className="card h-fit space-y-5 p-6 lg:sticky lg:top-28" aria-label={t("checkout.summary")}>
          <h2 className="font-display text-xl font-semibold">{t("checkout.summary")}</h2>
          <ul className="space-y-3 text-sm">
            {items.map((i) => (
              <li key={i.variantId} className="flex gap-3">
                <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-line ring-1 ring-ink/[.07]"><ProductImage src={i.imageUrl} alt="" title={i.title} className="absolute inset-0 size-full object-cover" /><span aria-hidden className="absolute right-0.5 top-0.5 grid min-w-5 place-items-center rounded-full bg-ink px-1 text-[10px] font-bold text-canvas">{i.quantity}</span></div>
                <div className="min-w-0 flex-1"><p className="line-clamp-2">{i.title}</p><p className="text-xs text-muted">{i.variantTitle} × {i.quantity}</p></div>
                <p className="text-right font-medium tabular-nums">{i.promoDiscount ? <><s className="block text-xs font-normal text-muted">{money(i.unitPrice * i.quantity, currency)}</s><span className="text-success">{money(i.unitPrice * i.quantity - i.promoDiscount, currency)}</span></> : money(i.unitPrice * i.quantity, currency)}</p>
              </li>
            ))}
          </ul>
          <CartOffers />
          <CouponField className="border-t border-line pt-5" />
          <dl className="space-y-2.5 border-t border-line pt-5 text-sm">
            <div className="flex justify-between"><dt>{t("cart.subtotal")}</dt><dd>{money(totals.subtotal, currency)}</dd></div>
            <DiscountRows />
            <div className="flex justify-between"><dt>{t("cart.shipping")}</dt><dd>{totals.shipping === 0 ? t("cart.free") : money(totals.shipping, currency)}</dd></div>
            <div className="flex items-baseline justify-between border-t border-line pt-4 text-base font-semibold"><dt>{t("cart.total")}</dt><dd className="text-2xl tabular-nums">{money(totals.total, currency)}</dd></div>
          </dl>
          <div>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--color-brand-600)]" checked={terms} onChange={(e) => setTerms(e.target.checked)} aria-invalid={errors.has("terms")} aria-describedby={errors.has("terms") ? "terms-e" : undefined} />
              <span>{termsLabel}</span>
            </label>
            {errors.has("terms") && <p id="terms-e" role="alert" className="mt-1 text-xs text-danger">{t("checkout.termsRequired")}</p>}
          </div>
          <Turnstile onToken={setToken} />
          {errors.has("captcha") && <p role="alert" className="text-xs text-danger">{t("checkout.captcha")}</p>}
          {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
          <button className="btn-primary w-full !min-h-12 !text-base" disabled={submitting}><LockIcon size={16} />{submitting ? t("checkout.paying") : t("checkout.pay")}</button>
          <p className="flex items-start gap-2 text-xs text-muted"><LockIcon size={14} className="mt-px shrink-0" />{t("checkout.secure")}</p>
          <div className="flex justify-center border-t border-line pt-5"><PaymentMarks variant="pay" className="h-6" /></div>
        </aside>
      </form>
    </div>
  );
}
