import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("../cart/CartContext", () => ({ useCart: () => ({ addItem: vi.fn(), setDrawerOpen: vi.fn(), busy: false }) }));
vi.mock("../i18n", () => ({ useI18n: () => ({ t: (k: string) => k, locale: "tr" }) }));
vi.mock("../components/Money", () => ({ useMoney: () => (n: number) => String(n) }));
import { ProductCard } from "../components/ProductCard";
import { cardImage } from "../lib/cardImage";
import { drag } from "./drag";

const mount = (n: number) => render(<MemoryRouter><ProductCard product={{ id: "1", slug: "uniq", title: "Uniq", images: Array.from({ length: n }, (_, i) => ({ url: `/media/${i}` })), price: 100, variants: [] }} /></MemoryRouter>).container;
const pos = (c: HTMLElement) => (c.querySelector('[data-testid="photo-track"]') as HTMLElement).style.transform;
const frame = (c: HTMLElement) => c.querySelector('[data-testid="photo-track"]')!.closest(".touch-pan-y") as HTMLElement;

describe("product card photos", () => {
  it("a horizontal drag moves one photo in its direction and stops at both ends", () => {
    const c = mount(3); expect(pos(c)).toContain("0%"); expect(c.querySelector('img[src="/media/2"]')).toBeNull();
    drag(frame(c), [100, 50], [160, 50]); expect(pos(c)).toMatch(/calc\(-?0%/);
    drag(frame(c), [160, 50], [90, 52]); expect(pos(c)).toContain("-100%"); expect(c.querySelector('img[src="/media/2"]')).not.toBeNull();
    drag(frame(c), [160, 50], [90, 52]); drag(frame(c), [160, 50], [90, 52]); expect(pos(c)).toContain("-200%");
    drag(frame(c), [90, 50], [160, 50]); expect(pos(c)).toContain("-100%");
  });
  it("a vertical drag scrolls the page, a drag does not open the product, a tap does", () => {
    const c = mount(2); const link = c.querySelector("a")!;
    drag(frame(c), [100, 50], [80, 200]); expect(pos(c)).not.toContain("-100%");
    drag(frame(c), [160, 50], [90, 50]); expect(fireEvent.click(link)).toBe(false);
    expect(link.getAttribute("href")).toBe("/product/uniq");
    fireEvent.pointerDown(link, { pointerId: 1, isPrimary: true, clientX: 10, clientY: 10 }); fireEvent.pointerUp(link, { pointerId: 1, clientX: 10, clientY: 10 });
    const click = new MouseEvent("click", { bubbles: true, cancelable: true }); const stop = vi.spyOn(click, "stopPropagation"); fireEvent(link, click); expect(stop).not.toHaveBeenCalled();
  });
  it("one photo has no dots and does not move", () => {
    const c = mount(1); expect(c.querySelector('[data-testid="photo-dots"]')).toBeNull(); drag(frame(c), [160, 50], [90, 50]); expect(pos(c)).not.toContain("-100%");
  });
  it("marketplace photos use the 600px copy, falling back to the original; others are untouched", () => {
    expect(cardImage("https://cdn.dsmcdn.com/ty2006/prod/a/1_org_zoom.jpg")).toBe("https://cdn.dsmcdn.com/mnresize/600/-/ty2006/prod/a/1_org_zoom.jpg");
    expect(cardImage("/media/x")).toBe("/media/x"); expect(cardImage("https://example.com/ty1/a.jpg")).toBe("https://example.com/ty1/a.jpg");
    const src = "https://cdn.dsmcdn.com/ty1/a.jpg";
    const c = render(<MemoryRouter><ProductCard product={{ id: "1", slug: "u", title: "U", images: [{ url: src }], variants: [] }} /></MemoryRouter>).container;
    fireEvent.error(c.querySelector("img")!); expect(c.querySelector("img")!.getAttribute("src")).toBe(src);
  });
});
