import { env, fetchMock } from "cloudflare:test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { XmlFeedOp, XmlFeedSchema } from "@openshelf/shared";
import { decodeXmlBytes, parseXml, selectItems, selectValue, selectValues } from "../src/lib/xml";
import { applyOps, buildDrafts, inspectXml, parseNumber, slugify, stripHtml } from "../src/lib/xmlFeed";
import { admin, call, ensureOwner, j, type Session } from "./helpers";

// Supplier-style feed: products with nested variants, attributes, CDATA HTML and entities.
const NESTED = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE Urunler [ <!ENTITY x "boom"> ]>
<Urunler>
  <!-- comment -->
  <Urun id="XF-100">
    <UrunAdi>Seramik Kupa &amp; Tabak</UrunAdi>
    <Marka>Nuad</Marka>
    <Kategori>Ev &gt; Mutfak &gt; XF Kupalar</Kategori>
    <Aciklama><![CDATA[<p>El yapımı</p><p>Bulaşık <b>makinesinde</b> yıkanır</p>]]></Aciklama>
    <Resimler><Resim>https://cdn.example.com/a.jpg</Resim><Resim>https://cdn.example.com/b.jpg</Resim></Resimler>
    <Varyantlar>
      <Varyant><StokKodu>XF-100-K</StokKodu><Renk>Kırmızı</Renk><Fiyat>1.299,90</Fiyat><Stok>5</Stok></Varyant>
      <Varyant><StokKodu>XF-100-M</StokKodu><Renk>Mavi</Renk><Fiyat>1.299,90</Fiyat><Stok>0</Stok></Varyant>
    </Varyantlar>
  </Urun>
  <Urun id="XF-200">
    <UrunAdi>Keten Önlük</UrunAdi>
    <Marka>Nuad</Marka>
    <Kategori>XF Tekstil</Kategori>
    <Aciklama>Basit</Aciklama>
    <Resimler/>
    <Varyantlar><Varyant><StokKodu>XF-200</StokKodu><Fiyat>350</Fiyat><Stok>12</Stok></Varyant></Varyantlar>
  </Urun>
  <Urun id="XF-300"><UrunAdi></UrunAdi><Varyantlar><Varyant><StokKodu>XF-300</StokKodu><Fiyat>abc</Fiyat></Varyant></Varyantlar></Urun>
