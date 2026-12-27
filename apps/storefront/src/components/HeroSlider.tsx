import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { HeroSlideView } from "../api/types";
import { useI18n } from "../i18n";
import { ArrowIcon, ChevronIcon, PauseIcon, PlayIcon } from "../lib/Icons";
import { useSwipe } from "../lib/useSwipe";
import { useConfig } from "../store/ConfigContext";

const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
/** Signed distance of slide `a` from slide `b` on a ring of `n`: 0 = shown, 1 = waiting on the right, -1 = on the left. */
const ringDistance = (a: number, b: number, n: number) => { const h = Math.floor(n / 2); return ((a - b + h + n) % n) - h; };

function SlideLink({ href, label, children }: { href: string; label?: string; children: ReactNode }) {
  const cls = "group/slide absolute inset-0 block focus-visible:outline-offset-[-6px]";
  if (!href) return <div className="absolute inset-0">{children}</div>;
  return /^https?:\/\//i.test(href) ? <a href={href} aria-label={label} className={cls} draggable={false}>{children}</a> : <Link to={href} aria-label={label} className={cls} draggable={false}>{children}</Link>;
}

function SlideImages({ slide: s, first }: { slide: HeroSlideView; first: boolean }) {
  const load = { loading: first ? "eager" : "lazy", draggable: false, ...({ fetchpriority: first ? "high" : "auto" } as object) } as const;
  if (s.mobileImageUrl) return (
    <picture>
      <source media="(min-width: 640px)" srcSet={s.imageUrl} />
      <img src={s.mobileImageUrl} alt="" className="absolute inset-0 size-full object-cover" {...load} />
    </picture>
  );
  // No phone image: a 4:3 crop around the focus point, melting into a blurred copy of itself that fills the portrait card.
  return (
    <>
      <img src={s.imageUrl} alt="" className="absolute inset-0 hidden size-full object-cover sm:block" {...load} />
      <div className="absolute inset-0 sm:hidden" data-testid="phone-fallback">
        <img src={s.imageUrl} alt="" aria-hidden className="absolute inset-0 size-full scale-125 object-cover blur-2xl" {...load} />
        <img src={s.imageUrl} alt="" style={{ objectPosition: `${s.focus}% 50%` }} className="absolute inset-x-0 top-0 aspect-[4/3] w-full object-cover [mask-image:linear-gradient(#000_80%,transparent)]" {...load} />
      </div>
    </>
  );
}

