import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { HeroSlideView } from "../api/types";

const cfg = vi.hoisted(() => ({ hero: undefined as unknown, locale: "tr" }));
vi.mock("../store/ConfigContext", () => ({ useConfig: () => ({ config: { hero: cfg.hero, branding: { bannerUrls: [], bannerTitle: "", bannerSubtitle: "", bannerCtaLabel: "", bannerCtaUrl: "" }, general: { storeName: "Mağaza", tagline: "" }, checkout: { freeShippingThreshold: null } } }) }));
vi.mock("../i18n", () => ({ useI18n: () => ({ t: (k: string, v?: { n?: number }) => (v?.n ? `${k} ${v.n}` : k), locale: cfg.locale }) }));
vi.mock("../components/Money", () => ({ useMoney: () => (n: number) => String(n) }));
import { drag } from "./drag";
import { Banner } from "../components/Banner";

const slide = (p: Partial<HeroSlideView> = {}): HeroSlideView => ({ imageUrl: "/media/a", mobileImageUrl: null, focus: 70, title: "Yeni sezon", titleEn: "New season", subtitle: "", subtitleEn: "", ctaLabel: "Gör", ctaLabelEn: "", link: "/category/canta", ...p });
const mount = (slides: HeroSlideView[], autoplay = true) => { cfg.hero = { slides, autoplay, intervalSeconds: 6 }; return render(<MemoryRouter><Banner /></MemoryRouter>).container; };
const active = (c: HTMLElement) => c.querySelector("[data-active]")!.getAttribute("aria-label");
beforeEach(() => { cfg.locale = "tr"; vi.useFakeTimers(); });
afterEach(() => vi.useRealTimers());

describe("home page slider", () => {
  it("is a portrait card on phones and 16:7 from tablet up", () => {
    mount([slide()]);
    const cls = screen.getByTestId("hero-frame").className;
    expect(cls).toContain("aspect-[4/5]"); expect(cls).toContain("sm:aspect-[16/7]");
  });
  it("the whole slide links to its category; external addresses are plain links; no link = no anchor", () => {
    let c = mount([slide()]); expect(c.querySelector("a")!.getAttribute("href")).toBe("/category/canta"); expect(c.querySelector("a")!.textContent).toContain("Yeni sezon");
    c = mount([slide({ link: "https://example.com/x" })]); expect(c.querySelector("a")!.getAttribute("href")).toBe("https://example.com/x");
    c = mount([slide({ link: "" })]); expect(c.querySelector("a")).toBeNull();
  });
  it("uses the phone image when there is one, otherwise the wide image cropped at the focus point", () => {
    let c = mount([slide({ mobileImageUrl: "/media/m" })]);
    expect(c.querySelector("picture img")!.getAttribute("src")).toBe("/media/m"); expect(c.querySelector("picture source")!.getAttribute("srcset")).toBe("/media/a");
    c = mount([slide({ focus: 20 })]);
    expect((c.querySelector('[data-testid="phone-fallback"] img:last-child') as HTMLElement).style.objectPosition).toBe("20% 50%");
  });
  it("English text replaces Turkish where given", () => {
    cfg.locale = "en"; const c = mount([slide()]); expect(c.querySelector("h2")!.textContent).toBe("New season"); expect(c.textContent).toContain("Gör");
  });
  it("moves with arrows, dots, swipe and the progress bar; a swipe is not a click; pause stops it", () => {
    const c = mount([slide(), slide({ imageUrl: "/media/b" }), slide({ imageUrl: "/media/c" })]);
    expect(c.querySelector('img[src="/media/c"]')).toBeNull(); // later slides are not downloaded up front
    fireEvent.click(screen.getByLabelText("banner.next")); expect(active(c)).toBe("2 / 3");
    fireEvent.click(screen.getByLabelText("banner.goto 1")); expect(active(c)).toBe("1 / 3");
    const f = screen.getByTestId("hero-frame");
    drag(f, [300, 100], [200, 110]);
    expect(active(c)).toBe("2 / 3");
    expect(fireEvent.click(c.querySelector("[data-active] a")!)).toBe(false); // default prevented
    drag(f, [300, 100], [250, 300]);
    expect(active(c)).toBe("2 / 3"); // vertical scroll
    fireEvent.animationEnd(screen.getByTestId("hero-progress")); expect(active(c)).toBe("3 / 3");
    fireEvent.click(screen.getByLabelText("banner.pause")); expect(screen.queryByTestId("hero-progress")).toBeNull();
    act(() => { vi.advanceTimersByTime(60000); }); expect(active(c)).toBe("3 / 3");
  });
  it("the slide follows the finger, wraps backwards, and two slides wrap in both directions", () => {
    let c = mount([slide(), slide({ imageUrl: "/media/b" }), slide({ imageUrl: "/media/c" })]); let f = c.querySelector('[data-testid="hero-frame"]') as HTMLElement;
    fireEvent.pointerDown(f, { clientX: 100, clientY: 100, isPrimary: true, pointerId: 1 }); fireEvent.pointerMove(f, { clientX: 160, clientY: 102, pointerId: 1 });
    expect(f.style.getPropertyValue("--dx")).toBe("60px"); expect(f.dataset.dragging).toBe(""); expect(c.querySelector('img[src="/media/c"]')).not.toBeNull();
    fireEvent.pointerUp(f, { clientX: 200, clientY: 102, pointerId: 1 }); expect(active(c)).toBe("3 / 3"); expect(f.dataset.dragging).toBeUndefined();
    c = mount([slide(), slide({ imageUrl: "/media/b" })]); f = c.querySelector('[data-testid="hero-frame"]') as HTMLElement;
    drag(f, [100, 100], [220, 100]); expect(active(c)).toBe("2 / 2"); drag(f, [100, 100], [220, 100]); expect(active(c)).toBe("1 / 2");
    expect(c.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
  });
  it("one slide has no controls; no slides shows the designed fallback", () => {
    mount([slide()]); expect(screen.queryByLabelText("banner.next")).toBeNull();
    const c = mount([]); expect(c.querySelector(".hero-mesh")).not.toBeNull(); expect(c.querySelector("h1")!.textContent).toBe("Mağaza");
  });
});
