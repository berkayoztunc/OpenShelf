import { useState } from "react";
import { ArrowDown, ArrowUp, Monitor, Smartphone, Trash2 } from "lucide-react";
import { HERO_MAX_SLIDES, HeroSlide as Schema, type SettingsOf } from "@openshelf/shared";
import { DropZone, MediaSlot } from "../../components/MediaPicker";
import { Badge, Button, Card, TextField, Toggle, cx, useToast } from "../../components/ui";
import { errMsg } from "../../lib/api";
import { mediaUrl, uploadMedia } from "../../lib/media";
import { useGroupForm } from "../../lib/settings";
import { useT } from "../../i18n";
import { SettingsForm } from "../settings/SaveBar";
import { LinkField } from "./LinkField";

type Slide = SettingsOf<"hero">["slides"][number];

/** Same framing rules as the storefront's HeroSlider: 16:7 with the text on the left, 4:5 with the text at the bottom. */
function Preview({ slide: s, phone }: { slide: Slide; phone?: boolean }) {
  const { t } = useT();
  const wide = mediaUrl(s.mediaId); const text = s.title || s.subtitle || s.ctaLabel;
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted">{phone ? <Smartphone size={13} aria-hidden /> : <Monitor size={13} aria-hidden />}{t(phone ? "storefront.hero.preview.phone" : "storefront.hero.preview.desktop")}</figcaption>
      <div data-testid={phone ? "hero-preview-phone" : "hero-preview-desktop"} className={cx("relative overflow-hidden rounded-xl bg-stone-900", phone ? "aspect-[4/5]" : "aspect-[16/7]")}>
        {!phone ? <img src={wide} alt="" className="absolute inset-0 size-full object-cover" />
          : s.mobileMediaId ? <img src={mediaUrl(s.mobileMediaId)} alt="" className="absolute inset-0 size-full object-cover" />
          : <>
            <img src={wide} alt="" className="absolute inset-0 size-full scale-125 object-cover blur-xl" />
            <img src={wide} alt="" style={{ objectPosition: `${s.focus}% 50%` }} className="absolute inset-x-0 top-0 aspect-[4/3] w-full object-cover [mask-image:linear-gradient(#000_80%,transparent)]" />
          </>}
        {text && (
          <div className={cx("absolute inset-0 flex text-white", phone ? "items-end bg-gradient-to-t from-black/80 via-black/30 via-45% to-transparent to-70%" : "items-center bg-gradient-to-r from-black/65 via-black/25 to-transparent")}>
            <div className={cx("p-4", !phone && "max-w-[52%]")}>
              {s.title && <p className="font-display text-lg font-semibold leading-tight">{s.title}</p>}
              {s.subtitle && <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-white/85">{s.subtitle}</p>}
              {s.ctaLabel && <span className="mt-2 inline-block rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-900">{s.ctaLabel}</span>}
            </div>
          </div>
        )}
      </div>
    </figure>
  );
}

