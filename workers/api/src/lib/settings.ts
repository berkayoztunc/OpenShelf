import { and, eq, inArray } from "drizzle-orm";
import { integrationConfigs, storeSettings } from "@openshelf/db";
import { SETTING_GROUPS, announcementActive, heroFromBranding, type SettingGroup, type SettingsOf } from "@openshelf/shared";
import type { Db } from "../env";
import { PAYMENT_PROVIDER_IDS } from "../integrations/registry";

const TTL_MS = 30_000;
const cache = new Map<SettingGroup, { at: number; value: unknown }>();
export const clearSettingsCache = () => cache.clear();

export async function getSettings<G extends SettingGroup>(db: Db, group: G): Promise<SettingsOf<G>> {
  // `system` (mockMode) is never cached: it gates real-money vs mock behaviour and must flip instantly on every isolate.
  const hit = group === "system" ? undefined : cache.get(group);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as SettingsOf<G>;
  const [row] = await db.select().from(storeSettings).where(eq(storeSettings.group, group)).limit(1);
  const schema = SETTING_GROUPS[group] as unknown as { parse(v: unknown): SettingsOf<G> };
  let parsed = schema.parse(row?.value ?? {}); // defaults fill gaps
  // The slider replaced the banner fields of `branding`: until it is saved once, it mirrors them.
  if (group === "hero" && !row) parsed = heroFromBranding(await getSettings(db, "branding")) as SettingsOf<G>;
  if (group !== "system") cache.set(group, { at: Date.now(), value: parsed });
  return parsed;
}
export async function getAllSettings(db: Db) {
  const out: Record<string, unknown> = {};
  for (const g of Object.keys(SETTING_GROUPS) as SettingGroup[]) out[g] = await getSettings(db, g);
  return out as { [G in SettingGroup]: SettingsOf<G> };
}
export async function saveSettings<G extends SettingGroup>(db: Db, group: G, value: SettingsOf<G>, adminId: string | null) {
  await db.insert(storeSettings).values({ group, value, updatedBy: adminId, updatedAt: new Date() })
    .onConflictDoUpdate({ target: storeSettings.group, set: { value, updatedBy: adminId, updatedAt: new Date() } });
  cache.delete(group);
  if (group === "branding") cache.delete("hero"); // may be derived from it
  if (group === "system") clearSettingsCache();
}

const mediaUrl = (id: string | null | undefined) => (id ? `/media/${id}` : null);
export const LEGAL_TITLES: Record<string, string> = { kvkk: "KVKK Aydınlatma Metni", distanceSales: "Mesafeli Satış Sözleşmesi", returns: "İade ve Cayma Koşulları", cookies: "Çerez Politikası", privacy: "Gizlilik Politikası" };

/** Public subset for /api/store/config. No secrets; media ids resolved to URLs. */
export async function publicConfig(db: Db) {
  const s = await getAllSettings(db);
  // Which card payment provider checkout uses (only one can be enabled): the storefront shows its marks. Mock mode pays through the
  // first provider's mock, as activePaymentProvider does.
  const [pay] = await db.select({ p: integrationConfigs.provider }).from(integrationConfigs)
    .where(and(inArray(integrationConfigs.provider, PAYMENT_PROVIDER_IDS), eq(integrationConfigs.enabled, true))).limit(1);
  const paymentProvider = s.system.mockMode === true ? PAYMENT_PROVIDER_IDS[0]! : (pay?.p ?? null);
  const { tracking } = s;
  const slides = s.hero.slides.filter((x) => x.active).map(({ mediaId, mobileMediaId, active: _active, ...x }) => ({ ...x, imageUrl: `/media/${mediaId}`, mobileImageUrl: mediaUrl(mobileMediaId) }));
  const legal: Record<string, string> = {};
  for (const [k, title] of Object.entries(LEGAL_TITLES)) if ((s.legal as Record<string, string>)[k]?.trim()) legal[k] = title;
  return {
    general: s.general,
    branding: {
      ...s.branding,
      logoUrl: mediaUrl(s.branding.logoMediaId), logoDarkUrl: mediaUrl(s.branding.logoDarkMediaId),
      faviconUrl: mediaUrl(s.branding.faviconMediaId), bannerUrls: slides.map((x) => x.imageUrl), // read by storefront bundles cached before the slider settings existed
    },
    seo: { ...s.seo, defaultOgUrl: mediaUrl(s.seo.defaultOgMediaId) },
    checkout: { guestCheckout: s.checkout.guestCheckout, freeShippingThreshold: s.checkout.freeShippingThreshold, flatShippingFee: s.checkout.flatShippingFee },
    tracking: { ga4MeasurementId: tracking.ga4MeasurementId, gtmContainerId: tracking.gtmContainerId, metaPixelId: tracking.metaPixelId, consentRequired: tracking.consentRequired },
    legal,
    hero: { slides, autoplay: s.hero.autoplay, intervalSeconds: s.hero.intervalSeconds },
    footer: s.footer,
    menu: s.menu,
    homepage: s.homepage,
    // Only a live bar is published; the window still travels so long-open tabs can hide it at endsAt.
    announcement: announcementActive(s.announcement) ? s.announcement : null,
    // Only an enabled gate is published (null = no entry popup).
    popup: s.popup.ageGate ? s.popup : null,
    merchandising: { defaultSort: s.merchandising.defaultSort, pinnedCount: s.merchandising.pinned.length, trendyolLink: s.merchandising.trendyolLink },
    locales: { default: s.general.defaultLocale, available: s.general.locales },
    mockMode: s.system.mockMode === true,
    paymentProvider,
  };
}
