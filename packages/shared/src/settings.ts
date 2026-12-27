import { z } from "zod";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const GeneralSettings = z.object({
  storeName: z.string().min(1).max(80).default("My Store"),
  tagline: z.string().max(160).default(""),
  description: z.string().max(500).default(""),
  contactEmail: z.string().email().optional(),
  contactPhone: z.string().max(30).optional(),
  address: z.string().max(300).optional(),
  taxId: z.string().max(30).optional(),
  currency: z.string().length(3).default("TRY"),
  pricesIncludeTax: z.boolean().default(true),
  defaultTaxRate: z.number().min(0).max(100).default(20),
  defaultLocale: z.enum(["tr", "en"]).default("tr"),
  locales: z.array(z.enum(["tr", "en"])).default(["tr", "en"]),
  timezone: z.string().default("Europe/Istanbul"),
});

export const BrandingSettings = z.object({
  logoMediaId: z.string().nullable().default(null),
  logoDarkMediaId: z.string().nullable().default(null),
  faviconMediaId: z.string().nullable().default(null),
  /** Legacy hero fields: only read to build the `hero` group until it is saved for the first time (see heroFromBranding). */
  bannerMediaIds: z.array(z.string()).max(6).default([]),
  bannerTitle: z.string().max(120).default(""),
  bannerSubtitle: z.string().max(240).default(""),
  bannerCtaLabel: z.string().max(40).default(""),
  bannerCtaUrl: z.string().max(300).default(""),
  primaryColor: hex.default("#3B3F8F"),
  accentColor: hex.default("#E8A33D"),
  social: z.object({
    instagram: z.string().optional(), facebook: z.string().optional(),
    x: z.string().optional(), youtube: z.string().optional(), tiktok: z.string().optional(),
    whatsapp: z.string().optional(), pinterest: z.string().optional(), linkedin: z.string().optional(),
  }).default({}),
});

