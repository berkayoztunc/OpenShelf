import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FooterSettings, HeroSettings } from "@openshelf/shared";
import Hero from "../pages/storefront/Hero";
import Footer from "../pages/storefront/Footer";
import ProductGroups from "../pages/ProductGroups";
import { setLocale } from "../i18n";
import { mockApi, renderRoutes } from "./helpers";

const CATS = { items: [{ id: "c1", slug: "canta", nameTr: "Çantalar" }] };
beforeEach(() => setLocale("tr"));
afterEach(() => vi.restoreAllMocks());

describe("Vitrin → Slider", () => {
  it("shows both previews, reorders, picks a category link and saves", async () => {
    const hero = HeroSettings.parse({ slides: [{ mediaId: "a", title: "Bir" }, { mediaId: "b", mobileMediaId: "bm", title: "İki" }] });
    const m = mockApi({ "GET /api/admin/settings": () => ({ hero }), "GET /api/admin/categories": () => CATS, "PUT /api/admin/settings/hero": (_p, b) => b });
    const u = userEvent.setup(); renderRoutes({ "/": <Hero /> }, "/");
    const second = await screen.findByTestId("hero-slide-2");
    expect(within(second).getByTestId("hero-preview-phone").querySelector("img")!.getAttribute("src")).toContain("bm");
    expect(within(second).getByTestId("hero-preview-desktop")).toHaveTextContent("İki");
    expect(within(second).queryByRole("slider")).toBeNull(); expect(within(screen.getByTestId("hero-slide-1")).getByRole("slider")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "1. slaydı aşağı taşı" }));
    await u.selectOptions(within(screen.getByTestId("hero-slide-1")).getByLabelText("Tıklanınca nereye gitsin?"), "/category/canta");
    await u.click(screen.getByRole("button", { name: "Değişiklikleri kaydet" }));
    await waitFor(() => expect(m.put).toHaveBeenCalled());
    expect((m.put.mock.calls[0]![1] as typeof hero).slides.map((s) => [s.mediaId, s.link])).toEqual([["b", "/category/canta"], ["a", ""]]);
  });
});
describe("Vitrin → Alt bölüm", () => {
  it("adds an own card and hides social logos", async () => {
    const m = mockApi({ "GET /api/admin/settings": () => ({ footer: FooterSettings.parse({}) }), "PUT /api/admin/settings/footer": (_p, b) => b });
    const u = userEvent.setup(); renderRoutes({ "/": <Footer /> }, "/");
    await u.click(await screen.findByRole("button", { name: "Kart ekle" }));
    await u.type(screen.getByLabelText("Başlık"), "Hızlı kargo");
    await u.click(screen.getByRole("switch", { name: "Logoları alt bölümde göster" }));
    await u.click(screen.getByRole("button", { name: "Değişiklikleri kaydet" }));
    await waitFor(() => expect(m.put).toHaveBeenCalled());
    expect(m.put.mock.calls[0]![1]).toMatchObject({ showSocial: false, trustItems: [{ icon: "truck", title: "Hızlı kargo" }] });
  });
});
describe("Ürün aileleri", () => {
  it("a suggestion opens pre-filled and is created only on save", async () => {
    const m = mockApi({
      "GET /api/admin/product-groups/suggestions": () => ({ items: [{ name: "Uniq", items: [{ productId: "p1", name: "Uniq Black", labelTr: "Black" }, { productId: "p2", name: "Uniq Red", labelTr: "Red" }] }] }),
      "GET /api/admin/product-groups$": () => ({ items: [] }),
      "GET /api/admin/products": () => ({ items: [{ id: "p1", nameTr: "Uniq Black" }, { id: "p2", nameTr: "Uniq Red" }] }),
      "POST /api/admin/product-groups": (_p, b) => b,
    });
    const u = userEvent.setup(); renderRoutes({ "/": <ProductGroups /> }, "/");
    await u.click(await screen.findByRole("button", { name: "Uniq önerisini incele" }));
    const label = await screen.findByLabelText("1. ürünün kısa adı"); expect(label).toHaveValue("Black"); expect(m.post).not.toHaveBeenCalled();
    await u.clear(label); await u.type(label, "Siyah");
    await u.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(m.post).toHaveBeenCalled());
    expect(m.post.mock.calls[0]![1]).toMatchObject({ name: "Uniq", items: [{ productId: "p1", labelTr: "Siyah" }, { productId: "p2", labelTr: "Red" }] });
  });
});