</Urunler>`;

const NESTED_SCHEMA = {
  itemPath: "Urunler/Urun", variantPath: "Varyantlar/Varyant",
  fields: {
    key: { path: "@id" }, nameTr: { path: "UrunAdi" }, brand: { path: "Marka" }, category: { path: "Kategori" },
    descriptionTr: { path: "Aciklama", ops: [{ op: "stripHtml" }] }, images: { path: "Resimler/Resim" },
    sku: { path: "StokKodu" }, price: { path: "Fiyat" }, stock: { path: "Stok" },
  },
  options: [{ name: "Renk", map: { path: "Renk" } }],
};

describe("xml reader", () => {
  it("parses elements, attributes, entities, CDATA and skips the DOCTYPE without expanding it", () => {
    const root = parseXml(NESTED);
    expect(root.name).toBe("Urunler");
    const items = selectItems(root, "Urunler/Urun");
    expect(items).toHaveLength(3);
    expect(selectItems(root, "Urun")).toHaveLength(3);
    expect(selectItems(root, "//Varyant")).toHaveLength(4);
    expect(selectValue(items[0]!, "@id")).toBe("XF-100");
    expect(selectValue(items[0]!, "UrunAdi")).toBe("Seramik Kupa & Tabak");
    expect(selectValue(items[0]!, "Aciklama")).toContain("<p>El yapımı</p>");
    expect(selectValues(items[0]!, "Resimler/Resim")).toEqual(["https://cdn.example.com/a.jpg", "https://cdn.example.com/b.jpg"]);
    expect(selectValue(items[1]!, "Eksik|Marka")).toBe("Nuad");
    expect(selectValue(selectItems(root, "//Varyant")[0]!, "../../UrunAdi")).toBe("Seramik Kupa & Tabak");
  });
  it("reports broken XML with a line number", () => {
    expect(() => parseXml("<a>\n<b></a>")).toThrow(/line 2/);
    expect(() => parseXml("<a><b></b>")).toThrow(/Unclosed <a>/);
    expect(() => parseXml("just text")).toThrow(/No XML element/);
  });
  it("decodes windows-1254 feeds by their declaration", () => {
    const bytes = new Uint8Array([...new TextEncoder().encode('<?xml version="1.0" encoding="windows-1254"?><a>'), 0xfe, 0xf0, 0xfd, ...new TextEncoder().encode("</a>")]);
    expect(parseXml(decodeXmlBytes(bytes)).text).toBe("şğı");
  });
});

describe("value cleaning", () => {
  it("reads Turkish and English number formats", () => {
    expect(parseNumber("1.299,90 TL")).toBe(1299.9);
    expect(parseNumber("1,299.90")).toBe(1299.9);
    expect(parseNumber("199,9")).toBe(199.9);
    expect(parseNumber("1.000.000")).toBe(1000000);
    expect(parseNumber("₺ 45")).toBe(45);
    expect(parseNumber("yok")).toBeNaN();
  });
  it("slugifies Turkish text and strips HTML into paragraphs", () => {
    expect(slugify("Şık Çanta - Güzel Örgü İpli")).toBe("sik-canta-guzel-orgu-ipli");
    expect(stripHtml("<p>Bir</p><p>İki<br>üç &amp; dört</p>")).toBe("Bir\n\nİki\nüç & dört");
  });
  it("applies ops in order (map, multiply, round, split, default)", () => {
    expect(applyOps(["100"], [{ op: "multiply", value: "1.2" }, { op: "round", value: "0" }])).toEqual(["120"]);
    expect(applyOps(["Evet"], [{ op: "map", map: { evet: "active", "*": "draft" } }])).toEqual(["active"]);
    expect(applyOps(["x"], [{ op: "map", map: { evet: "active", "*": "draft" } }])).toEqual(["draft"]);
    expect(applyOps(["a.jpg;b.jpg"], [{ op: "split", value: ";" }, { op: "prefix", value: "https://c/" }])).toEqual(["https://c/a.jpg", "https://c/b.jpg"]);
    expect(applyOps([""], [{ op: "default", value: "18" }])).toEqual(["18"]);
  });
  it("cleans with regular expressions: remove, reorder, extract", () => {
    expect(applyOps(["Kupa (KOD 12) mavi (x)"], [{ op: "regexReplace", value: "\\s*\\(.*?\\)" }])).toEqual(["Kupa mavi"]);
    expect(applyOps(["Kırmızı Kupa"], [{ op: "regexReplace", value: "^(\\p{L}+) (\\p{L}+)$", to: "$2\\n$1" }])).toEqual(["Kupa\nKırmızı"]);
    expect(applyOps(["ABC abc"], [{ op: "regexReplace", value: "abc", to: "x", flags: "i" }])).toEqual(["x x"]);
    const extract = { op: "regexExtract" as const, value: "Beden: (\\S+)" };
    expect(applyOps(["Renk: Mavi Beden: XL", "yok", "Beden: S"], [extract])).toEqual(["XL", "", "S"]);
    expect(applyOps(["yok"], [extract, { op: "default", value: "STD" }])).toEqual(["STD"]);
    expect(applyOps(["a 12 b 34"], [{ op: "regexExtract", value: "\\d+" }])).toEqual(["12"]);
    expect(applyOps(["a"], [{ op: "regexReplace" }, { op: "regexExtract" }])).toEqual(["a"]);
    expect(applyOps(["a_b"], [{ op: "regexReplace", value: "\\_", to: "-" }])).toEqual(["a-b"]); // escape only the classic mode accepts
  });
  it("refuses patterns that are broken or can hang, and keeps ordinary repeated groups", () => {
    const ok = (value: string, flags?: string) => XmlFeedOp.safeParse({ op: "regexReplace", value, flags }).success;
    for (const bad of ["(", "[a", "(a+)+", "^(\\w*)*$", "(?:[a-z]+)+x", "(x|\\p{L}+)*"]) expect(ok(bad), bad).toBe(false);
    for (const good of ["(?:<br>\\s*)+", "(\\d+,)*", "(a+)", "\\(a+\\)+", "(\\(a+)+"]) expect(ok(good), good).toBe(true);
    expect(ok("a", "g")).toBe(false);
    expect(XmlFeedOp.safeParse({ op: "replace", value: "(" }).success).toBe(true); // plain replace is not a pattern
  });
});

describe("drafts", () => {
  it("builds products with nested variants, options, prices in kuruş and problems", () => {
    const { items, drafts } = buildDrafts(parseXml(NESTED), XmlFeedSchema.parse(NESTED_SCHEMA));
    expect(items).toBe(3);
    const [a, b, c] = drafts;
    expect(a).toMatchObject({ key: "XF-100", nameTr: "Seramik Kupa & Tabak", brand: "Nuad", descriptionTr: "El yapımı\n\nBulaşık makinesinde yıkanır", images: ["https://cdn.example.com/a.jpg", "https://cdn.example.com/b.jpg"], problems: [] });
    expect(a!.variants).toEqual([
      expect.objectContaining({ sku: "XF-100-K", price: 129990, stock: 5, options: { Renk: "Kırmızı" } }),
      expect.objectContaining({ sku: "XF-100-M", price: 129990, stock: 0, options: { Renk: "Mavi" } }),
    ]);
    expect(b!.variants[0]).toMatchObject({ sku: "XF-200", price: 35000, stock: 12, options: null });
    expect(c!.problems).toEqual(expect.arrayContaining(["No product name", expect.stringContaining("Price is not a number for XF-300")]));
  });
  it("merges a flat feed by groupBy into one product with several variants", () => {
    const flat = `<root><item><model>M1</model><name>Tişört</name><sku>M1-S</sku><size>S</size><price>100</price></item>
      <item><model>M1</model><name>Tişört</name><sku>M1-M</sku><size>M</size><price>110</price></item>
      <item><model>M2</model><name>Şapka</name><sku>M2</sku><price>50</price></item></root>`;
    const s = XmlFeedSchema.parse({ itemPath: "item", groupBy: { path: "model" }, fields: { nameTr: { path: "name" }, sku: { path: "sku" }, price: { path: "price" }, variantTitle: { path: "size" } } });
    const { drafts } = buildDrafts(parseXml(flat), s);
    expect(drafts.map((d) => [d.key, d.variants.map((v) => `${v.sku}:${v.title}:${v.price}`)])).toEqual([["M1", ["M1-S:S:10000", "M1-M:M:11000"]], ["M2", ["M2:null:5000"]]]);
  });
  it("suggests the item path and common field names", () => {
    const rss = `<rss xmlns:g="http://base.google.com/ns/1.0"><channel><title>Shop</title>
      <item><g:id>A1</g:id><g:title>Lamba</g:title><g:price>99.90 TRY</g:price><g:image_link>https://x.example.com/1.jpg</g:image_link><g:brand>B</g:brand></item>
      <item><g:id>A2</g:id><g:title>Masa</g:title><g:price>500 TRY</g:price><g:image_link>https://x.example.com/2.jpg</g:image_link><g:brand>B</g:brand></item></channel></rss>`;
    const info = inspectXml(parseXml(rss));
    expect(info.itemPath).toBe("rss/channel/item");
    expect(info.itemCount).toBe(2);
    expect(info.suggestion?.fields).toMatchObject({ sku: { path: "g:id" }, nameTr: { path: "g:title" }, price: { path: "g:price" }, brand: { path: "g:brand" }, images: { path: "g:image_link" } });
    const { drafts } = buildDrafts(parseXml(rss), info.suggestion!);
    expect(drafts.map((d) => [d.key, d.nameTr, d.variants[0]!.price])).toEqual([["A1", "Lamba", 9990], ["A2", "Masa", 50000]]);
  });
});