export const SeoSettings = z.object({
  titleTemplate: z.string().max(120).default("%s | {storeName}"),
  /** Home page <title>/description. Empty = derived from storeName + tagline/description. */
  homeTitle: z.string().max(120).default(""),
  homeDescription: z.string().max(320).default(""),
  defaultOgMediaId: z.string().nullable().default(null),
  robotsIndex: z.boolean().default(true),
  twitterHandle: z.string().regex(/^@?[A-Za-z0-9_]{1,15}$/).optional().or(z.literal("")).default(""),
  googleSiteVerification: z.string().max(120).default(""),
  bingSiteVerification: z.string().max(120).default(""),
  facebookDomainVerification: z.string().max(120).default(""),
  /** Extra Disallow paths for robots.txt (one per entry, must start with /). */
  robotsDisallow: z.array(z.string().regex(/^\//).max(200)).max(30).default([]),
  /** Emit JSON-LD (Organization, WebSite, Product, BreadcrumbList, ItemList). */
  jsonLd: z.boolean().default(true),
});

export const LegalSettings = z.object({
  kvkk: z.string().default(""), distanceSales: z.string().default(""),
  returns: z.string().default(""), cookies: z.string().default(""), privacy: z.string().default(""),
});

export const CheckoutSettings = z.object({
  guestCheckout: z.boolean().default(true),
  reservationMinutes: z.number().int().min(5).max(120).default(15),
  safetyStock: z.number().int().min(0).default(0),
  freeShippingThreshold: z.number().int().min(0).nullable().default(null), // minor units
  flatShippingFee: z.number().int().min(0).default(0),                     // minor units
});

/** Public tracking config (IDs only). Secrets (CAPI token, GA4 api_secret) live in integration_configs. */
export const TrackingSettings = z.object({
  ga4MeasurementId: z.string().regex(/^G-[A-Z0-9]+$/).optional().or(z.literal("")).default(""),
  gtmContainerId: z.string().regex(/^GTM-[A-Z0-9]+$/).optional().or(z.literal("")).default(""),
  metaPixelId: z.string().regex(/^\d{5,20}$/).optional().or(z.literal("")).default(""),
  metaTestEventCode: z.string().max(40).optional().default(""),
  consentRequired: z.boolean().default(true),
});

/** Global switch: swaps every external integration for an offline mock. Owner-only. */
export const SystemSettings = z.object({ mockMode: z.boolean().default(false) });

export const NOTIFICATION_EVENTS = ["order_paid", "order_shipped", "order_delivered", "order_cancelled", "order_refunded", "admin_new_order"] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];
export const NOTIFICATION_CHANNELS = ["sms", "email"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
/** Placeholders allowed in templates. Values are HTML-escaped for email, CR/LF-stripped for subjects. */
export const TEMPLATE_VARS = ["orderNumber", "customerName", "total", "trackingNumber", "trackingUrl", "storeName", "orderUrl"] as const;

const Template = z.object({
  subject: z.string().max(200).default(""),   // email only
  body: z.string().max(2000).default(""),     // SMS text / email body (plain text; HTML is generated)
});
const EventChannels = z.object({ sms: z.boolean().default(false), email: z.boolean().default(true) });

export const NotificationSettings = z.object({
  fromName: z.string().max(80).default(""),
  fromEmail: z.string().email().optional().or(z.literal("")).default(""),
  smsSenderId: z.string().max(11).default(""),            // Netgsm msgheader / Twilio alphanumeric sender
  adminEmail: z.string().email().optional().or(z.literal("")).default(""),  // recipient of admin_new_order
  adminPhone: z.string().regex(/^\+[1-9]\d{7,14}$/).optional().or(z.literal("")).default(""),
  /** SMS is only sent to numbers whose calling-code prefix is listed ("+90", "90" or ISO "TR"). Empty list = block all SMS. */
  smsAllowedCountries: z.array(z.string().trim().min(2).max(6)).max(50).default(["+90"]),
  /** Per-recipient daily caps (rolling 24h, all events) to limit SMS/email abuse and cost. 0 = unlimited. */
  smsDailyCapPerPhone: z.number().int().min(0).max(1000).default(3),
  emailDailyCapPerAddress: z.number().int().min(0).max(1000).default(5),
  events: z.object({
    order_paid: EventChannels.default({}), order_shipped: EventChannels.default({}), order_delivered: EventChannels.default({}),
    order_cancelled: EventChannels.default({}), order_refunded: EventChannels.default({}), admin_new_order: EventChannels.default({}),
  }).default({}),
  templates: z.object({ tr: z.record(z.string(), Template).default({}), en: z.record(z.string(), Template).default({}) }).default({}),
});


/** Storefront top menu. `auto` keeps the default (Products + first 4 top-level categories); otherwise `items` is the menu. */
const menuUrl = z.string().max(300).refine((v) => v === "" || /^\/(?!\/)/.test(v) || /^https:\/\/[^\s]+$/i.test(v), "Use a path starting with / or an https:// address");
export const MenuItem = z.object({
  id: z.string().min(1).max(40),
  type: z.enum(["category", "link"]),
  categoryId: z.string().max(60).nullable().default(null),
  /** Link text. Required for links; for categories it overrides the category name when set. */
  label: z.string().max(40).default(""),
  labelEn: z.string().max(40).default(""),
  url: menuUrl.default(""),
  newTab: z.boolean().default(false),
  /** Categories only: show sub-categories in a dropdown. */
  showChildren: z.boolean().default(true),
}).refine((i) => (i.type === "category" ? !!i.categoryId : !!i.url && !!i.label.trim()), { message: "A category item needs a category; a link needs a label and an address", path: ["label"] });
export const MenuSettings = z.object({
  auto: z.boolean().default(true),
  showProductsLink: z.boolean().default(true),
  items: z.array(MenuItem).max(12).default([]),
});

/** How products are ordered on the storefront (list pages and the home page). */
export const SORT_KEYS = ["featured", "newest", "bestselling", "price_asc", "price_desc", "name"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export const MerchandisingSettings = z.object({
  /** Order used when the customer has not picked one. "featured" = pinned products first, then newest. */
  defaultSort: z.enum(SORT_KEYS).default("newest"),
  /** Product ids pinned to the top for the "featured" order, in this order. */
  pinned: z.array(z.string().min(1).max(60)).max(60).default([]).transform((a) => [...new Set(a)]),
  /** Sold-out products always go last, whatever the order. */
  inStockFirst: z.boolean().default(false),
  /** Look-back window for the "bestselling" order. */
  bestsellerDays: z.number().int().min(7).max(365).default(30),
  /** Product page: show a small "Buy on Trendyol" link under the add-to-cart button for products listed on Trendyol. */
  trendyolLink: z.boolean().default(false),
});

/** Products shown in the home page "featured" section. `auto` = the first `limit` products in the default storefront order. */
export const HomepageSettings = z.object({
  mode: z.enum(["auto", "manual"]).default("auto"),
  /** Manual mode: product ids in display order (all of them are shown). */
  productIds: z.array(z.string().min(1).max(60)).max(24).default([]).transform((a) => [...new Set(a)]),
  /** Auto mode: how many products to show. */
  limit: z.number().int().min(4).max(24).default(8),
  /** Category cards (home page and "other categories"): "plain" = clean text cards (default), "image" = photo cards (category photo, else a product photo). */
  categoryCards: z.enum(["plain", "image"]).default("plain"),
  /** Optional heading overrides for the section (empty = the default text). */
  title: z.string().max(60).default(""),
  titleEn: z.string().max(60).default(""),
});

/** Site-wide link target: a storefront path ("/products?q=x") or an http(s) URL. */
const announcementLink = z.string().trim().max(300).default("")
  .refine((v) => v === "" || (v.startsWith("/") && !v.startsWith("//")) || /^https?:\/\/[^\s]+$/i.test(v), "Link must start with / or http(s)://");
/** ISO date-time (with offset) or null. */
const isoOrNull = z.string().datetime({ offset: true }).nullable().default(null);

/** Announcement bar above the storefront header (e.g. "SEPETTE10 ile %10 indirim"). */
export const AnnouncementSettings = z.object({
  enabled: z.boolean().default(false),
  /** Bar text (Turkish / default locale). */
  text: z.string().trim().max(200).default(""),
  /** English text; empty = the Turkish text is shown in English too. */
  textEn: z.string().trim().max(200).default(""),
  /** Optional: the whole bar links here. */
  link: announcementLink,
  /** "marquee" = scrolling text, "static" = fixed, centred text. */
  style: z.enum(["marquee", "static"]).default("marquee"),
  speed: z.enum(["slow", "normal", "fast"]).default("normal"),
  /** Colours: brand colour, dark, or a soft brand tint. */
  tone: z.enum(["brand", "dark", "soft"]).default("brand"),
  /** Optional window; outside it the bar is hidden. */
  startsAt: isoOrNull,
  endsAt: isoOrNull,
}); // no .refine: the settings PATCH route reads `.shape`. An inverted window simply never shows (see announcementActive).

/** One slide of the home page hero slider. Wide image for tablet/desktop, optional portrait image for phones; the whole slide is a link. */
export const HeroSlide = z.object({
  /** Wide image (16:7, media kind "banner"). */
  mediaId: z.string().min(1).max(60),
  /** Portrait image for phones (4:5, media kind "banner_mobile"); null = the wide image is adapted. */
  mobileMediaId: z.string().max(60).nullable().default(null),
  /** Horizontal focus (0 = left, 100 = right) used when the wide image has to be cropped for phones. */
  focus: z.number().int().min(0).max(100).default(70),
  title: z.string().trim().max(120).default(""), titleEn: z.string().trim().max(120).default(""),
  subtitle: z.string().trim().max(240).default(""), subtitleEn: z.string().trim().max(240).default(""),
  ctaLabel: z.string().trim().max(40).default(""), ctaLabelEn: z.string().trim().max(40).default(""),
  /** Where the slide leads: "/category/slug", "/products", "/products?q=x", "/product/slug" or an http(s) URL. Empty = not clickable. */
  link: announcementLink,
  active: z.boolean().default(true),
});
export const HERO_MAX_SLIDES = 8;
export const HeroSettings = z.object({
  slides: z.array(HeroSlide).max(HERO_MAX_SLIDES).default([]),
  autoplay: z.boolean().default(true),
  /** Seconds each slide stays on screen. */
  intervalSeconds: z.number().int().min(3).max(20).default(6),
});
/** Slides equivalent to the old single-text banner settings, used until the slider is saved for the first time. */
export function heroFromBranding(b: z.infer<typeof BrandingSettings>): z.infer<typeof HeroSettings> {
  const link = announcementLink.safeParse(b.bannerCtaUrl);
  return HeroSettings.parse({
    slides: b.bannerMediaIds.map((mediaId) => ({ mediaId, title: b.bannerTitle, subtitle: b.bannerSubtitle, ctaLabel: b.bannerCtaLabel, link: (link.success && link.data) || "/products" })),
  });
}

/** Reassurance strip above the footer (free shipping, secure payment, returns). */
export const TRUST_ICONS = ["truck", "shield", "return", "support", "lock", "gift", "heart", "spark", "package"] as const;
export type TrustIcon = (typeof TRUST_ICONS)[number];
export const TrustItem = z.object({
  icon: z.enum(TRUST_ICONS).default("spark"),
  title: z.string().trim().min(1).max(60), titleEn: z.string().trim().max(60).default(""),
  text: z.string().trim().max(120).default(""), textEn: z.string().trim().max(120).default(""),
});
export const FooterSettings = z.object({
  /** Show the strip above the footer on every page. */
  showTrust: z.boolean().default(true),
  /** Own cards; empty = the three built-in ones (shipping threshold, secure payment, returns). */
  trustItems: z.array(TrustItem).max(4).default([]),
  /** Show social media logos in the footer (addresses: branding.social). */
  showSocial: z.boolean().default(true),
});

export const SOCIAL_NETWORKS = ["instagram", "facebook", "tiktok", "youtube", "x", "pinterest", "whatsapp", "linkedin"] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];
/** Safe link of a social profile: only http(s) addresses are used (a missing scheme is added), anything else gives null. */
export function socialUrl(v: string | null | undefined): string | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  if (/^https?:\/\/[^\s]+$/i.test(s)) return s;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+\/[^\s]*$/i.test(s) ? `https://${s}` : null;
}

/** Whether the bar should show at `now` (enabled, has text, inside its window). */
export function announcementActive(a: z.infer<typeof AnnouncementSettings>, now = Date.now()) {
  if (!a.enabled || !a.text.trim()) return false;
  if (a.startsAt && now < Date.parse(a.startsAt)) return false;
  if (a.endsAt && now >= Date.parse(a.endsAt)) return false;
  return true;
}

/** Site-entry popups (Ayarlar > Giriş pop-up'ı). Today: the age-verification (+18) gate shown before the store opens. */
export const PopupSettings = z.object({
  /** Age gate on: every visitor must confirm their age before browsing. */
  ageGate: z.boolean().default(false),
  /** Minimum age the visitor confirms (shown in the default texts as "{age}+"). */
  minAge: z.number().int().min(13).max(25).default(18),
  /** Optional heading / body overrides; empty = the built-in text for the visitor's language. */
  title: z.string().trim().max(80).default(""),
  titleEn: z.string().trim().max(80).default(""),
  message: z.string().trim().max(400).default(""),
  messageEn: z.string().trim().max(400).default(""),
  /** Where "I am under {age}" sends the visitor; empty = google.com. */
  exitUrl: z.string().trim().max(300).default("")
    .refine((v) => v === "" || /^https?:\/\/[^\s]+$/i.test(v), "Link must start with http(s)://"),
  /** Days the answer is remembered in the browser (0 = ask again every visit/session). */
  rememberDays: z.number().int().min(0).max(365).default(30),
});

export const SETTING_GROUPS = {
  general: GeneralSettings, branding: BrandingSettings, seo: SeoSettings,
  legal: LegalSettings, checkout: CheckoutSettings, tracking: TrackingSettings,
  system: SystemSettings, notifications: NotificationSettings, menu: MenuSettings, merchandising: MerchandisingSettings, homepage: HomepageSettings,
  announcement: AnnouncementSettings, popup: PopupSettings, hero: HeroSettings, footer: FooterSettings,
} as const;
export type SettingGroup = keyof typeof SETTING_GROUPS;
export type SettingsOf<G extends SettingGroup> = z.infer<(typeof SETTING_GROUPS)[G]>;

/** Subset safe to expose to storefront. */
export const PUBLIC_GROUPS: SettingGroup[] = ["general", "branding", "seo", "checkout", "tracking", "menu", "merchandising", "homepage", "announcement", "popup", "hero", "footer"];
