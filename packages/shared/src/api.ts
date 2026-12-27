import { z } from "zod";
import { ConsentState, TrackEvent } from "./events";

/** Shared request/response schemas for docs/api-contract.md. Money = integer minor units. */

export const ApiErrorBody = z.object({ error: z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() }) });
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;
export interface Paginated<T> { items: T[]; total: number; page: number; pageSize: number }

// ---------- auth ----------
export const SetupBody = z.object({
  setupToken: z.string().min(1), email: z.string().email().max(254), name: z.string().min(1).max(100), password: z.string().min(12).max(256),
});
export const LoginBody = z.object({
  email: z.string().email().max(254), password: z.string().min(1).max(256), totp: z.string().regex(/^\d{6}$/).optional(), turnstileToken: z.string().optional(),
});
export const PasswordChangeBody = z.object({ current: z.string().min(1).max(256), next: z.string().min(12).max(256) });
export const MfaEnableBody = z.object({ code: z.string().regex(/^\d{6}$/) });
export const MfaDisableBody = z.object({ password: z.string().min(1), code: z.string().regex(/^\d{6}$/) });
export const UserCreateBody = z.object({
  email: z.string().email().max(254), name: z.string().min(1).max(100), password: z.string().min(12).max(256), role: z.enum(["owner", "admin", "staff"]).default("admin"),
});
export const UserPatchBody = z.object({
  name: z.string().min(1).max(100).optional(), role: z.enum(["owner", "admin", "staff"]).optional(),
  disabled: z.boolean().optional(), password: z.string().min(12).max(256).optional(),
});
export interface AdminPublic { id: string; email: string; name: string; role: "owner" | "admin" | "staff"; totpEnabled: boolean; mfaEnrollmentRequired?: boolean }
export interface MeResponse { admin: AdminPublic; csrfToken: string }
export interface LoginResponse { admin?: AdminPublic; csrfToken?: string; mfaRequired?: true }

// ---------- integrations ----------
export const IntegrationPutBody = z.object({
  enabled: z.boolean(),
  config: z.record(z.unknown()).default({}),
  secrets: z.record(z.string().nullable()).optional(), // omitted/"" = keep, null = clear
});
export type IntegrationPutBody = z.infer<typeof IntegrationPutBody>;
/** Partial update of an integration's public settings: given keys are set, null removes one; secrets are never accepted here. */
export const IntegrationConfigPatch = z.object({
  config: z.record(z.union([z.string().max(500), z.number(), z.boolean(), z.null()])).refine((o) => Object.keys(o).length > 0, "Name at least one setting"),
});

