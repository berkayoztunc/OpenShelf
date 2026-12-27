import { Link } from "react-router-dom";
import type { ProductFamily as Family } from "../api/types";
import { useI18n } from "../i18n";
import { useMoney } from "./Money";
import { ProductImage } from "./ProductImage";

/** Other colours/models of this product, directly under its photos: one row to swipe on phones, a wrapping grid from tablet up. */
export function ProductFamily({ family, currentId, currency }: { family: Family; currentId: string; currency: string }) {
  const { t } = useI18n();
  const money = useMoney();
  return (
    <section aria-labelledby="h-family" data-testid="product-family">
      <h2 id="h-family" className="text-sm font-semibold">{family.title || t("product.family")} <span className="font-normal text-muted">({family.items.length})</span></h2>
      <ul className="-mx-4 mt-3 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0 lg:grid-cols-6">
        {family.items.map((m) => {
          const current = m.id === currentId; const label = m.label || m.name;
          return (
            <li key={m.id} className="w-20 shrink-0 snap-start sm:w-auto">
              <Link to={`/product/${m.slug}`} aria-current={current ? "page" : undefined} title={m.name} className="group block">
                <span className={`relative block aspect-square overflow-hidden rounded-xl border-2 bg-line transition duration-200 ${current ? "border-brand-600" : "border-transparent group-hover:border-line-strong"}`}>
                  <ProductImage src={m.image} alt="" title={m.name} className={`absolute inset-0 size-full object-cover ${m.inStock ? "" : "opacity-45 grayscale"}`} />
                </span>
                <span className={`mt-1.5 line-clamp-2 text-xs leading-4 ${current ? "font-semibold" : "text-muted group-hover:text-ink"}`}>{label}</span>
                <span className="block text-xs tabular-nums text-muted">{!m.inStock ? t("product.soldOut") : m.price != null ? money(m.price, currency) : null}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