// ---------------------------------------------------------------- HTTP

let owner: Session;
const upload = (s: Session, path: string, xml: string, extra: Record<string, string> = {}) => {
  const form = new FormData(); form.append("file", new File([xml], "feed.xml", { type: "application/xml" }));
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  return call(`/api/admin${path}`, { form, cookie: s.cookie, csrf: s.csrf, ip: s.ip });
};
const runAll = async (id: string) => {
  let r = await j<any>(await admin(owner, `/xml-feeds/${id}/run`, "POST", {}));
  for (let i = 0; r.next != null && i < 50; i++) r = await j<any>(await admin(owner, `/xml-feeds/${id}/run`, "POST", { runId: r.run.runId, offset: r.next }));
  return r.run;
};
const product = async (sku: string) => {
  const row = await env.DB.prepare("SELECT p.id, p.slug, p.name_tr, p.status, p.brand, p.category_id, p.description_tr FROM products p JOIN product_variants v ON v.product_id = p.id WHERE v.sku = ?1").bind(sku).first<any>();
  return row;
};
const variant = (sku: string) => env.DB.prepare(`SELECT v.id, v.options, i.total, (SELECT price FROM channel_prices WHERE variant_id = v.id AND channel = 'website') AS price
  FROM product_variants v LEFT JOIN inventory i ON i.variant_id = v.id WHERE v.sku = ?1`).bind(sku).first<any>();

