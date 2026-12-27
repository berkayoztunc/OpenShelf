import { Link } from "react-router-dom";
import { useI18n } from "../i18n";
import { ArrowIcon, SparkIcon, TruckIcon } from "../lib/Icons";
import { useConfig } from "../store/ConfigContext";
import { useMoney } from "./Money";
import { HeroSlider } from "./HeroSlider";
import { Placeholder, ProductImage } from "./ProductImage";

function Cta({ url, label, className }: { url: string; label: string; className: string }) {
  const inner = <>{label}<ArrowIcon size={18} /></>;
  return /^https?:\/\//.test(url) ? <a href={url} className={className}>{inner}</a> : <Link to={url || "/products"} className={className}>{inner}</Link>;
}

/** Top of the home page: the merchant's slider, or a designed fallback (mesh gradient + display type + product collage) so a fresh store never looks empty. */
export function Banner({ collage = [] }: { collage?: { url?: string | null; title: string }[] }) {
  const { config } = useConfig();
  const { t } = useI18n();
  const money = useMoney();
  const slides = config.hero?.slides ?? [];
  if (slides.length) return (
    <>
      <h1 className="sr-only">{config.general.storeName}</h1>
      <HeroSlider slides={slides} autoplay={config.hero!.autoplay} seconds={config.hero!.intervalSeconds} />
    </>
  );
  const { bannerTitle, bannerSubtitle, bannerCtaLabel, bannerCtaUrl } = config.branding;
  const tiles = [0, 1, 2].map((k) => collage[k]);
  const th = config.checkout.freeShippingThreshold;
  return (
    <section className="hero-mesh relative overflow-hidden">
      <div aria-hidden className="dot-grid absolute inset-0 opacity-40 [mask-image:radial-gradient(70%_80%_at_20%_30%,#000,transparent)]" />
      <div className="container-x relative grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.05fr_.95fr] lg:gap-14 lg:py-24">
        <div>
          <p className="rise inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3.5 py-1.5 text-xs font-semibold text-brand-ink shadow-sm backdrop-blur">
            <SparkIcon size={14} />{config.general.tagline || t("hero.new")}
          </p>
          <h1 className="rise rise-2 mt-5 font-display text-[2.6rem] font-semibold leading-[1.03] tracking-tight sm:text-6xl lg:text-7xl">{bannerTitle || config.general.storeName}</h1>
          <p className="rise rise-3 mt-5 max-w-lg text-base leading-relaxed text-muted sm:text-lg">{bannerSubtitle || t("hero.bestFor")}</p>
          <div className="rise rise-4 mt-8 flex flex-wrap gap-3">
            <Cta url={bannerCtaUrl || "/products"} label={bannerCtaLabel || t("hero.shop")} className="btn-primary !min-h-12 !px-6 !text-base" />
            <a href="#categories" className="btn-ghost !min-h-12 !px-6 !text-base">{t("hero.browse")}</a>
          </div>
        </div>
        <div aria-hidden className="rise rise-3 relative mx-auto grid h-[320px] w-full max-w-md grid-cols-2 grid-rows-2 gap-3 sm:h-[420px] lg:h-[500px] lg:max-w-none">
          <div className="relative row-span-2 overflow-hidden rounded-[28px] shadow-lift ring-1 ring-ink/[.07]">
            {tiles[0]?.url ? <ProductImage src={tiles[0].url} title={tiles[0].title} eager className="absolute inset-0 size-full object-cover" /> : <Placeholder title={config.general.storeName} />}
          </div>
          <div className="relative -translate-y-3 overflow-hidden rounded-[28px] shadow-lift ring-1 ring-ink/[.07] lg:-translate-y-6">
            {tiles[1]?.url ? <ProductImage src={tiles[1].url} title={tiles[1].title} eager className="absolute inset-0 size-full object-cover" /> : <Placeholder title={config.general.storeName + "1"} />}
          </div>
          <div className="relative translate-y-3 overflow-hidden rounded-[28px] shadow-lift ring-1 ring-ink/[.07] lg:translate-y-6">
            {tiles[2]?.url ? <ProductImage src={tiles[2].url} title={tiles[2].title} eager className="absolute inset-0 size-full object-cover" /> : <Placeholder title={config.general.storeName + "2"} />}
          </div>
          {th != null && (
            <span className="absolute -left-2 bottom-8 hidden items-center gap-2 rounded-full bg-surface px-4 py-2.5 text-sm font-semibold shadow-lift ring-1 ring-ink/[.07] sm:inline-flex lg:-left-8">
              <TruckIcon size={18} className="text-brand-ink" />{t("trust.shipping")} · {money(th)}+
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
