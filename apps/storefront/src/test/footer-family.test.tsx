import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const cfg = vi.hoisted(() => ({ footer: undefined as unknown, social: {} as Record<string, string> }));
vi.mock("../store/ConfigContext", () => ({ useConfig: () => ({ config: { footer: cfg.footer, branding: { social: cfg.social }, general: { storeName: "Mağaza" }, checkout: { freeShippingThreshold: 50000 } } }) }));
vi.mock("../i18n", () => ({ useI18n: () => ({ t: (k: string) => k, locale: "tr" }) }));
vi.mock("../components/Money", () => ({ useMoney: () => (n: number) => `${n / 100} TL` }));
import { ProductFamily } from "../components/ProductFamily";
import { SocialLinks } from "../components/SocialLinks";
import { TrustBar } from "../components/TrustBar";

describe("info cards", () => {
  it("built-in cards by default, own cards replace them, and they can be hidden", () => {
    cfg.footer = undefined; const a = render(<TrustBar />); expect(a.container.querySelectorAll("li")).toHaveLength(3); a.unmount();
    cfg.footer = { showTrust: true, showSocial: true, trustItems: [{ icon: "gift", title: "Hediye paketi", titleEn: "", text: "Ücretsiz", textEn: "" }] };
    const b = render(<TrustBar />); expect(b.container.querySelectorAll("li")).toHaveLength(1); expect(b.container.textContent).toContain("Hediye paketi"); b.unmount();
    cfg.footer = { showTrust: false, showSocial: true, trustItems: [] }; expect(render(<TrustBar />).container.innerHTML).toBe("");
  });
});
describe("social logos", () => {
  it("shows a logo link per filled account only, and can be hidden", () => {
    cfg.footer = undefined; cfg.social = { instagram: "https://instagram.com/x", facebook: "" };
    const a = render(<SocialLinks />); const links = a.container.querySelectorAll("a");
    expect(links).toHaveLength(1); expect(links[0]!.getAttribute("href")).toBe("https://instagram.com/x"); expect(links[0]!.querySelector("svg")).not.toBeNull(); expect(links[0]!.getAttribute("aria-label")).toMatch(/instagram/i); a.unmount();
    cfg.footer = { showTrust: true, showSocial: false, trustItems: [] }; expect(render(<SocialLinks />).container.querySelector("a")).toBeNull();
  });
});
describe("product family", () => {
  it("lists every member with label and price, marks the current one and sold-out ones", () => {
    render(<MemoryRouter><ProductFamily currentId="1" currency="TRY" family={{ title: "", items: [{ id: "1", slug: "uniq-black", name: "Uniq Black", label: "Siyah", image: null, price: 100000, inStock: true }, { id: "2", slug: "uniq-red", name: "Uniq Red", label: "", image: null, price: 90000, inStock: false }] }} /></MemoryRouter>);
    const [a, b] = screen.getAllByRole("link");
    expect(a!.getAttribute("aria-current")).toBe("page"); expect(a!.textContent).toContain("Siyah"); expect(a!.textContent).toContain("1000 TL");
    expect(b!.getAttribute("href")).toBe("/product/uniq-red"); expect(b!.textContent).toContain("Uniq Red"); expect(b!.textContent).toContain("product.soldOut");
  });
});