beforeAll(async () => {
  owner = await ensureOwner();
  await env.DB.prepare("INSERT OR IGNORE INTO categories (id, slug, name_tr) VALUES ('xf-cat','xf-kupalar','XF Kupalar')").run();
});
afterAll(async () => {
  await env.DB.prepare("DELETE FROM xml_feed_links").run();
  await env.DB.prepare("DELETE FROM xml_feeds").run();
});

describe("XML feed API", () => {
  let feedId = "";
  it("previews an uploaded file without writing: structure, suggestion, first products and what would happen", async () => {
    const r = await upload(owner, "/xml-feeds/inspect", NESTED, { schema: JSON.stringify(NESTED_SCHEMA) });
    expect(r.status).toBe(200);
    const b = await j<any>(r);
    expect(b).toMatchObject({ root: "Urunler", itemPath: "Urunler/Urun", itemCount: 3 });
    expect(b.itemFields.map((f: any) => f.path)).toEqual(expect.arrayContaining(["@id", "UrunAdi", "Varyantlar/Varyant/StokKodu"]));
    expect(b.preview).toMatchObject({ items: 3, products: 3, variants: 4, withProblems: 1 });
    expect(b.preview.rows.map((x: any) => x.plan.action)).toEqual(["create", "create", "skip"]);
    expect(await product("XF-100-K")).toBeNull();
  });

  it("creates a feed, stores its file and imports: create, then unchanged on a re-run", async () => {
    const c = await admin(owner, "/xml-feeds", "POST", { name: "Tedarikçi A", schema: { ...NESTED_SCHEMA, settings: { defaultStatus: "active", createCategories: true, missing: "archive" } } });
    expect(c.status).toBe(201);
    feedId = (await j<any>(c)).id;
    expect((await upload(owner, `/xml-feeds/${feedId}/upload`, NESTED)).status).toBe(200);
    const run = await runAll(feedId);
    expect(run).toMatchObject({ state: "done", total: 3, processed: 3, created: 2, updated: 0, skipped: 1 });
    expect(run.errors).toEqual([expect.objectContaining({ key: "XF-300", message: expect.stringContaining("No product name") })]);
    const p = await product("XF-100-K");
    expect(p).toMatchObject({ slug: "seramik-kupa-tabak", name_tr: "Seramik Kupa & Tabak", status: "active", brand: "Nuad", category_id: "xf-cat" });
    expect(await variant("XF-100-K")).toMatchObject({ price: 129990, total: 5, options: JSON.stringify({ Renk: "Kırmızı" }) });
    const imgs = await env.DB.prepare("SELECT url FROM product_images WHERE product_id = ?1 ORDER BY position").bind(p.id).all<any>();
    expect(imgs.results.map((x) => x.url)).toEqual(["https://cdn.example.com/a.jpg", "https://cdn.example.com/b.jpg"]);
    // "XF Tekstil" did not exist: created because createCategories is on
    expect(await env.DB.prepare("SELECT slug FROM categories WHERE name_tr = 'XF Tekstil'").first("slug")).toBe("xf-tekstil");
    const mv = await env.DB.prepare("SELECT ref_id FROM inventory_movements WHERE variant_id = (SELECT id FROM product_variants WHERE sku = 'XF-200')").first("ref_id");
    expect(mv).toBe("XML: Tedarikçi A");
    const again = await runAll(feedId);
    expect(again).toMatchObject({ state: "done", created: 0, updated: 0, unchanged: 2, skipped: 1 });
  });

  it("updates price and stock, keeps a panel-edited name in priceStock mode, archives products gone from the XML", async () => {
    await env.DB.prepare("UPDATE products SET name_tr = 'Elle düzeltilmiş ad' WHERE id = (SELECT product_id FROM product_variants WHERE sku = 'XF-100-K')").run();
    const changed = NESTED.replace(/<Fiyat>1\.299,90<\/Fiyat><Stok>5<\/Stok>/, "<Fiyat>999</Fiyat><Stok>7</Stok>").replace(/<Urun id="XF-200">[\s\S]*?<\/Urun>/, "");
    const f = await j<any>(await admin(owner, `/xml-feeds/${feedId}`));
    expect((await admin(owner, `/xml-feeds/${feedId}`, "PUT", { name: f.name, schema: { ...f.schema, settings: { ...f.schema.settings, updateExisting: "priceStock" } }, autoSync: "daily" })).status).toBe(200);
    await upload(owner, `/xml-feeds/${feedId}/upload`, changed);
    const run = await runAll(feedId);
    expect(run).toMatchObject({ state: "done", updated: 1, missing: 1 });
    expect(await variant("XF-100-K")).toMatchObject({ price: 99900, total: 7 });
    expect(await product("XF-100-K")).toMatchObject({ name_tr: "Elle düzeltilmiş ad" });
    expect(await product("XF-200")).toMatchObject({ status: "archived" });
    const list = await j<any>(await admin(owner, "/xml-feeds"));
    expect(list.items.find((x: any) => x.id === feedId)).toMatchObject({ autoSync: "daily", linkedProducts: 2, uploadName: "feed.xml", lastRun: expect.objectContaining({ state: "done" }) });
    expect(list.items[0]).not.toHaveProperty("uploadXml");
  });

  it("reads a feed from its URL and refuses internal addresses", async () => {
    fetchMock.activate(); fetchMock.disableNetConnect();
    fetchMock.get("https://supplier.example.com").intercept({ path: "/feed.xml?token=abc" })
      .reply(200, `<urunler><urun><kod>XF-URL</kod><ad>URL Ürünü</ad><fiyat>12,5</fiyat></urun></urunler>`, { headers: { "content-type": "application/xml" } });
    const r = await j<any>(await admin(owner, "/xml-feeds/inspect", "POST", { sourceUrl: "https://supplier.example.com/feed.xml?token=abc" }));
    expect(r).toMatchObject({ itemPath: "urunler/urun", itemCount: 1 });
    expect(r.suggestion.fields).toMatchObject({ sku: { path: "kod" }, nameTr: { path: "ad" }, price: { path: "fiyat" } });
    for (const sourceUrl of ["http://127.0.0.1/x.xml", "http://localhost/x.xml", "file:///etc/passwd", "https://user:pw@supplier.example.com/x.xml"]) {
      expect((await admin(owner, "/xml-feeds", "POST", { name: "bad", sourceUrl, schema: NESTED_SCHEMA })).status).toBe(400);
    }
    fetchMock.deactivate();
  });

  it("validates schemas, refuses a second run while one is going, and needs the admin role", async () => {
    expect((await admin(owner, "/xml-feeds", "POST", { name: "x", schema: { fields: {} } })).status).toBe(400);
    const badRegex = { ...NESTED_SCHEMA, fields: { ...NESTED_SCHEMA.fields, nameTr: { path: "UrunAdi", ops: [{ op: "regexReplace", value: "(" }] } } };
    expect((await admin(owner, "/xml-feeds", "POST", { name: "x", schema: badRegex })).status).toBe(400);
    const first = await j<any>(await admin(owner, `/xml-feeds/${feedId}/run`, "POST", {}));
    if (first.next != null) expect((await admin(owner, `/xml-feeds/${feedId}/run`, "POST", {})).status).toBe(409);
    expect((await call("/api/admin/xml-feeds")).status).toBe(401);
  });

  it("deleting a feed keeps its products", async () => {
    expect((await admin(owner, `/xml-feeds/${feedId}`, "DELETE")).status).toBe(200);
    expect(await product("XF-100-K")).not.toBeNull();
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM xml_feed_links WHERE feed_id = ?1").bind(feedId).first("n")).toBe(0);
  });
});