/** Vitrin > Slider: the slides at the top of the home page, with a wide and a phone image each. */
export default function Hero() {
  const { t } = useT();
  const toast = useToast();
  const { query, draft, patch, errors, save, dirty } = useGroupForm("hero");
  const [busy, setBusy] = useState(false);
  const slides = draft?.slides ?? [];
  const setSlide = (i: number, p: Partial<Slide>) => patch({ slides: slides.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const move = (i: number, d: -1 | 1) => { const a = [...slides]; [a[i], a[i + d]] = [a[i + d]!, a[i]!]; patch({ slides: a }); };
  const add = async (f: File) => {
    setBusy(true);
    try { const r = await uploadMedia(f, "banner"); patch({ slides: [...slides, Schema.parse({ mediaId: r.id, link: "/products" })] }); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <SettingsForm query={query} ready={!!draft} onSave={() => save.mutate()} saving={save.isPending} dirty={dirty}>
      {draft && <>
        {slides.map((s, i) => {
          const n = i + 1; const err = (k: string) => errors[`slides.${i}.${k}`];
          return (
            <Card key={i} testId={`hero-slide-${n}`} title={<span className="inline-flex items-center gap-2">{t("storefront.hero.slide", { n })}{!s.active && <Badge>{t("storefront.hero.hidden")}</Badge>}</span>}
              actions={<span className="flex">
                <Button size="sm" variant="ghost" aria-label={t("storefront.hero.up", { n })} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={15} /></Button>
                <Button size="sm" variant="ghost" aria-label={t("storefront.hero.down", { n })} disabled={i === slides.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15} /></Button>
                <Button size="sm" variant="ghost" aria-label={t("storefront.hero.remove", { n })} onClick={() => patch({ slides: slides.filter((_, j) => j !== i) })}><Trash2 size={15} /></Button>
              </span>}>
              <div className="grid grid-cols-[1fr_minmax(6.5rem,27%)] items-start gap-4"><Preview slide={s} /><Preview slide={s} phone /></div>
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                <MediaSlot label={t("storefront.hero.image.label")} kind="banner" value={s.mediaId} onChange={(id) => { if (id) setSlide(i, { mediaId: id }); }} required hint={t("storefront.hero.image.hint")} />
                <MediaSlot label={t("storefront.hero.mobile.label")} kind="banner_mobile" value={s.mobileMediaId} onChange={(id) => setSlide(i, { mobileMediaId: id })} hint={t("storefront.hero.mobile.hint")} />
              </div>
              {!s.mobileMediaId && (
                <label className="mt-4 block text-[13px] font-medium">{t("storefront.hero.focus.label")}
                  <input type="range" min={0} max={100} step={5} value={s.focus} onChange={(e) => setSlide(i, { focus: Number(e.target.value) })} className="mt-1.5 block w-full accent-brand-600" />
                  <span className="mt-1 block text-xs font-normal text-muted">{t("storefront.hero.focus.hint")}</span>
                </label>
              )}
              <div className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
                <div className="sm:col-span-2"><LinkField label={t("storefront.hero.link.label")} hint={t("storefront.hero.link.hint")} value={s.link} error={err("link")} onChange={(link) => setSlide(i, { link })} /></div>
                <TextField label={t("storefront.hero.title.label")} hint={t("storefront.hero.title.hint")} maxLength={120} value={s.title} error={err("title")} onChange={(e) => setSlide(i, { title: e.target.value })} />
                <TextField label={t("storefront.hero.titleEn.label")} hint={t("storefront.hero.en.hint")} maxLength={120} value={s.titleEn} onChange={(e) => setSlide(i, { titleEn: e.target.value })} />
                <TextField label={t("storefront.hero.subtitle.label")} maxLength={240} value={s.subtitle} onChange={(e) => setSlide(i, { subtitle: e.target.value })} />
                <TextField label={t("storefront.hero.subtitleEn.label")} maxLength={240} value={s.subtitleEn} onChange={(e) => setSlide(i, { subtitleEn: e.target.value })} />
                <TextField label={t("storefront.hero.cta.label")} maxLength={40} value={s.ctaLabel} onChange={(e) => setSlide(i, { ctaLabel: e.target.value })} />
                <TextField label={t("storefront.hero.ctaEn.label")} maxLength={40} value={s.ctaLabelEn} onChange={(e) => setSlide(i, { ctaLabelEn: e.target.value })} />
              </div>
              <div className="mt-4"><Toggle label={t("storefront.hero.active.label")} checked={s.active} onChange={(active) => setSlide(i, { active })} /></div>
            </Card>
          );
        })}
        <Card title={t("storefront.hero.add.title")} description={slides.length === 0 ? t("storefront.hero.empty") : undefined} actions={<span className="text-sm text-muted">{slides.length} / {HERO_MAX_SLIDES}</span>}>
          {slides.length < HERO_MAX_SLIDES ? <>
            <DropZone label={t("storefront.hero.image.label")} inputLabel={t("storefront.hero.add.upload")} busy={busy} onFile={add} className="min-h-28" />
            <p className="mt-1.5 text-xs text-muted">{t("storefront.hero.add.hint")}</p>
          </> : <p className="text-sm text-muted">{t("storefront.hero.full", { n: HERO_MAX_SLIDES })}</p>}
        </Card>
        <Card title={t("storefront.hero.motion.title")}>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Toggle label={t("storefront.hero.autoplay.label")} hint={t("storefront.hero.autoplay.hint")} checked={draft.autoplay} onChange={(autoplay) => patch({ autoplay })} />
            <TextField label={t("storefront.hero.interval.label")} type="number" min={3} max={20} disabled={!draft.autoplay} value={draft.intervalSeconds} error={errors.intervalSeconds} onChange={(e) => patch({ intervalSeconds: Number(e.target.value) })} />
          </div>
        </Card>
      </>}
    </SettingsForm>
  );
}
