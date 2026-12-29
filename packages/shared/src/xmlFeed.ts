import { z } from "zod";

/**
 * XML product feeds: a supplier/marketplace XML file (URL or upload) is read with a transform schema that says where each product
 * field lives in the XML and how to clean it. Shared by the API (workers/api/src/lib/xmlFeed.ts) and the admin editor.
 *
 * Paths: "Urun/Fiyat" walks child elements from the context element, "@id" / "Resim/@url" read an attribute, "." is the context
 * element itself, ".." its parent, "//Name" any descendant. "A|B" = first non-empty of A or B (for images: all of them).
 */

/** One cleaning step, applied in order to the value read from the XML. */
export const XML_FEED_OPS = [
  "trim", "lower", "upper", "slugify", "stripHtml", "number", "multiply", "add", "round", "replace", "regexReplace", "regexExtract", "prefix", "suffix", "truncate", "map", "split", "default",
] as const;
export type XmlFeedOpName = (typeof XML_FEED_OPS)[number];
/** Group that is just one repeated atom and is itself repeated, e.g. (a+)+ or (\s*)*: takes exponential time on text that does not match. */
const NESTED_REPEAT = /(?<!\\)\((?:\?:|\?<\w+>)?(?:[^()|]*\|)*(?:\\[pP]\{[^}]*\}|\\.|\[(?:\\.|[^\]\\])*\]|[^()[\]\\|])(?:[+*]|\{\d+,\})\??(?:\|[^()]*)?\)(?:[+*]|\{\d+,\})/;

/**
 * Compiles the pattern of a regexReplace / regexExtract step; throws with a readable message when it cannot be used.
 * Unicode mode (\p{L} = any letter, including ş/ğ/ı) is used when the pattern allows it, else the lenient classic mode.
 */
export function compileFeedRegex(pattern: string, flags = "", global = false): RegExp {
  if (NESTED_REPEAT.test(pattern)) throw new Error("A repeated group inside another repeat, such as (a+)+, can hang the import: write a+ instead");
  const f = flags + (global ? "g" : "");
  try { return new RegExp(pattern, `${f}u`); } catch { return new RegExp(pattern, f); }
}
/** Why a step's pattern cannot be used, or null when it is fine (or the step has no pattern). */
export function feedRegexError(o: { op: string; value?: string; flags?: string }): string | null {
  if ((o.op !== "regexReplace" && o.op !== "regexExtract") || !o.value) return null;
  try { compileFeedRegex(o.value, o.flags); return null; } catch (e) { return e instanceof Error ? e.message : String(e); }
}

export const XmlFeedOp = z.object({
  op: z.enum(XML_FEED_OPS),
  /** multiply/add/round/truncate: a number; replace: text to find; regexReplace/regexExtract: the pattern; prefix/suffix/default: the text; split: the separator */
  value: z.string().max(500).optional(),
  /** replace/regexReplace: the replacement (regexReplace: $1 = first group, $& = whole match, \n = new line) */
  to: z.string().max(500).optional(),
  /** map: XML value -> our value (case-insensitive keys); "*" = any other value */
  map: z.record(z.string().max(200), z.string().max(500)).optional(),
  /** regexReplace/regexExtract: i = ignore case, m = ^ and $ match at every line, s = . also matches line breaks */
  flags: z.string().regex(/^[ims]{0,3}$/).optional(),
}).superRefine((o, ctx) => {
  const message = feedRegexError(o);
  if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["value"], message });
});
export type XmlFeedOp = z.infer<typeof XmlFeedOp>;

/** Where one field comes from: an XML path, a template such as "{Marka} {UrunAdi}", or a fixed value. Then the ops. */
export const XmlFieldMap = z.object({
  path: z.string().max(300).optional(),
  template: z.string().max(1000).optional(),
  value: z.string().max(1000).optional(),
  ops: z.array(XmlFeedOp).max(20).optional(),
});
export type XmlFieldMap = z.infer<typeof XmlFieldMap>;

