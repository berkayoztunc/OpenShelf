import { env } from "cloudflare:test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, call, ensureOwner, j, type Session } from "./helpers";

let owner: Session;
const add = async (id: string, name: string, status = "active", stock = 5) => {
  await env.DB.prepare("INSERT INTO products (id, slug, name_tr, status, created_at, updated_at) VALUES (?1, ?1, ?2, ?3, unixepoch(), unixepoch())").bind(id, name, status).run();
  await env.DB.prepare("INSERT INTO product_variants (id, product_id, sku, position, active) VALUES (?1, ?2, ?1, 0, 1)").bind(`${id}-v`, id).run();
  await env.DB.prepare("INSERT INTO channel_prices (variant_id, channel, price, currency) VALUES (?1, 'website', 10000, 'TRY')").bind(`${id}-v`).run();
  await env.DB.prepare("INSERT INTO inventory (variant_id, total, reserved, safety_stock) VALUES (?1, ?2, 0, 0)").bind(`${id}-v`, stock).run();
};
const detail = async (slug: string) => j<any>(await call(`/api/store/products/${slug}`));
const item = (productId: string, labelTr = "") => ({ productId, labelTr, labelEn: "" });

beforeAll(async () => {
  owner = await ensureOwner();
  await add("pg-a", "Zumra Siyah"); await add("pg-b", "Zumra Mavi", "active", 0); await add("pg-c", "Zumra Taslak", "draft"); await add("pg-d", "Bambaska");
});
afterAll(async () => {
  for (const sql of [
    "DELETE FROM product_group_items WHERE product_id LIKE 'pg-%'", "DELETE FROM product_groups WHERE name LIKE 'PG %'",
    "DELETE FROM inventory WHERE variant_id LIKE 'pg-%'", "DELETE FROM channel_prices WHERE variant_id LIKE 'pg-%'",
    "DELETE FROM product_variants WHERE id LIKE 'pg-%'", "DELETE FROM products WHERE id LIKE 'pg-%'",
  ]) await env.DB.prepare(sql).run();
});

describe("product families", () => {
  it("suggests active products that share a first word", async () => {
    const { items } = await j<any>(await admin(owner, "/product-groups/suggestions"));
    const s = items.find((x: any) => x.items.some((i: any) => i.productId === "pg-a"));
    expect(s.items.map((i: any) => i.productId).sort()).toEqual(["pg-a", "pg-b"]);
  });
  it("shows active members on every member's page, in order, until the family is deleted", async () => {
    expect((await detail("pg-a")).family ?? null).toBeNull();
    const res = await admin(owner, "/product-groups", "POST", { name: "PG Zumra", items: [item("pg-b", "Mavi"), item("pg-a", "Siyah"), item("pg-c")] });
    expect(res.status).toBe(201); const g = await j<any>(res);
    for (const slug of ["pg-a", "pg-b"]) {
      const f = (await detail(slug)).family;
      expect(f.items.map((i: any) => [i.id, i.label, i.price, i.inStock])).toEqual([["pg-b", "Mavi", 10000, false], ["pg-a", "Siyah", 10000, true]]);
    }
    const clash = await admin(owner, "/product-groups", "POST", { name: "PG Other", items: [item("pg-a"), item("pg-d")] });
    expect(clash.status).toBe(409);
    expect((await admin(owner, `/product-groups/${g.id}`, "PUT", { name: "PG Zumra", items: [item("pg-a"), item("pg-d")] })).status).toBe(200);
    expect((await detail("pg-b")).family ?? null).toBeNull();
    expect((await detail("pg-d")).family.items).toHaveLength(2);
    expect((await admin(owner, `/product-groups/${g.id}`, "DELETE")).status).toBe(204);
    expect((await detail("pg-a")).family ?? null).toBeNull();
  });
  it("refuses fewer than two, duplicate and unknown products", async () => {
    for (const items of [[item("pg-a")], [item("pg-a"), item("pg-a")], [item("pg-a"), item("nope")]])
      expect((await admin(owner, "/product-groups", "POST", { name: "PG Bad", items })).status).toBeGreaterThanOrEqual(400);
  });
});

describe("slider settings", () => {
  // Shared test DB: other files rely on the slider being derived from the old branding fields.
  const reset = () => env.DB.prepare("DELETE FROM store_settings WHERE \"group\" = 'hero'").run();
  beforeAll(reset); afterAll(async () => { await reset(); await admin(owner, "/settings/branding", "PATCH", { bannerMediaIds: [], bannerTitle: "", bannerCtaUrl: "" }); });
  it("old branding banners become slides until the slider is saved; hidden slides stay private", async () => {
    await admin(owner, "/settings/branding", "PATCH", { bannerMediaIds: ["m1", "m2"], bannerTitle: "Eski", bannerCtaUrl: "/products" });
    let c = await j<any>(await call("/api/store/config"));
    expect(c.hero.slides.map((s: any) => [s.imageUrl, s.mobileImageUrl, s.title, s.link])).toEqual([["/media/m1", null, "Eski", "/products"], ["/media/m2", null, "Eski", "/products"]]);
    const { slides } = await j<any>(await admin(owner, "/settings/hero"));
    slides[0].active = false; slides[1] = { ...slides[1], mobileMediaId: "m3", link: "/category/x" };
    expect((await admin(owner, "/settings/hero", "PATCH", { slides })).status).toBe(200);
    c = await j<any>(await call("/api/store/config"));
    expect(c.hero.slides).toHaveLength(1); expect(c.hero.slides[0]).toMatchObject({ imageUrl: "/media/m2", mobileImageUrl: "/media/m3", link: "/category/x" });
    expect(JSON.stringify(c.hero)).not.toContain("m1"); expect(c.branding.bannerUrls).toEqual(["/media/m2"]);
    expect((await admin(owner, "/settings/hero", "PATCH", { slides: [{ mediaId: "m1", link: "javascript:alert(1)" }] })).status).toBe(400);
  });
});

describe("photos in product lists", () => {
  it("lists carry up to 6 photos in order, for swiping on the card", async () => {
    for (let i = 0; i < 8; i++) await env.DB.prepare("INSERT INTO product_images (id, product_id, url, position) VALUES (?1, 'pg-a', ?2, ?3)").bind(`pg-img-${i}`, `https://img.example.com/${i}.jpg`, i).run();
    const p = (await j<any>(await call("/api/store/products?q=Zumra"))).items.find((x: any) => x.id === "pg-a");
    await env.DB.prepare("DELETE FROM product_images WHERE id LIKE 'pg-img-%'").run();
    expect(p.images.map((i: any) => i.url)).toEqual([0, 1, 2, 3, 4, 5].map((i) => `https://img.example.com/${i}.jpg`));
    expect(p.image).toBe("https://img.example.com/0.jpg");
  });
});