// ---------- media ----------
export const MEDIA_KINDS = ["logo", "logo_dark", "favicon", "banner", "banner_mobile", "og", "product", "category"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export interface MediaUploadResponse { id: string; url: string; mime: string; size: number; width?: number; height?: number; warnings?: string[] }

// ---------- catalog ----------
const minor = z.number().int().min(0);
/** Optional text field where "" means "unset". */
const optText = (max: number) => z.string().max(max).nullable().optional().transform((v) => (v == null || v.trim() === "" ? null : v.trim()));
/** Absolute https URL or empty (= unset). */
const httpsUrl = z.string().max(1000).nullable().optional().refine((v) => {
  if (v == null || v.trim() === "") return true;
  try { return new URL(v.trim()).protocol === "https:"; } catch { return false; }
}, { message: "must be an absolute https:// URL" }).transform((v) => (v == null || v.trim() === "" ? null : v.trim()));
export const SeoTitle = optText(70);
export const SeoDescription = optText(320);
export const CategoryInput = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100), parentId: z.string().nullable().optional(),
  nameTr: z.string().min(1).max(200), nameEn: z.string().max(200).nullable().optional(),
  descriptionTr: z.string().max(2000).nullable().optional(), descriptionEn: z.string().max(2000).nullable().optional(),
  /** Photo for the category card (uploaded media of kind "category"); shown when the home page setting categoryCards is "image". */
  imageMediaId: z.string().max(60).nullable().optional(),
  position: z.number().int().default(0), active: z.boolean().default(true),
  seoTitle: SeoTitle, seoDescription: SeoDescription, seoOgImageUrl: httpsUrl, seoNoindex: z.boolean().default(false),
});
export const VariantInput = z.object({
  id: z.string().optional(), sku: z.string().min(1).max(100), barcode: z.string().max(64).nullable().optional(),
  title: z.string().max(200).nullable().optional(), options: z.record(z.string()).nullable().optional(),
  weightGrams: z.number().int().min(0).nullable().optional(), position: z.number().int().default(0), active: z.boolean().default(true),
  prices: z.object({ website: minor, trendyol: minor.nullable().optional() }),
  compareAtPrice: minor.nullable().optional(),
  stock: z.object({ total: minor, safetyStock: minor.optional() }).optional(),
});
export const ImageInput = z.object({
  id: z.string().optional(), mediaId: z.string().nullable().optional(),
  url: z.string().url().max(1000).nullable().optional(), alt: z.string().max(300).nullable().optional(), position: z.number().int().default(0),
}).refine((i) => !!(i.mediaId || i.url), { message: "mediaId or url required" });
export const ProductInput = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120), categoryId: z.string().nullable().optional(),
  nameTr: z.string().min(1).max(300), nameEn: z.string().max(300).nullable().optional(),
  descriptionTr: z.string().max(20000).nullable().optional(), descriptionEn: z.string().max(20000).nullable().optional(),
  brand: z.string().max(100).nullable().optional(), status: z.enum(["draft", "active", "archived"]).default("draft"),
  seoTitle: SeoTitle, seoDescription: SeoDescription,
  seoOgMediaId: z.string().max(100).nullable().optional().transform((v) => v || null), seoOgImageUrl: httpsUrl, seoNoindex: z.boolean().default(false), seoCanonical: httpsUrl,
  taxRate: z.number().int().min(0).max(100).nullable().optional(),
  variants: z.array(VariantInput).min(1).max(200), images: z.array(ImageInput).max(30).default([]),
});
export type ProductInput = z.infer<typeof ProductInput>;
/** Inline price edit from the product list: sets the website price (kuruş) and optionally the strike-through price. */
export const VariantPriceBody = z.object({ price: z.number().int().min(1), compareAtPrice: z.number().int().min(1).nullable().optional() })
  .refine((b) => b.compareAtPrice == null || b.compareAtPrice > b.price, { message: "compareAtPrice must be higher than price", path: ["compareAtPrice"] });
/** Bulk product changes (list page): status, category, or a percentage price change on the website channel. */
export const ProductBulkBody = z.object({ ids: z.array(z.string().min(1)).min(1).max(100) }).and(z.discriminatedUnion("action", [
  z.object({ action: z.literal("status"), status: z.enum(["draft", "active", "archived"]) }),
  z.object({ action: z.literal("category"), categoryId: z.string().min(1).nullable() }),
  /** KDV % of the products; null = use the store default */
  z.object({ action: z.literal("taxRate"), taxRate: z.number().int().min(0).max(100).nullable() }),
  z.object({ action: z.literal("price"), percent: z.number().min(-90).max(500).refine((n) => n !== 0, "percent must be non-zero") }),
]));
/** Product family: separate products that are colours/models of one another, shown under the product photo. A product is in at most one family. */
export const ProductGroupInput = z.object({
  /** Family name, e.g. "Uniq" (admin list). */
  name: z.string().trim().min(1).max(80),
  /** Optional heading on the product page; empty = the built-in "Other colours and models". */
  titleTr: z.string().trim().max(60).default(""), titleEn: z.string().trim().max(60).default(""),
  /** Members in display order. label = short colour/model name under the thumbnail (empty = the product name). */
  items: z.array(z.object({
    productId: z.string().min(1).max(60), labelTr: z.string().trim().max(40).default(""), labelEn: z.string().trim().max(40).default(""),
  })).min(2).max(40).refine((a) => new Set(a.map((i) => i.productId)).size === a.length, "A product can be in the family only once"),
});
export type ProductGroupInput = z.infer<typeof ProductGroupInput>;
export const InventoryAdjustBody = z.object({ delta: z.number().int().refine((n) => n !== 0, "delta must be non-zero"), reason: z.string().min(1).max(200) });
/** percent: value 1-100 · fixed: value in minor units · free_shipping: value ignored (0), only the shipping fee is waived. */
export const COUPON_TYPES = ["percent", "fixed", "free_shipping"] as const;
export type CouponType = (typeof COUPON_TYPES)[number];
export const CouponInput = z.object({
  code: z.string().min(2).max(40).regex(/^[A-Za-z0-9_-]+$/), type: z.enum(COUPON_TYPES), value: z.number().int().min(0),
  minSubtotal: minor.default(0), maxUses: z.number().int().min(1).nullable().optional(), maxUsesPerCustomer: z.number().int().min(1).nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(), active: z.boolean().default(true),
}).refine((c) => c.type !== "percent" || c.value <= 100, { message: "percent must be <= 100", path: ["value"] })
  .refine((c) => c.type === "free_shipping" || c.value >= 1, { message: "value must be >= 1", path: ["value"] })
  .transform((c) => (c.type === "free_shipping" ? { ...c, value: 0 } : c));

