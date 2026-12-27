import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const checkout = vi.hoisted(() => vi.fn());
vi.mock("../api/client", async (orig) => ({ ...(await orig<object>()), api: { checkout } }));
vi.mock("../cart/CartContext", () => ({ useCart: () => ({ cart: { id: "c1", items: [{ variantId: "v", quantity: 1, title: "Uniq", unitPrice: 100 }] }, totals: { subtotal: 100, total: 100, shipping: 0 }, currency: "TRY" }) }));
vi.mock("../store/ConfigContext", () => ({ useConfig: () => ({ config: { general: { storeName: "M" }, checkout: { guestCheckout: true }, legal: {}, seo: {} } }), legalTitle: () => null }));
vi.mock("../i18n", () => ({ useI18n: () => ({ t: (k: string) => k, locale: "tr" }) }));
vi.mock("../lib/head", () => ({ useHead: () => {} }));
vi.mock("../tracking", () => ({ track: () => {}, getConsent: () => ({}), getAttribution: () => ({}) }));
vi.mock("../components/CouponField", () => ({ CouponField: () => null }));
vi.mock("../components/PaymentMarks", () => ({ PaymentMarks: () => null }));
vi.mock("../components/CheckoutSteps", () => ({ CheckoutSteps: () => null }));
vi.mock("../components/CartOffers", () => ({ CartOffers: () => null, DiscountRows: () => null }));
vi.mock("../components/Turnstile", () => ({ Turnstile: () => null, turnstileEnabled: () => false }));
vi.mock("../components/Money", () => ({ useMoney: () => String }));
import { readCheckout } from "../lib/savedCheckout";

const mount = async () => { const { default: Checkout } = await import("../pages/Checkout"); return render(<MemoryRouter><Checkout /></MemoryRouter>); };
const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
beforeEach(() => { localStorage.clear(); checkout.mockReset().mockRejectedValue(new Error("offline")); });

describe("checkout form memory", () => {
  it("fills the inputs next time, still editable, without ticking the terms", async () => {
    const first = await mount();
    type("email", "a@example.com"); type("ship-fullName", "Ayşe Yılmaz"); type("ship-phone", "+905551112233"); type("ship-line1", "Atatürk Cad. 1"); type("ship-city", "Mersin"); type("ship-district", "Yenişehir");
    fireEvent.submit(document.querySelector("form")!); expect(checkout).not.toHaveBeenCalled(); expect(localStorage.getItem("os_checkout")).toBeNull(); // terms missing
    const boxes = () => screen.getAllByRole("checkbox") as HTMLInputElement[];
    fireEvent.click(boxes()[1]!); fireEvent.submit(document.querySelector("form")!);
    await waitFor(() => expect(checkout).toHaveBeenCalledTimes(1)); first.unmount();

    await mount();
    expect(field("email").value).toBe("a@example.com"); expect(field("ship-city").value).toBe("Mersin"); expect(field("ship-district").value).toBe("Yenişehir");
    expect(boxes()[1]!.checked).toBe(false);
    type("ship-line1", "Yeni adres 5"); expect(field("ship-line1").value).toBe("Yeni adres 5");
    fireEvent.click(boxes()[1]!); fireEvent.submit(document.querySelector("form")!);
    await waitFor(() => expect(readCheckout().ship.line1).toBe("Yeni adres 5"));
  });
  it("damaged or foreign data falls back to an empty form", () => {
    for (const v of ["{", "null", "5", '{"email":1,"ship":{"fullName":{},"country":"DE"}}']) {
      localStorage.setItem("os_checkout", v); const r = readCheckout();
      expect(r.email).toBe(""); expect(r.ship.fullName).toBe(""); expect(r.ship.country).toBe("TR"); expect(r.same).toBe(true);
    }
  });
});
