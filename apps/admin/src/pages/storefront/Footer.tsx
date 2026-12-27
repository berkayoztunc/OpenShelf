import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { TRUST_ICONS, type SettingsOf, type TrustIcon } from "@openshelf/shared";
import { Button, Card, SelectField, TextField, Toggle } from "../../components/ui";
import { useGroupForm } from "../../lib/settings";
import { useT } from "../../i18n";
import { SettingsForm } from "../settings/SaveBar";

type Item = SettingsOf<"footer">["trustItems"][number];
const MAX = 4;

/** Vitrin > Alt bölüm: the info cards above the footer and the social media logos. */
export default function Footer() {
  const { t } = useT();
  const { query, draft, patch, errors, save, dirty } = useGroupForm("footer");
  const items = draft?.trustItems ?? [];
  const set = (i: number, p: Partial<Item>) => patch({ trustItems: items.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const move = (i: number, d: -1 | 1) => { const a = [...items]; [a[i], a[i + d]] = [a[i + d]!, a[i]!]; patch({ trustItems: a }); };
  return (
    <SettingsForm query={query} ready={!!draft} onSave={() => save.mutate()} saving={save.isPending} dirty={dirty}>
      {draft && <>
        <Card title={t("storefront.footer.cards.title")} description={t("storefront.footer.cards.description")}>
          <Toggle label={t("storefront.footer.showTrust.label")} checked={draft.showTrust} onChange={(showTrust) => patch({ showTrust })} />
          {draft.showTrust && <div className="mt-5 space-y-4">
            {items.length === 0 && <p className="rounded-lg border border-dashed border-line px-4 py-5 text-sm text-muted">{t("storefront.footer.auto")}</p>}
            {items.map((it, i) => {
              const n = i + 1;
              return (
                <fieldset key={i} className="rounded-xl border border-line p-4">
                  <legend className="px-2 text-sm font-medium">{t("storefront.footer.card", { n })}</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <SelectField label={t("storefront.footer.icon.label")} value={it.icon} onChange={(e) => set(i, { icon: e.target.value as TrustIcon })}>{TRUST_ICONS.map((k) => <option key={k} value={k}>{t(`storefront.footer.icon.${k}`)}</option>)}</SelectField>
                    <div className="flex items-end justify-end">
                      <Button size="sm" variant="ghost" aria-label={t("storefront.footer.up", { n })} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={15} /></Button>
                      <Button size="sm" variant="ghost" aria-label={t("storefront.footer.down", { n })} disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15} /></Button>
                      <Button size="sm" variant="ghost" aria-label={t("storefront.footer.remove", { n })} onClick={() => patch({ trustItems: items.filter((_, j) => j !== i) })}><Trash2 size={15} /></Button>
                    </div>
                    <TextField label={t("storefront.footer.title.label")} maxLength={60} value={it.title} error={errors[`trustItems.${i}.title`] ? t("storefront.footer.title.required") : undefined} onChange={(e) => set(i, { title: e.target.value })} />
                    <TextField label={t("storefront.footer.titleEn.label")} maxLength={60} value={it.titleEn} onChange={(e) => set(i, { titleEn: e.target.value })} />
                    <TextField label={t("storefront.footer.text.label")} maxLength={120} value={it.text} onChange={(e) => set(i, { text: e.target.value })} />
                    <TextField label={t("storefront.footer.textEn.label")} maxLength={120} value={it.textEn} onChange={(e) => set(i, { textEn: e.target.value })} />
                  </div>
                </fieldset>
              );
            })}
            {items.length < MAX && <Button size="sm" variant="secondary" onClick={() => patch({ trustItems: [...items, { icon: TRUST_ICONS[items.length]!, title: "", titleEn: "", text: "", textEn: "" }] })}><Plus size={14} />{t("storefront.footer.add")}</Button>}
          </div>}
        </Card>
        <Card title={t("storefront.footer.social.title")}>
          <Toggle label={t("storefront.footer.showSocial.label")} hint={t("storefront.footer.showSocial.hint")} checked={draft.showSocial} onChange={(showSocial) => patch({ showSocial })} />
          <Link to="/settings/branding" className="mt-3 inline-block text-sm font-medium text-brand-600 hover:underline">{t("storefront.footer.social.link")}</Link>
        </Card>
      </>}
    </SettingsForm>
  );
}
