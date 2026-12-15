import { describe, expect, it } from "vitest";
import { CheckoutBody } from "@openshelf/shared";

const base = {
  cartId: "c1", email: "ayse@gmail.com", acceptedTerms: true as const, consent: { analytics: true, marketing: true },
  shippingAddress: { name: "Ayşe Yılmaz", phone: "+905551112233", line1: "Atatürk Cad. No 1", city: "Mersin", district: "Yenişehir", country: "TR" },
};

describe("checkout body is tolerant of what browsers and ad platforms send", () => {
  it("maps an autofilled country name to its ISO code", () => {
    for (const country of ["Türkiye", "turkey", " TÜRKİYE ", "TURKIYE", "tr"]) {
      const r = CheckoutBody.safeParse({ ...base, shippingAddress: { ...base.shippingAddress, country } });
      expect(r.success && r.data.shippingAddress.country).toBe("TR");
    }
    expect(CheckoutBody.safeParse({ ...base, shippingAddress: { ...base.shippingAddress, country: "de" } }).data?.shippingAddress.country).toBe("DE");
    expect(CheckoutBody.safeParse({ ...base, shippingAddress: { ...base.shippingAddress, country: "Almanya" } }).success).toBe(false);
  });
  it("trims and lower-cases the e-mail, trims address fields", () => {
    const r = CheckoutBody.parse({ ...base, email: " Ayse@Gmail.com ", shippingAddress: { ...base.shippingAddress, line1: "  Atatürk Cad. No 1  " } });
    expect(r.email).toBe("ayse@gmail.com");
    expect(r.shippingAddress.line1).toBe("Atatürk Cad. No 1");
  });
  it("drops over-long or malformed attribution instead of rejecting the order", () => {
    const longFbc = `fb.1.1797165229996.${"x".repeat(600)}`;
    const r = CheckoutBody.parse({ ...base, attribution: { fbc: longFbc, fbp: "y".repeat(400), utm_term: "z".repeat(250), utm_source: "meta", visitorId: 42 } });
    expect(r.attribution).toMatchObject({ fbc: longFbc, utm_source: "meta" });
    expect(r.attribution?.fbp).toBeUndefined();
    expect(r.attribution?.utm_term).toBeUndefined();
    expect(r.attribution?.visitorId).toBeUndefined();
    expect(CheckoutBody.parse({ ...base, attribution: "garbage" }).attribution).toBeUndefined();
  });
});
