import type { z } from "zod";
import type { BrandingSettings, GeneralSettings, CheckoutSettings, SeoSettings, TrackingSettings, MenuSettings, HomepageSettings, AnnouncementSettings, PopupSettings, HeroSettings, HeroSlide, FooterSettings, OrderStatus, SortKey } from "@openshelf/shared";

/** Response shapes for the frozen API contract (docs/api-contract.md). Fields marked "assumed" go beyond the doc. */

export type Locale = "tr" | "en";

/** One slider slide as published by the API (media ids resolved to URLs, inactive slides left out). */
export type HeroSlideView = Omit<z.infer<typeof HeroSlide>, "mediaId" | "mobileMediaId" | "active"> & { imageUrl: string; mobileImageUrl: string | null };

export interface StoreConfig {
  general: z.infer<typeof GeneralSettings>;
  branding: z.infer<typeof BrandingSettings> & {
    logoUrl?: string | null;
    logoDarkUrl?: string | null;
    faviconUrl?: string | null;
    bannerUrls?: string[];
  };
  seo: z.infer<typeof SeoSettings> & { defaultOgUrl?: string | null }; // defaultOgUrl assumed
  checkout: z.infer<typeof CheckoutSettings>;
  tracking: z.infer<typeof TrackingSettings>;
  /** Top menu definition (see lib/menu.ts). Absent on older APIs = automatic menu. */
  menu?: z.infer<typeof MenuSettings>;
  /** Which products the home page "featured" section shows (auto = first N in the default order). */
  homepage?: z.infer<typeof HomepageSettings>;
  /** Home page slider; no slides = the designed fallback hero. */
  hero?: Omit<z.infer<typeof HeroSettings>, "slides"> & { slides: HeroSlideView[] };
  /** Info cards above the footer and social logos. */
  footer?: z.infer<typeof FooterSettings>;
  /** Bar above the header; null/absent = off (the API only sends it while it is live). */
  announcement?: z.infer<typeof AnnouncementSettings> | null;
  /** Site-entry popups (age gate); null/absent = none. */
  popup?: z.infer<typeof PopupSettings> | null;
  /** Storefront ordering: default sort chosen by the merchant. */
  merchandising?: { defaultSort: SortKey; pinnedCount: number; trendyolLink?: boolean };
  /** "titles only": either a string title or `{ title }` per legal key. Empty = page not available. */
  legal: Partial<Record<LegalKey, string | { title?: string }>>;
  locales?: Locale[];
  /** True while the API runs in mock mode (fake payments, nothing is sent). */
  mockMode?: boolean;
  /** The enabled card payment provider (only one at a time); null when none is set up yet. */
  paymentProvider?: "iyzico" | "tosla" | null;
}

export const LEGAL_KEYS = ["distanceSales", "kvkk", "privacy", "returns", "cookies"] as const;
export type LegalKey = (typeof LEGAL_KEYS)[number];

/** Server-resolved SEO metadata (title already includes the site title template). */
export interface ResolvedSeo { title?: string; description?: string; image?: string | null; canonical?: string; noindex?: boolean }

export interface Category { id: string; slug: string; name: string; description?: string; descriptionEn?: string; parentId?: string | null; imageUrl?: string | null; seo?: ResolvedSeo }

export interface ProductImage { id?: string; url: string; alt?: string | null }

export interface Variant {
  id: string;
  sku?: string;
  title: string;
  options?: Record<string, string>;
  price: number;            // minor units
  compareAtPrice?: number | null; // assumed
  available: number;        // total - reserved - safety
  /** Product page on Trendyol, when this variant is listed there (product detail only). */
  trendyolUrl?: string;
}

export interface ProductSummary {
  id: string;
  slug: string;
  title: string;
  images: ProductImage[];
  /** lowest variant price, minor units (derived from variants if absent) */
  price?: number;
  compareAtPrice?: number | null;
  currency?: string;
  category?: { slug: string; name: string } | null;
  categoryId?: string;
  available?: number; // total available over variants (assumed)
  variants?: Variant[];
  seo?: ResolvedSeo;
}

/** Products that are other colours/models of the shown one (it is included, in family order). */
export interface ProductFamily { title: string; items: { id: string; slug: string; name: string; label: string; image: string | null; price: number | null; inStock: boolean }[] }

export interface ProductDetail extends ProductSummary {
  family?: ProductFamily;
  description?: string;
  variants: Variant[];
}

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number; seo?: ResolvedSeo }

export interface CartItem {
  variantId: string;
  quantity: number;
  title: string;          // assumed: product title
  variantTitle?: string;
  unitPrice: number;      // minor units
  imageUrl?: string | null;
  productSlug?: string;
  available?: number;
  category?: string;
  /** cart-promotion discount on this line (minor units) */
  promoDiscount?: number;
}
export interface AppliedPromotion { id: string; label: string; amount: number }
/** "Kasa önü fırsatı": a target product the cart has unlocked a discount for. */
export interface CartOffer {
  promotionId: string; label: string; remaining: number;
  products: { id: string; slug: string; name: string; image: string | null; variants: { id: string; title: string | null; price: number; discountedPrice: number; available: number }[] }[];
}
export interface Cart {
  id: string;
  items: CartItem[];
  subtotal?: number;
  discount?: number;
  shipping?: number;
  total?: number;
  currency?: string;
  couponCode?: string | null;
  promotions?: AppliedPromotion[];
  promotionDiscount?: number;
  /** a coupon is applied, so promotions are off: what they would have saved */
  promotionsSkipped?: number;
}

export interface Address {
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  district?: string;
  postalCode?: string;
  country: string;
}

export interface Attribution {
  utm_source?: string; utm_medium?: string; utm_campaign?: string; utm_term?: string; utm_content?: string;
  fbclid?: string; gclid?: string; fbc?: string; fbp?: string; gaClientId?: string; visitorId?: string;
}

export interface CheckoutRequest {
  cartId: string;
  email: string;
  shippingAddress: Address;
  billingAddress?: Address;
  consent: { analytics: boolean; marketing: boolean };
  attribution?: Attribution;
  turnstileToken?: string;
  acceptedTerms: true;
}
export interface CheckoutResponse {
  orderNumber: string;
  trackingToken: string;
  payment: { redirectUrl?: string; htmlContent?: string };
}

export interface OrderItemView {
  variantId: string; title: string; variantTitle?: string; quantity: number; unitPrice: number; imageUrl?: string | null; category?: string;
  /** product page slug while the product is still on sale */
  productSlug?: string | null; sku?: string;
}
export interface OrderView {
  orderNumber: string;
  status: OrderStatus;
  currency: string;
  items: OrderItemView[];
  subtotal?: number; shipping?: number; discount?: number; tax?: number; total: number;
  createdAt?: string; email?: string; couponCode?: string | null; promotions?: AppliedPromotion[];
  shippingAddress?: Partial<Address>;
  /** `hand`: the store handed the order over in person (no carrier, no tracking). */
  shipment?: { carrier?: string; trackingNumber?: string; trackingUrl?: string; status?: string; hand?: boolean } | null;
  /** ASSUMED beyond contract: UUID the server uses for CAPI/MP purchase; browser reuses for dedup. */
  purchaseEventId?: string | null;
}

export interface LegalPage { key: string; title: string; content: string }