/** Home page slider: portrait card on phones, 16:7 from tablet up. Every slide is one link; swipe, arrows, dots and a pause button. */
export function HeroSlider({ slides, autoplay, seconds }: { slides: HeroSlideView[]; autoplay: boolean; seconds: number }) {
  const { config } = useConfig();
  const { t, locale } = useI18n();
  const n = slides.length;
  // Two slides are laid out twice, so there is always one on either side of the finger.
  const ring = n === 2 ? [...slides, ...slides] : slides;
  const len = ring.length;
  const [at, setAt] = useState({ cur: 0, prev: 0 });
  const [stopped, setStopped] = useState(() => !autoplay || reducedMotion());
  const [held, setHeld] = useState(false);
  // Only the visible slide and the next one are in the page: the first paint downloads one banner, not all of them.
  const [seen, setSeen] = useState(() => new Set([0]));
  const cur = Math.min(at.cur, len - 1); const prev = Math.min(at.prev, len - 1);
  const i = cur % n;
  const show = (to: number) => setAt((s) => { const next = (to + len) % len; return next === s.cur ? s : { cur: next, prev: s.cur }; });
  const goDot = (dot: number) => { if (dot !== i) show(n === 2 ? cur + 1 : dot); };
  const load = (...idx: number[]) => setSeen((s) => (idx.every((x) => s.has(x)) ? s : new Set([...s, ...idx])));
  useEffect(() => {
    const id = setTimeout(() => load(i, (i + 1) % n), 800);
    return () => clearTimeout(id);
  }, [i, n]);
  const swipe = useSwipe({ index: cur, count: len, loop: true, onIndex: show, onStart: () => load(i, (i + 1) % n, (i - 1 + n) % n) });
  const pick = (tr: string, en: string) => (locale === "en" && en ? en : tr);
  const running = n > 1 && !stopped;

  return (
    <section aria-roledescription="carousel" aria-label={config.general.storeName} className="mx-auto w-full max-w-[1600px] px-3 pt-3 sm:px-6 sm:pt-5 lg:px-8"
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setHeld(true); }} onPointerLeave={() => setHeld(false)} onFocus={(e) => { if (e.target.matches(":focus-visible")) setHeld(true); }} onBlur={() => setHeld(false)}>
      <div data-testid="hero-frame" {...swipe} className="group/swipe relative isolate select-none aspect-[4/5] w-full touch-pan-y overflow-hidden rounded-3xl bg-stone-900 shadow-soft sm:aspect-[16/7]">
        {ring.map((s, k) => {
          const idx = k % n; const on = k === cur; const d = ringDistance(k, cur, len);
          // Slides that jump from one end of the ring to the other must not fly across the visible one.
          const still = !on && k !== prev && Math.abs(d - ringDistance(k, prev, len)) > 1;
          const title = pick(s.title, s.titleEn), sub = pick(s.subtitle, s.subtitleEn), cta = pick(s.ctaLabel, s.ctaLabelEn);
          const text = !!(title || sub || cta);
          return (
            <div key={k} role="group" aria-roledescription="slide" aria-label={`${idx + 1} / ${n}`} data-active={on || undefined}
              style={{ transform: `translateX(calc(${d * 100}% + var(--dx, 0px)))` }}
              className={`absolute inset-0 overflow-hidden group-data-[dragging]/swipe:transition-none ${still ? "" : "transition-[transform,visibility] duration-500 ease-out"} ${on ? "visible" : `invisible ${Math.abs(d) === 1 ? "group-data-[dragging]/swipe:visible" : ""}`}`}>
              {(on || seen.has(idx)) && (
                <SlideLink href={s.link} label={text ? undefined : t("banner.open", { n: idx + 1 })}>
                  <div className={`absolute inset-0 transition-transform duration-[7000ms] ease-out ${on ? "scale-[1.03]" : "scale-100"}`}><SlideImages slide={s} first={k === 0} /></div>
                  {text && (
                    <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/80 via-black/30 via-45% to-transparent to-70% sm:items-center sm:bg-gradient-to-r sm:from-black/65 sm:via-black/25 sm:to-transparent">
                      <div className={`w-full p-6 pb-14 text-white sm:max-w-[52%] sm:p-10 lg:max-w-[46%] lg:p-16`}>
                        {title && <h2 className="font-display text-3xl font-semibold leading-[1.08] tracking-tight md:text-4xl lg:text-6xl">{title}</h2>}
                        {sub && <p className="mt-2.5 line-clamp-3 text-sm text-white/85 lg:mt-4 lg:text-lg">{sub}</p>}
                        {cta && <span className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-stone-900 transition group-hover/slide:gap-3 lg:mt-7 lg:min-h-12 lg:px-6 lg:text-base">{cta}<ArrowIcon size={18} /></span>}
                      </div>
                    </div>
                  )}
                </SlideLink>
              )}
            </div>
          );
        })}
        {n > 1 && (
          <>
            <button type="button" className="icon-btn absolute bottom-4 right-16 z-10 hidden bg-black/35 text-white backdrop-blur hover:bg-black/60 sm:inline-flex" aria-label={t("banner.prev")} onClick={() => show(cur - 1)}><ChevronIcon dir="left" /></button>
            <button type="button" className="icon-btn absolute bottom-4 right-4 z-10 hidden bg-black/35 text-white backdrop-blur hover:bg-black/60 sm:inline-flex" aria-label={t("banner.next")} onClick={() => show(cur + 1)}><ChevronIcon /></button>
            <div className="absolute inset-x-0 bottom-3 z-10 flex items-center justify-center sm:bottom-4">
              {slides.map((_, idx) => (
                <button key={idx} type="button" aria-label={t("banner.goto", { n: idx + 1 })} aria-current={idx === i} onClick={() => goDot(idx)} className="grid h-8 cursor-pointer place-items-center px-1">
                  <span className={`relative block h-1.5 overflow-hidden rounded-full transition-all duration-300 ${idx === i ? "w-9 bg-white/40" : "w-3 bg-white/60"}`}>
                    {idx === i && (running
                      ? <span key={cur} data-testid="hero-progress" onAnimationEnd={() => show(cur + 1)} className="hero-progress absolute inset-0 rounded-full bg-white" style={{ animationDuration: `${seconds}s`, animationPlayState: held ? "paused" : "running" }} />
                      : <span className="absolute inset-0 rounded-full bg-white" />)}
                  </span>
                </button>
              ))}
              <button type="button" className="grid size-8 cursor-pointer place-items-center text-white/90 hover:text-white" aria-label={t(stopped ? "banner.play" : "banner.pause")} onClick={() => setStopped((x) => !x)}>{stopped ? <PlayIcon size={14} /> : <PauseIcon size={14} />}</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
