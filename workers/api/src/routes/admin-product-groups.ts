import { Hono } from "hono";
import { asc, eq, inArray } from "drizzle-orm";
import { productGroupItems, productGroups, products } from "@openshelf/db";
import { ProductGroupInput } from "@openshelf/shared";
import type { AppEnv, Db } from "../env";
import { ApiError, body, notFound } from "../lib/http";
import { audit } from "../lib/audit";
import { suggestGroups, takenElsewhere } from "../lib/productGroups";
import { requireRole } from "../middleware/auth";

/** Product families ("Ürün aileleri"): colours/models of one design that are separate products. */
export const adminProductGroups = new Hono<AppEnv>();

async function load(db: Db, id?: string) {
  const groups = await db.select().from(productGroups).where(id ? eq(productGroups.id, id) : undefined).orderBy(asc(productGroups.name));
  const items = await db.select().from(productGroupItems).where(id ? eq(productGroupItems.groupId, id) : undefined).orderBy(asc(productGroupItems.position));
  return groups.map((g) => ({
    ...g, titleTr: g.titleTr ?? "", titleEn: g.titleEn ?? "",
    items: items.filter((i) => i.groupId === g.id).map((i) => ({ productId: i.productId, labelTr: i.labelTr ?? "", labelEn: i.labelEn ?? "" })),
  }));
}
async function check(db: Db, b: ProductGroupInput, groupId: string | null) {
  const ids = b.items.map((i) => i.productId);
  const found = new Set((await db.select({ id: products.id }).from(products).where(inArray(products.id, ids))).map((r) => r.id));
  const missing = ids.filter((i) => !found.has(i));
  if (missing.length) throw new ApiError(400, "validation_error", `Unknown product: ${missing.join(", ")}`);
  const taken = await takenElsewhere(db, ids, groupId);
  if (taken.length) throw new ApiError(409, "product_in_other_group", `Already in another family: ${taken.map((x) => `${x.product} (${x.group})`).join(", ")}`);
}
const groupValues = (b: ProductGroupInput) => ({ name: b.name, titleTr: b.titleTr || null, titleEn: b.titleEn || null });
const itemInserts = (db: Db, groupId: string, b: ProductGroupInput) =>
  // one statement per member: D1 allows 100 bound parameters per statement
  b.items.map((i, position) => db.insert(productGroupItems).values({ groupId, productId: i.productId, labelTr: i.labelTr || null, labelEn: i.labelEn || null, position }));

adminProductGroups.get("/product-groups", requireRole("staff"), async (c) => c.json({ items: await load(c.get("db")) }));
adminProductGroups.get("/product-groups/suggestions", requireRole("staff"), async (c) => {
  const db = c.get("db");
  const rows = await db.select({ id: products.id, name: products.nameTr, categoryId: products.categoryId }).from(products)
    .where(eq(products.status, "active")).orderBy(asc(products.nameTr));
  const grouped = new Set((await db.select({ id: productGroupItems.productId }).from(productGroupItems)).map((r) => r.id));
  return c.json({ items: suggestGroups(rows.filter((r) => !grouped.has(r.id))) });
});
adminProductGroups.get("/product-groups/:id", requireRole("staff"), async (c) => {
  const [g] = await load(c.get("db"), c.req.param("id"));
  if (!g) throw notFound("Product group");
  return c.json(g);
});
adminProductGroups.post("/product-groups", requireRole("admin"), async (c) => {
  const b = await body(c, ProductGroupInput); const db = c.get("db");
  await check(db, b, null);
  const id = crypto.randomUUID();
  await db.batch([db.insert(productGroups).values({ id, ...groupValues(b) }), ...itemInserts(db, id, b)]);
  await audit(c, "product_group.create", "product_group", id, { name: b.name, products: b.items.length });
  return c.json((await load(db, id))[0], 201);
});
adminProductGroups.put("/product-groups/:id", requireRole("admin"), async (c) => {
  const id = c.req.param("id"); const b = await body(c, ProductGroupInput); const db = c.get("db");
  if (!(await load(db, id)).length) throw notFound("Product group");
  await check(db, b, id);
  await db.batch([
    db.update(productGroups).set({ ...groupValues(b), updatedAt: new Date() }).where(eq(productGroups.id, id)),
    db.delete(productGroupItems).where(eq(productGroupItems.groupId, id)), ...itemInserts(db, id, b),
  ]);
  await audit(c, "product_group.update", "product_group", id, { name: b.name, products: b.items.length });
  return c.json((await load(db, id))[0]);
});
adminProductGroups.delete("/product-groups/:id", requireRole("admin"), async (c) => {
  const id = c.req.param("id"); const db = c.get("db");
  if (!(await load(db, id)).length) throw notFound("Product group");
  await db.batch([db.delete(productGroupItems).where(eq(productGroupItems.groupId, id)), db.delete(productGroups).where(eq(productGroups.id, id))]);
  await audit(c, "product_group.delete", "product_group", id);
  return c.body(null, 204);
});
