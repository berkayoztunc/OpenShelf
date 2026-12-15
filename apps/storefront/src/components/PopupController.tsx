import { useEffect, useId, useRef, useState } from "react";
import type { z } from "zod";
import type { PopupSettings } from "@openshelf/shared";
import { useI18n } from "../i18n";
import { useConfig } from "../store/ConfigContext";

type Popup = z.infer<typeof PopupSettings>;

/** Browser key for the visitor's age answer. */
export const AGE_KEY = "os.ageGate";
const DEFAULT_EXIT = "https://www.google.com";

/** Whether this browser already confirmed `minAge` within the remember window (0 days = this tab session only). */
export function ageConfirmed(p: Pick<Popup, "minAge" | "rememberDays">, now = Date.now()): boolean {
  try {
    const raw = (p.rememberDays > 0 ? localStorage : sessionStorage).getItem(AGE_KEY);
    if (!raw) return false;
    const v = JSON.parse(raw) as { at?: number; age?: number };
    if (typeof v.at !== "number" || typeof v.age !== "number" || v.age < p.minAge) return false;
    return p.rememberDays === 0 || now - v.at < p.rememberDays * 86_400_000;
  } catch { return false; }
}

function rememberAge(p: Pick<Popup, "minAge" | "rememberDays">) {
  try { (p.rememberDays > 0 ? localStorage : sessionStorage).setItem(AGE_KEY, JSON.stringify({ at: Date.now(), age: p.minAge })); } catch { /* private mode: ask again next visit */ }
}

/**
 * Site-entry popups managed in Ayarlar > Giriş pop-up'ı. Today: the age gate (+18), a blocking dialog
 * shown before the store can be used, until the visitor confirms their age. "No" leaves the site.
 */
export function PopupController() {
  const { config } = useConfig();
  const p = config.popup;
  const gate = !!p?.ageGate;
  const [open, setOpen] = useState(() => gate && !ageConfirmed(p!));
  useEffect(() => { setOpen(gate && !ageConfirmed(p!)); }, [gate, p?.minAge, p?.rememberDays]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open || !p) return null;
  return <AgeGate p={p} onConfirm={() => { rememberAge(p); setOpen(false); }} />;
}

function AgeGate({ p, onConfirm }: { p: Popup; onConfirm: () => void }) {
  const { t, locale } = useI18n();
  const { config } = useConfig();
  const id = useId();
  const yes = useRef<HTMLButtonElement>(null);
  const vars = { age: p.minAge };
  const fill = (s: string) => s.replace(/\{age\}/g, String(p.minAge));
  const title = fill((locale === "en" && p.titleEn) || (locale !== "en" && p.title) || t("agegate.title", vars));
  const body = fill((locale === "en" && p.messageEn) || (locale !== "en" && p.message) || t("agegate.body", vars));

  // Modal: lock page scroll, keep focus inside, no Escape / backdrop dismissal.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    yes.current?.focus();
    return () => { document.body.style.overflow = prev; };
  }, []);
  const trap = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const els = [...e.currentTarget.querySelectorAll<HTMLElement>("button")];
    const first = els[0], last = els[els.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const leave = () => { window.location.href = p.exitUrl || DEFAULT_EXIT; };

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-stone-950/70 p-4 backdrop-blur-md" data-testid="age-gate">
      <div role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} onKeyDown={trap}
        className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center shadow-lift sm:p-8">
        <p className="text-sm font-medium text-muted">{config.general.storeName}</p>
        <span aria-hidden className="mx-auto mt-4 grid size-16 place-items-center rounded-full bg-brand-600 font-display text-xl font-bold text-white">{p.minAge}+</span>
        <h2 id={`${id}-t`} className="mt-4 font-display text-xl font-semibold leading-tight sm:text-2xl">{title}</h2>
        <p id={`${id}-d`} className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted">{body}</p>
        <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
          <button ref={yes} type="button" onClick={onConfirm}
            className="rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
            {t("agegate.yes", vars)}
          </button>
          <button type="button" onClick={leave}
            className="rounded-xl border border-line px-4 py-3 text-sm font-semibold transition hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
            {t("agegate.no", vars)}
          </button>
        </div>
        <p className="mt-4 text-xs text-muted">{t("agegate.note", vars)}</p>
      </div>
    </div>
  );
}
