import type { Address } from "../api/types";

const KEY = "os_checkout";
const FIELDS = ["fullName", "phone", "line1", "line2", "city", "district", "postalCode"] as const;
export interface SavedCheckout { email: string; ship: Address; bill: Address; same: boolean }

export const emptyAddr = (): Address => ({ fullName: "", phone: "", line1: "", line2: "", city: "", district: "", postalCode: "", country: "TR" });
/** Only known text fields are taken over; the country always stays the store's own. */
const addressOf = (v: unknown): Address => {
  const a = emptyAddr(); const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  for (const k of FIELDS) if (typeof o[k] === "string") a[k] = (o[k] as string).slice(0, 300);
  return a;
};

/** What the shopper typed last time, kept in this browser only. Consent boxes and payment data are never stored. */
export function readCheckout(): SavedCheckout {
  let o: Record<string, unknown> = {};
  try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}"); if (v && typeof v === "object") o = v as Record<string, unknown>; } catch { /* blocked or damaged: start empty */ }
  return { email: typeof o.email === "string" ? o.email.slice(0, 300) : "", ship: addressOf(o.ship), bill: addressOf(o.bill), same: o.same !== false };
}
export function saveCheckout(v: SavedCheckout) {
  try { localStorage.setItem(KEY, JSON.stringify({ email: v.email, ship: addressOf(v.ship), same: v.same, ...(v.same ? {} : { bill: addressOf(v.bill) }) })); } catch { /* storage blocked or full */ }
}