// ---------- promotions (kasa önü fırsatı) ----------
export const PROMOTION_DISCOUNT_TYPES = ["percent", "fixed", "fixed_price"] as const;
export type PromotionDiscountType = (typeof PROMOTION_DISCOUNT_TYPES)[number];
const productIdList = z.array(z.string().min(1).max(60)).min(1).max(100).transform((a) => [...new Set(a)]);
/** "Buy a trigger product, get target products cheaper." Products are picked one by one (no categories). */
export const PromotionInput = z.object({
  name: z.string().trim().min(1).max(120), labelTr: z.string().trim().min(1).max(120), labelEn: z.string().trim().max(120).nullable().optional(),
  triggerProductIds: productIdList, targetProductIds: productIdList,
  discountType: z.enum(PROMOTION_DISCOUNT_TYPES), discountValue: z.number().int().min(1),
  perTrigger: z.number().int().min(1).max(10).default(1),
  startsAt: z.string().datetime().nullable().optional(), endsAt: z.string().datetime().nullable().optional(),
  active: z.boolean().default(true), position: z.number().int().min(0).max(1000).default(0),
}).refine((p) => p.discountType !== "percent" || p.discountValue <= 100, { message: "percent must be <= 100", path: ["discountValue"] })
  .refine((p) => !p.triggerProductIds.some((id) => p.targetProductIds.includes(id)), { message: "a product cannot be both trigger and target", path: ["targetProductIds"] })
  .refine((p) => !p.startsAt || !p.endsAt || p.startsAt < p.endsAt, { message: "endsAt must be after startsAt", path: ["endsAt"] });
export type PromotionInput = z.infer<typeof PromotionInput>;

// ---------- orders ----------
export const OrderStatusBody = z.object({ status: z.enum(["pending", "awaiting_payment", "paid", "fulfilling", "shipped", "delivered", "cancelled", "refunded"]) });
export const RefundBody = z.object({ amount: z.number().int().min(1), reason: z.string().max(300).optional() });
export const ShipmentBody = z.object({ serviceId: z.string().min(1) });
/** Recipient of a shipment not tied to an order (gift, extra item). */
export const ManualShipmentRecipient = z.object({
  name: z.string().trim().min(1).max(100), surname: z.string().trim().max(100).optional(), phone: z.string().trim().min(5).max(30),
  email: z.string().trim().email().max(200).optional().or(z.literal("").transform(() => undefined)),
  line1: z.string().trim().min(3).max(300), line2: z.string().trim().max(300).optional(),
  city: z.string().trim().min(1).max(100), district: z.string().trim().max(100).optional(), zip: z.string().trim().max(20).optional(),
});
export type ManualShipmentRecipient = z.infer<typeof ManualShipmentRecipient>;
/** Parcel + address for carrier offers. weightKg is the package weight; desi (optional) the volumetric size. */
export const ManualShipmentQuoteBody = z.object({ recipient: ManualShipmentRecipient, weightKg: z.number().min(0.1).max(100), desi: z.number().int().min(0).max(1000).optional() });
export type ManualShipmentQuoteBody = z.infer<typeof ManualShipmentQuoteBody>;
/** Buys a label: serviceId from a quote, `contents` = what is sent (printed on the shipment), customerId/orderId = where the address came from. */
export const ManualShipmentBody = ManualShipmentQuoteBody.extend({
  serviceId: z.string().trim().min(1).max(100), contents: z.string().trim().min(1).max(200), note: z.string().trim().max(500).optional(),
  customerId: z.string().max(100).optional(), orderId: z.string().max(100).optional(),
});
export type ManualShipmentBody = z.infer<typeof ManualShipmentBody>;
/** Shipment `provider` for orders the store hands over itself (no carrier, no tracking number). */
export const HAND_DELIVERY_PROVIDER = "hand";
/** Mark a website order as handed over in person: no carrier, no code. `notify` sends the customer the "delivered" message. */
export const HandDeliveryBody = z.object({ note: z.string().trim().max(300).optional(), notify: z.boolean().default(true) });

