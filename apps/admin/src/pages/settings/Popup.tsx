import type { SettingsOf } from "@openshelf/shared";
import { Card, TextArea, TextField, Toggle } from "../../components/ui";
import { useGroupForm } from "../../lib/settings";
import { useT } from "../../i18n";
import { SettingsForm } from "./SaveBar";

type P = SettingsOf<"popup">;

function Preview({ p }: { p: P }) {
  const { t } = useT();
  const v = { age: p.minAge };
  const fill = (s: string) => s.replace(/\{age\}/g, String(p.minAge));
  return (
    <div className="grid place-items-center rounded-lg border border-line bg-stone-900/70 p-6" aria-hidden>
      <div className="w-full max-w-sm rounded-xl bg-surface p-5 text-center shadow-lg">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-brand-600 text-base font-bold text-white">{p.minAge}+</span>
        <p className="mt-3 text-base font-semibold">{fill(p.title || t("settings.popup.default.title", v))}</p>
        <p className="mt-1.5 whitespace-pre-line text-xs text-muted">{fill(p.message || t("settings.popup.default.message", v))}</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <span className="rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white">{t("settings.popup.preview.yes", v)}</span>
          <span className="rounded-lg border border-line px-3 py-2 text-xs font-semibold">{t("settings.popup.preview.no", v)}</span>
        </div>
      </div>
    </div>
  );
}

/** Ayarlar > Giriş pop-up'ı: the age-verification (+18) gate shown before the storefront opens. */
export default function Popup() {
  const { t } = useT();
  const { query, draft, patch, errors, save, dirty } = useGroupForm("popup");
  return (
    <SettingsForm query={query} ready={!!draft} onSave={() => save.mutate()} saving={save.isPending} dirty={dirty}>
      {draft && <>
        <Card title={t("settings.popup.age.title")} description={t("settings.popup.age.description")}>
          <div className="space-y-4">
            <Toggle label={t("settings.popup.age.enabled.label")} hint={t(draft.ageGate ? "settings.popup.age.enabled.on" : "settings.popup.age.enabled.off")}
              checked={draft.ageGate} onChange={(ageGate) => patch({ ageGate })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label={t("settings.popup.minAge.label")} hint={t("settings.popup.minAge.hint")} type="number" min={13} max={25} error={errors.minAge}
                value={draft.minAge} onChange={(e) => patch({ minAge: Number(e.target.value) })} />
              <TextField label={t("settings.popup.remember.label")} hint={t("settings.popup.remember.hint")} type="number" min={0} max={365} error={errors.rememberDays}
                value={draft.rememberDays} onChange={(e) => patch({ rememberDays: Number(e.target.value) })} />
            </div>
            <TextField label={t("settings.popup.exitUrl.label")} hint={t("settings.popup.exitUrl.hint")} maxLength={300} placeholder="https://www.google.com" error={errors.exitUrl}
              value={draft.exitUrl} onChange={(e) => patch({ exitUrl: e.target.value })} />
          </div>
        </Card>
        <Card title={t("settings.popup.texts.title")} description={t("settings.popup.texts.description")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label={t("settings.popup.title.label")} maxLength={80} placeholder={t("settings.popup.default.title", { age: draft.minAge })} error={errors.title}
              value={draft.title} onChange={(e) => patch({ title: e.target.value })} />
            <TextField label={t("settings.popup.titleEn.label")} maxLength={80} error={errors.titleEn}
              value={draft.titleEn} onChange={(e) => patch({ titleEn: e.target.value })} />
            <TextArea label={t("settings.popup.message.label")} maxLength={400} rows={3} placeholder={t("settings.popup.default.message", { age: draft.minAge })} error={errors.message}
              value={draft.message} onChange={(e) => patch({ message: e.target.value })} />
            <TextArea label={t("settings.popup.messageEn.label")} maxLength={400} rows={3} error={errors.messageEn}
              value={draft.messageEn} onChange={(e) => patch({ messageEn: e.target.value })} />
          </div>
          <p className="mb-2 mt-5 text-xs font-medium text-muted">{t("settings.popup.preview")}</p>
          <Preview p={draft} />
        </Card>
      </>}
    </SettingsForm>
  );
}
