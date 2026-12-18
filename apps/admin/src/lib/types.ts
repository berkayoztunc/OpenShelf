import type { OrderStatus, OrderSource } from "@openshelf/shared";

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }
export interface Admin { id: string; email: string; name: string; role: "owner" | "admin" | "staff"; totpEnabled: boolean; mfaEnrollmentRequired?: boolean }

export interface Category {
  id: string; name: string; slug: string; parentId?: string | null; position?: number;
  description?: string; descriptionEn?: string; /** media id of the category card photo */ imageMediaId?: string | null;
  seoTitle?: string; seoDescription?: string; seoOgImageUrl?: string; seoNoindex?: boolean;
}
export interface Variant {
  id?: string; sku: string; barcode?: string | null; title: string;
  options?: Record<string, string>;
  prices: { website: number; trendyol?: number | null }; compareAtPrice?: number | null;
  stock?: { total: number; reserved: number };
}
export interface ProductImage { id?: string; url?: string; mediaId?: string; alt?: string; position?: number }
export interface Product {
  id: string; name: string; slug: string; description?: string;
  status: "draft" | "active" | "archived"; categoryId?: string | null;
  /** list-only extras: brand, category name, mapped to Trendyol, last update (ISO) */
  brand?: string; categoryName?: string; onTrendyol?: boolean; updatedAt?: string;
  variants: Variant[]; images: ProductImage[];
  seoTitle?: string; seoDescription?: string; seoOgMediaId?: string | null; seoOgImageUrl?: string; seoNoindex?: boolean; seoCanonical?: string;
  /** KDV % of the product; null = store default */
  taxRate?: number | null;
}
export interface OrderRow {
  id: string; number: string; status: OrderStatus; source: OrderSource; total: number; currency: string; email?: string; customerName?: string; createdAt: string; isMock?: boolean;
  city?: string; district?: string; phone?: string;
  /** Total quantity and the first few lines, for the list "Items" column. */
  itemCount?: number; lineCount?: number; lines?: { name: string; sku?: string; quantity: number }[];
  /** Latest payment / shipment / invoice, `null` when none exists yet (process tracking). */
  payment?: { status: string; provider: string } | null;
  shipment?: { status: string; provider?: string; carrier?: string; trackingNumber?: string; trackingUrl?: string } | null;
  invoice?: { status: string; number?: string } | null;
}
export interface OrderDetail extends OrderRow {
  /** cart promotions ("kasa önü fırsatı") applied at checkout; amounts are part of the order discount */
  promotions?: { id: string; label: string; amount: number }[];
  couponCode?: string | null; discountTotal?: number;
  /** imageUrl: the product's first photo (null when the line is not linked to a catalogue product or it has no photo). */
  items: { id: string; title: string; sku?: string; quantity: number; unitPrice: number; total: number; productId?: string | null; imageUrl?: string | null }[];
  payments: { id: string; provider: string; status: string; amount: number; createdAt?: string; isMock?: boolean }[];
  shipments: { id: string; provider?: string; carrier?: string; trackingNumber?: string; status: string; labelUrl?: string; trackingUrl?: string; createdAt?: string }[];
  invoices: { id: string; type: string; number?: string; status: string; url?: string; createdAt?: string; /** manual invoice linked to the order */ manual?: boolean }[];
  events: { id: string; type: string; detail?: string; createdAt: string }[];
  shippingAddress?: Record<string, string>;
}
export interface Customer { id: string; email: string; name?: string; phone?: string; ordersCount?: number; totalSpent?: number; createdAt?: string; anonymizedAt?: string | null }
export interface Coupon { id: string; code: string; type: "percent" | "fixed" | "free_shipping"; value: number; minSubtotal?: number | null; maxUses?: number | null; usedCount?: number; expiresAt?: string | null; active: boolean }

export interface FieldDef {
  key: string; label: string; type?: "text" | "url" | "number" | "boolean" | "select" | "password";
  required?: boolean; placeholder?: string; help?: string; options?: (string | { value: string; label: string })[];
}
export interface Integration {
  provider: string; name: string; description?: string; enabled: boolean;
  configPublic: Record<string, unknown>;
  secretsSet: Record<string, boolean>; secretsMasked: Record<string, string>;
  health: { ok: boolean; detail?: string; at?: string } | null;
  publicFields: FieldDef[]; secretFields: FieldDef[];
  docsUrl?: string; mock?: boolean; available?: boolean;
}
export interface MarketingEvent { id: string; eventName: string; eventId: string; destination?: string; status?: string; createdAt?: string }
export interface IntegrationEvent { id: string; provider: string; kind?: string; status?: string; message?: string; createdAt?: string }
export interface OutboxJob { id: string; kind: string; status: string; attempts: number; lastError?: string | null; nextRunAt?: string | null; createdAt?: string }
export interface AuditLog { id: string; actor?: string; action: string; entity?: string; entityId?: string; createdAt: string; detail?: unknown }
export interface AdminUser { id: string; email: string; name: string; role: "owner" | "admin" | "staff"; totpEnabled?: boolean; disabled?: boolean; createdAt?: string }
