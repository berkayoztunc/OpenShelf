import { useState } from "react";
import { SelectField, TextField } from "../../components/ui";
import { useT } from "../../i18n";
import { useCategories } from "../Categories";

const CUSTOM = "custom";
/** Link target picker: a category, all products, any other address, or nothing. The value is the storefront path itself. */
export function LinkField({ label, hint, value, onChange, error }: { label: string; hint?: string; value: string; onChange: (v: string) => void; error?: string }) {
  const { t } = useT();
  const cats = useCategories();
  const list = cats.data ?? [];
  const known = value === "" || value === "/products" || list.some((c) => value === `/category/${c.slug}`);
  const [custom, setCustom] = useState(false);
  const isCustom = custom || (!known && !cats.isPending);
  const name = (id: string): string => { const c = list.find((x) => x.id === id); if (!c) return ""; const p = c.parentId && c.parentId !== id ? list.find((x) => x.id === c.parentId)?.name : ""; return p ? `${p} › ${c.name}` : c.name; };
  return (
    <div className="space-y-2">
      <SelectField label={label} hint={hint} value={isCustom ? CUSTOM : value} onChange={(e) => { const v = e.target.value; setCustom(v === CUSTOM); if (v !== CUSTOM) onChange(v); }}>
        <option value="">{t("storefront.link.none")}</option>
        <option value="/products">{t("storefront.link.products")}</option>
        {!known && !isCustom && <option value={value}>{value}</option>}
        <optgroup label={t("storefront.link.categories")}>{list.map((c) => <option key={c.id} value={`/category/${c.slug}`}>{name(c.id)}</option>)}</optgroup>
        <option value={CUSTOM}>{t("storefront.link.custom")}</option>
      </SelectField>
      {isCustom && <TextField label={t("storefront.link.address")} hint={t("storefront.link.address.hint")} placeholder={t("storefront.link.address.placeholder")} maxLength={300} value={value} error={error} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}