// ---------- storefront ----------
/** Browser autofill writes the country NAME ("Türkiye", "Turkey") into the country field: map it to the ISO code. */
export function normalizeCountry(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const t = v.trim();
  const tr = /^(tr|türkiye|turkiye|turkey|türkei|turquie|t[üu]rkiye cumhuriyeti)$/;
  if (tr.test(t.toLowerCase()) || tr.test(t.toLocaleLowerCase("tr-TR"))) return "TR"; // both: "TÜRKİYE" (dotted İ) and "TURKIYE"
  return /^[a-z]{2}$/i.test(t) ? t.toUpperCase() : t;
}
const trimmed = (v: unknown) => (typeof v === "string" ? v.trim() : v);
export const ShippingAddress = z.object({
  name: z.preprocess(trimmed, z.string().min(1).max(100)), surname: z.preprocess(trimmed, z.string().max(100)).optional(), phone: z.preprocess(trimmed, z.string().min(5).max(30)),
  line1: z.preprocess(trimmed, z.string().min(3).max(300)), line2: z.preprocess(trimmed, z.string().max(300)).optional(), city: z.preprocess(trimmed, z.string().min(1).max(100)),
  district: z.preprocess(trimmed, z.string().max(100)).optional(), zip: z.preprocess(trimmed, z.string().max(20)).optional(), country: z.preprocess(normalizeCountry, z.string().length(2)).default("TR"),
  identityNumber: z.string().max(20).optional(), taxId: z.string().max(30).optional(), taxOffice: z.string().max(100).optional(),
  isCompany: z.boolean().optional(),
});
export type ShippingAddress = z.infer<typeof ShippingAddress>;
/** Admin correction of an order's delivery address (before it ships). Other stored fields (tax id, identity number...) are kept. */
export const OrderAddressBody = ShippingAddress.pick({ name: true, surname: true, phone: true, line1: true, line2: true, city: true, district: true, zip: true });
export type OrderAddressBody = z.infer<typeof OrderAddressBody>;
/**
 * Ad click ids and cookies come from third parties (Meta writes _fbc with the full, sometimes very long fbclid). A value that is
 * too long or not a string is DROPPED, never rejected: attribution must not stop a customer from buying.
 */
const attr = (max: number) => z.unknown().transform((v) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : undefined)).optional();
export const Attribution = z.object({
  utm_source: attr(200), utm_medium: attr(200), utm_campaign: attr(200),
  utm_term: attr(200), utm_content: attr(200),
  fbc: attr(1000), fbp: attr(300), fbclid: attr(1000),
  gclid: attr(500), gaClientId: attr(100), visitorId: attr(100),
}).partial();
export type Attribution = z.infer<typeof Attribution>;
export const CartItemBody = z.object({ variantId: z.string().min(1), quantity: z.number().int().min(0).max(99) });
export const CartCouponBody = z.object({ code: z.string().max(40).nullable() });
export const CheckoutBody = z.object({
  cartId: z.string().min(1), email: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.string().email().max(254)), shippingAddress: ShippingAddress, billingAddress: ShippingAddress.optional(),
  consent: z.object({ analytics: z.boolean().default(false), marketing: z.boolean().default(false) }),
  attribution: Attribution.optional().catch(undefined), turnstileToken: z.string().optional(), acceptedTerms: z.literal(true),
});
export type CheckoutBody = z.infer<typeof CheckoutBody>;
export interface CheckoutResponse { orderNumber: string; trackingToken: string; payment: { redirectUrl?: string; htmlContent?: string } }
export const ConsentBody = z.object({ visitorId: z.string().min(1).max(100), analytics: z.boolean(), marketing: z.boolean(), policyVersion: z.string().max(40).optional() });
export const TrackBody = z.object({ event: TrackEvent, consent: ConsentState.partial().optional(), attribution: Attribution.optional() });
export type TrackBody = z.infer<typeof TrackBody>;
