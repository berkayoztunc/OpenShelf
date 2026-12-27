import type { ReactNode } from "react";
import type { TrustIcon } from "@openshelf/shared";
import { useI18n } from "../i18n";
import { GiftIcon, HeartIcon, LockIcon, PackageIcon, ReturnIcon, ShieldIcon, SparkIcon, SupportIcon, TruckIcon } from "../lib/Icons";
import { useConfig } from "../store/ConfigContext";
import { useMoney } from "./Money";

const ICONS: Record<TrustIcon, ReactNode> = {
  truck: <TruckIcon />, shield: <ShieldIcon />, return: <ReturnIcon />, support: <SupportIcon />, lock: <LockIcon />, gift: <GiftIcon />, heart: <HeartIcon />, spark: <SparkIcon />, package: <PackageIcon />,
};
const COLS = ["", "", "sm:grid-cols-2", "sm:grid-cols-3", "sm:grid-cols-2 lg:grid-cols-4"];

/** Reassurance strip above the footer: the merchant's own cards, or shipping threshold / secure payment / returns by default. */
export function TrustBar() {
  const { t, locale } = useI18n();
  const { config } = useConfig();
  const money = useMoney();
  if (config.footer?.showTrust === false) return null;
  const th = config.checkout.freeShippingThreshold;
  const own = config.footer?.trustItems ?? [];
  const pick = (tr: string, en: string) => (locale === "en" && en ? en : tr);
  const items: { icon: TrustIcon; title: string; sub: string }[] = own.length ? own.map((i) => ({ icon: i.icon, title: pick(i.title, i.titleEn), sub: pick(i.text, i.textEn) })) : [
    { icon: "truck", title: t("trust.shipping"), sub: th != null ? t("trust.shippingSub", { amount: money(th) }) : t("trust.shippingSubAny") },
    { icon: "shield", title: t("trust.secure"), sub: t("trust.secureSub") },
    { icon: "return", title: t("trust.returns"), sub: t("trust.returnsSub") },
  ];
  return (
    <section aria-label={t("trust.label")} className="border-b border-line">
      <ul className={`container-x grid grid-cols-1 gap-x-4 gap-y-4 py-6 sm:py-8 ${COLS[items.length] ?? ""}`}>
        {items.map((i, n) => (
          <li key={n} className="flex items-center gap-3.5 sm:justify-center">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-ink">{ICONS[i.icon]}</span>
            <span><span className="block text-sm font-semibold">{i.title}</span>{i.sub && <span className="block text-xs text-muted">{i.sub}</span>}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