/** Product-level targets (read from the product element). */
export const XML_PRODUCT_FIELDS = ["key", "slug", "nameTr", "nameEn", "descriptionTr", "descriptionEn", "brand", "category", "status", "taxRate", "seoTitle", "seoDescription", "images"] as const;
/** Variant-level targets (read from the variant element, or the product element when there are no variant elements). */
export const XML_VARIANT_FIELDS = ["sku", "barcode", "variantTitle", "price", "compareAtPrice", "trendyolPrice", "stock", "weightGrams"] as const;
export type XmlProductField = (typeof XML_PRODUCT_FIELDS)[number];
export type XmlVariantField = (typeof XML_VARIANT_FIELDS)[number];
export const XML_REQUIRED_FIELDS = ["nameTr", "sku", "price"] as const;

const fieldsShape = Object.fromEntries([...XML_PRODUCT_FIELDS, ...XML_VARIANT_FIELDS].map((k) => [k, XmlFieldMap.optional()])) as Record<XmlProductField | XmlVariantField, z.ZodOptional<typeof XmlFieldMap>>;

export const XmlFeedSchema = z.object({
  /** Path to the repeating product element, e.g. "Urunler/Urun" or "rss/channel/item" (root name optional) or "//item". */
  itemPath: z.string().min(1).max(300),
  /** Optional path (relative to the product element) of repeating variant elements, e.g. "Varyantlar/Varyant". */
  variantPath: z.string().max(300).optional(),
  /** Optional: product elements with the same value here are merged into one product (each element = one variant). Flat feeds. */
  groupBy: XmlFieldMap.optional(),
  fields: z.object(fieldsShape),
  /** Variant options such as Beden/Renk: name -> where the value is (variant element first). */
  options: z.array(z.object({ name: z.string().min(1).max(50), map: XmlFieldMap })).max(5).default([]),
  settings: z.object({
    /** Prices in the XML are in lira (199,90) or already in kuruş (19990). */
    priceUnit: z.enum(["major", "minor"]).default("major"),
    /** Create products that are not in the store yet. */
    createNew: z.boolean().default(true),
    /** Products already in the store: overwrite every mapped field, only price + stock, or leave them alone. */
    updateExisting: z.enum(["all", "priceStock", "none"]).default("all"),
    /** Products that this feed created/updated before but that are no longer in the XML. */
    missing: z.enum(["keep", "zeroStock", "archive"]).default("keep"),
    /** Status of newly created products when the feed has no status field. */
    defaultStatus: z.enum(["draft", "active"]).default("draft"),
    /** A category value that matches no category: leave the product without one, or create the category. */
    createCategories: z.boolean().default(false),
  }).default({}),
});
export type XmlFeedSchema = z.infer<typeof XmlFeedSchema>;
export type XmlFeedSchemaInput = z.input<typeof XmlFeedSchema>;

export const XML_FEED_SYNC = ["off", "hourly", "daily"] as const;
export const XmlFeedInput = z.object({
  name: z.string().trim().min(1).max(100),
  /** http(s) URL of the XML. Empty = the feed works from an uploaded file. */
  sourceUrl: z.string().trim().max(2000).nullable().optional().transform((v) => v || null),
  schema: XmlFeedSchema,
  autoSync: z.enum(XML_FEED_SYNC).default("off"),
});
export type XmlFeedInput = z.infer<typeof XmlFeedInput>;

export interface XmlFeedRunResult {
  runId: string; state: "running" | "done" | "failed"; trigger: "manual" | "schedule";
  startedAt: string; updatedAt?: string; finishedAt?: string; total: number; processed: number;
  created: number; updated: number; unchanged: number; skipped: number; missing: number;
  errors: { key: string; message: string }[]; error?: string;
}

/** Product built from the XML before it is written (also what the preview shows). Money in minor units. */
export interface XmlFeedDraft {
  key: string; slug: string | null; nameTr: string; nameEn: string | null; descriptionTr: string | null; descriptionEn: string | null;
  brand: string | null; category: string | null; status: string | null; taxRate: number | null; seoTitle: string | null; seoDescription: string | null;
  images: string[];
  variants: {
    sku: string; barcode: string | null; title: string | null; price: number | null; compareAtPrice: number | null; trendyolPrice: number | null;
    stock: number | null; weightGrams: number | null; options: Record<string, string> | null;
  }[];
  /** Problems that stop this product from being written (missing name, bad price…). */
  problems: string[];
}
