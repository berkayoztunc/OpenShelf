# Catalog: products, categories, stock

In this section you will learn how to define everything you sell in your store: adding products and variants, the product address ([slug](term:slug)) and stock code ([SKU](term:sku)), prices and channel prices, stock and stock adjustments, images, categories and discount coupons. In the examples we will set up a product called **Ceramic Vase** with the stock code **VASE-S-CREAM** (small, cream).

The catalog is managed from three screens: **Products**, **Categories** and **Coupons**. All of them are in the **Store** group of the left menu.

## Adding a product {#urun-ekleme}

![Product list](help/en/products-list.png)

The **Products** page shows all products with their status, variant count, price and stock. The **Search** box at the top searches by product name or SKU; you can narrow the list with the **Status** and **Category** filters.

### Creating a new product (step by step) {#yeni-urun-olusturma-adim-adim}

1. Click **Products** in the left menu, then **New product** at the top right.
2. On the **Details** card, enter the **Name** (example: `Ceramic Vase`). The product address (slug) is generated automatically as you type.
3. In **Description**, describe the product: material, dimensions, care information. Customers and search engines read this text.
4. On the **Variants & prices** card, define at least one variant (see below): **Title**, **SKU**, **Website price**, **Initial stock**.
5. Upload photos from the **Images** card and write a description (alt text) for each.
6. On the **Organisation** card, choose the **Status** (Draft / Active / Archived) and the **Category**.
7. On the **Search & social (SEO)** card, look at the search result preview; customise the title and description if you need to.
8. Press **Save** at the top right.

![Product edit page](help/en/product-edit.png)

The **Save** button does not become active until the name, the product address, at least one variant, and a title, SKU and website price for every variant are filled in.

### Field by field {#alan-alan-aciklama}

| Field | What to enter | Example | Watch out for |
|---|---|---|---|
| **Name** (required) | The product name customers see | Ceramic Vase | At most 300 characters. |
| **URL slug** | The short name in the product's web address | `ceramic-vase` | Lowercase letters, digits and hyphens only. For details, see the [section below](/help/catalog#urun-adresi-slug). |
| **Description** | The product pitch | Handmade, 22 cm… | A filled-in description improves how you look in search engines. |
| **Status** | **Draft**: visible only in the admin. **Active**: on sale on the storefront. **Archived**: removed from sale, records are kept | Active | A new product starts as **Draft**. Set it to **Active** when it is ready. |
| **Category** | The category the product belongs to | Vases | May be left empty ("None"). |

> [!TIP]
> Instead of deleting a product that is not ready yet, leave it as **Draft**. Instead of deleting a product you want to stop selling, set it to **Archived**: past orders and invoices are tied to that product and are preserved.

### Common mistakes (adding products) {#sik-yapilan-hatalar-urun-ekleme}

- **Forgetting to set the product to Active:** A draft product does not appear on the storefront.
- **Leaving the price empty:** A variant with no website price cannot be saved.
- **Activating without entering stock:** The product shows as "out of stock" on the storefront and cannot be sold.
- **Publishing without images:** This weakens both sales and how you look in search results.

## Product address (slug) {#urun-adresi-slug}

The **slug** is the short name that appears in a product's web address: the `ceramic-vase` part of `yourstore.com/product/ceramic-vase`. It is generated automatically as you type the product name; Turkish characters are simplified ("Çiçek Saksısı" → `cicek-saksisi`). If you like, you can edit it by hand in the address field on the **Search & social (SEO)** card.

Rules:

- Only lowercase letters (a–z), digits and hyphens (-) may be used.
- Every product's address must be unique; if you use the same address a second time you will get an "already exists" error.
- Keep it short, clear and descriptive (`ceramic-vase`, not `vase-1234`).

### If you change the slug later {#slug-i-sonradan-degistirirseniz}

When you change the address of a live product, a yellow warning appears on screen. The system automatically **permanently redirects** the old address to the new one (a [301 redirect](term:redirect301)). That way customers who shared the old link, and Google, reach the new page; they do not see "page not found". The system keeps redirect chains and loops clean.

> [!WARNING]
> Do not change slugs too often. Even with a redirect, it takes search engines time to recognise the new address, and your ranking may dip temporarily. Addresses in your ad links, QR codes and printed materials also keep pointing to the old address. You can manage redirects in the [SEO section](/help/seo#adres-yonlendirmeleri).

## Variants and stock code {#varyantlar-ve-stok-kodu}

A **product** holds the different **options** (variants) a customer buys. If you sell the Ceramic Vase in small and large sizes and in cream and blue, each combination is a separate variant. Every variant has its own stock, price and stock code. The system always tracks stock and orders **at the variant level**. For more, see the [Variant](term:variant) definition in the glossary.

Even if your product comes in a single version, you still define **one** variant (for example, title: "Standard").

| Field | What to enter | Example | Watch out for |
|---|---|---|---|
| **Title** (required) | A name that tells the variant apart | Small / Cream | Appears to customers and on order lines. |
| **SKU** (required) | A unique stock code that you assign | `VASE-S-CREAM` | Must be different for each variant. If the same SKU is used twice, the save is rejected. |
| **Barcode** | The product's barcode (EAN-13, UPC) | 8691234567890 | **Required** for the Trendyol integration. See [barcode](term:barcode). |
| **Options** | Key=Value pairs, separated by commas | `Color=Cream, Size=S` | The attributes that define the variant. |
| **Website price** (required) | The selling price on the storefront | 349.90 | Interpreted according to the tax-inclusive/exclusive choice in the **General** settings. |
| **Trendyol price** | The price on the marketplace | 379.90 | See [Channel prices](/help/catalog#kanal-fiyatlari). |
| **Initial stock** | The starting stock for a new variant | 12 | Shown only for new variants; afterwards use **Adjust stock**. |

### How do I choose a SKU? {#sku-nasil-secilir}

A [SKU](term:sku) is a product's "ID number" in your inventory. A good SKU is short, readable and never changes:

- `VASE-S-CREAM` = Vase, Small, Cream. `VASE-L-BLUE` = Vase, Large, Blue.
- Use capital letters, digits and hyphens; avoid spaces and Turkish characters.
- Avoid changing a SKU after an order has been placed. Product matching on Trendyol and your invoices rely on this code.

### Adding and removing variants {#varyant-ekleme-ve-cikarma}

- The **Add variant** button opens a new row.
- You can delete a variant that has not been saved yet with **Remove**.
- If you remove a saved variant from the product form, it is not deleted but made **inactive**, because past orders are tied to it.

### Common mistakes (variants) {#sik-yapilan-hatalar-varyantlar}

- **Using the same SKU on two variants.**
- **Writing options in the wrong format:** use the `Color=Cream, Size=S` format.
- **Trying to sell on Trendyol without a barcode:** A variant without a barcode cannot be sent to Trendyol (a "missing barcode" error is recorded).
- **Mixing up tax-inclusive and tax-exclusive:** When entering prices, know your **Settings → General → Prices include tax** choice.

## Stock and the stock ledger {#stok-ve-stok-defteri}

The system keeps three numbers for each variant:

| Concept | Meaning |
|---|---|
| **Total stock** | The number of units physically on the shelf. |
| **Reserved** | Units temporarily held for carts that have gone to payment but whose payment is not yet complete. |
| **Safety stock** | The buffer quantity you keep off sale (**Settings → Checkout**). |

**Sellable stock = total − reserved − safety stock.** Customers see this number on the storefront and can buy up to it. For example, if the total is 5, reserved is 1 and safety stock is 1, at most 3 units can be sold on the storefront.

### How does stock move? {#stok-nasil-hareket-eder}

| Event | Effect on stock |
|---|---|
| Customer goes to payment | Sellable stock drops (reserved goes up). It comes back if the time runs out. |
| Payment succeeds | The reserved units are permanently **deducted from total stock** ("sale"). |
| Time runs out / cancelled before payment | The reserved units are released. Stock does not change (it had not been deducted yet). |
| Cancelling a paid order (before shipping) | The units are **added back** to stock ("return/restore"). |
| Setting an order to **Refunded** | Stock is **not increased automatically**; if the product came back to you, you need to correct the stock by hand. |
| Order from Trendyol | Deducted from total stock ("Trendyol sale"). |
| Trendyol order cancelled or returned | The units are **added back** once ("Trendyol cancel" / "Trendyol return"). |
| Manual adjustment | Changes by the increase/decrease you make. |

> [!NOTE]
> You cannot cancel a shipped order; for a return you use the **Refund** flow. If you want to put the product back on sale after a refund, increase the stock by hand.

### Adjusting stock by hand (step by step) {#stogu-elle-duzeltme-adim-adim}

1. Go to **Products** and open the product.
2. On the **Variants & prices** card, click the **Adjust stock** button next to the variant's **Stock: 12 (1 reserved)** line.
3. In the window that opens, enter `10` for an increase or `-3` for a decrease in the **Change (+/-)** field.
4. Write a short explanation in the **Reason** field ("Count difference", "Broken item", "New goods received").
5. Press **Apply**.

Total stock cannot be reduced below the reserved quantity: you will get a "stock cannot go below the reserved amount" error; try again when the reserved carts have finished. The change cannot be `0` and a reason is required.

### What is the stock ledger? {#stok-defteri-nedir}

Every stock movement (sale, restore, manual adjustment, Trendyol sale, cancel and return, stock taken from Trendyol) is kept in the system as an **unchangeable record**: which variant, how many units, for what reason, and when. This is called the [stock ledger](term:ledger). It exists to answer the question "why is the stock like this?" at stock-count time. Your manual adjustments also appear in the **Audit log** (who, when, why).

**Stock history screen.** Open **Stock history** in the **Catalog** menu (or the **Stock history** link next to a variant's stock on the product page). Each row shows when the change happened, the product and SKU, the change (green `+`, red `−`), the **stock after** the change, the reason and the order behind it (click to open) or the note of a manual change. Filter by product, reason, direction (added / removed) and dates. The tiles above the list add up what came in, what went out and the net change for your filter; with a product picked you also see its stock right now. Reading the **Stock after** column from bottom to top shows how the stock got to today's number.

On the **Dashboard**, the **Low stock** card lists variants whose sellable quantity has dropped to 5 or below. There is also a **Stock drift** card, which shows cases where the reserved quantity does not match the records; if you see such an entry, report it to your support team or developer.

### Common mistakes (stock) {#sik-yapilan-hatalar-stok}

- **Not reflecting the physical count in the system.** Do a monthly count; if there is a difference, correct it with **Adjust stock**, writing the reason.
- **Expecting negative stock, or not:** The system does not allow sales below sellable stock; overselling is prevented.
- **Forgetting to increase stock after a refund.**
- **Managing Trendyol and website stock separately:** Stock should be managed from one place (this system).

## Channel prices {#kanal-fiyatlari}

You can sell the same product at different prices on different sales channels. Each variant has a separate price for each **channel** ([channel price](term:channelprice)). There are currently two channels:

| Channel | Field | What it is for |
|---|---|---|
| Website | **Website price** (required) | The price the customer pays on the storefront |
| Trendyol | **Trendyol price** | The selling price sent to Trendyol (you can set it differently to account for commission) |

If **Trendyol price** is left empty, no Trendyol price is defined for that variant (when you clear the field, the record is deleted too). When you save the product and when you change stock, the system queues a stock/price push to Trendyol in the background (batched once a minute).

> [!WARNING]
> Trendyol prices and stock are sent only when the Trendyol integration is on and the variant has a barcode. In this version there is no "List on Trendyol" switch on the product screen; verify that the push really happened on the **Integration events** screen and in your Trendyol seller panel. For details and warnings, see the [Trendyol](/help/integrations#trendyol) section.

The shipping fee and the free shipping threshold are independent of the channel price; they are set under **Settings → Checkout**.

## Product list and bulk actions {#urun-listesi-ve-toplu-islemler}

The **Products** page shows price and stock in one list and lets you fix most things without opening the product.

- **Columns:** product (image, name, brand, SKU for single-variant products), category, status, channels (Web / Trendyol), number of variants, price, sellable stock, last update. The arrow next to a multi-variant product opens its variants with SKUs and stock.
- **Inline editing:** click a price or a stock number, type the new value and press Enter (Esc cancels). Stock editing changes the **total** and is written to the stock ledger; the sellable stock shown already has reserved units taken off. Editing prices is for admins and the owner only. A strike-through price is kept as long as it stays above the new price.
- **Filters and sorting:** status tabs, category (including Uncategorised), stock (sold out / running low / in stock), channel (on Trendyol / website only), "only products without images". Sort by name, price, stock or last update. Search covers name, brand, SKU and barcode.
- **Bulk actions (admins):** tick rows and the bottom bar offers **status change**, **category assignment** and **percentage price change** (e.g. 10 = +10%, -15 = -15%; applied to the website price and strike-through price of every active variant and pushed to Trendyol automatically). A price change cannot be undone; to revert apply the opposite percentage (rounding may leave small differences).

## Product images {#urun-gorselleri}

From the **Images** card you can add up to 30 photos to your product. The first image is the product's cover photo; it appears first on the storefront and in social sharing. In product lists, shoppers can swipe through the first 6 photos right on the card.

### Adding images {#gorsel-ekleme}

1. Click the **Upload** button and choose a file from your computer (PNG, JPEG, WebP, GIF or AVIF; by default at most 1.5 MB). **Or**
2. In the **Add by URL** field, type an image address starting with `https://…` and press **Add URL**.
3. Fill in the **Alt text: describe the image** field next to each image (see below).
4. Change the order with the **Up** / **Down** buttons; delete with **Remove**.
5. **Save** the product.

### Why does alt text matter? {#alt-metin-neden-onemlidir}

[Alt text](term:alttext) is a written description of an image for visitors who cannot see it (people who use screen readers) and for search engines. The border of an empty field appears yellow. Good alt text is short and concrete: "Cream-coloured ceramic vase, 22 cm tall". Do not write things like "Image1" or "vase vase vase".

### Image tips {#gorsel-ipuclari}

- Use the same aspect ratio across all products (for example, square).
- Keep the background plain and the light good; 3–5 photos showing the product from different angles are ideal.
- Shrink files before uploading. Files over 1.5 MB are rejected.
- Adding an image by URL from someone else's site means the image disappears if that site removes it; upload the file where possible.

### Media library and adding images with an AI

On **Katalog → Medya** you can upload images in bulk: drag files in, pick them or paste from the clipboard (Ctrl/Cmd+V). Choose the type first under "What for?" (product photo, banner, logo…); after upload you get a warning if the size does not fit. In the library you can edit alt text in place, copy an id and delete a file (a deleted file shows as broken wherever it was used; it cannot be recovered).

With an AI connected through MCP just say “add the images I just uploaded to this product”: the file bytes never enter the conversation, so no credits are spent. If the AI has a public link it can pass that directly; if it has a shell it sends the file to `/mcp/upload`. Details: "Uploading images and files" in the MCP document.

## Categories {#kategoriler}

![Categories page](help/en/categories.png)

Categories let you group your products on the storefront (Vases, Plates, Gifts…). A category can sit under another category (a parent category).

### Creating a category {#kategori-olusturma}

1. Click **Categories** in the left menu, then **New category**.
2. Enter the **Name** (example: `Vases`); the category address (slug) is generated automatically.
3. If you like, choose a **Parent** (if you leave it as "None", it becomes a top-level category).
4. Optionally add a **Description** (Turkish/English) and a **Card image**. The card image appears on the card when **Storefront → Home page → Category cards** is set to "With photos" (recommended 1200×900, 4:3).
5. Press **Save**.

The table shows each category's name, address and parent; the **Edit** and **Delete** buttons are at the end of the row.

| Field | What to enter | Watch out for |
|---|---|---|
| **Name** | The category name | At most 200 characters. |
| **Parent** | The category it belongs to | You cannot choose a category as its own parent. |
| **URL slug** | `vases` | The product address rules apply. If you change it, the old address is redirected automatically. |

> [!WARNING]
> When you delete a category, the products in it are not deleted; they become **uncategorised** and no longer appear in that category on the storefront. Move the products to another category before deleting.

## Product families {#urun-aileleri}

If the colours or models of one design are separate products, put them in a **product family**. The product page then shows the other members right under the photo with a thumbnail, short name and price, so shoppers switch colour with one tap.

1. Open **Product families** in the left menu.
2. **Suggested families** lists products whose names start with the same word. Press **Review and add**; nothing changes until you save.
3. To build one yourself, click **New family**, enter a name and add at least 2 (at most 40) products.
4. Under **Short names** enter a label per product, e.g. `Black`. If empty, the product name is shown.
5. Press **Save**.

- A product can be in **one family only**.
- Draft and archived products are not shown on the site. Sold-out ones look faded but can be opened.
- Deleting a family does not delete products, only the links between them.

> For options of the same product, such as size, use [variants](/help/catalog#varyantlar-ve-stok-kodu), not a family.

## Coupons {#kuponlar}

![Coupons page](help/en/coupons.png)

Coupons are discount codes that customers enter in the cart. Shoppers can enter a code in three places: the **cart page**, the slide-out **cart drawer** and the order summary on the **checkout page**. An applied code shows as "Coupon: CODE"; **Remove** next to it takes it off. To advertise a code to everyone, use **Storefront → Announcement bar**.

### Creating a coupon {#kupon-olusturma}

1. Click **Coupons** in the left menu, then **New coupon**.
2. Enter the **Code** (example: `WELCOME10`), or press **Generate** for a random, hard-to-guess code. It is converted to capitals automatically; letters, digits, hyphens and underscores are allowed (2–40 characters).
3. Choose the **Type**: **Percent**, **Fixed amount** or **Free shipping**.
4. Enter the value in the **Percent** or **Amount** field (example: `10` = 10%; for a fixed amount, `50` = ₺50). **Free shipping** has no value field.
5. If you like, enter **Min. subtotal**, **Max uses** and **Expires**.
6. Leave the **Active** switch on and press **Save**.

| Field | Meaning | Example |
|---|---|---|
| **Code** | The code the customer enters | `WELCOME10` |
| **Type** | Percent: a percentage of the cart subtotal. Fixed amount: a flat discount. Free shipping: only the shipping fee is waived | Percent |
| **Percent / Amount** | The discount value; a percentage can be at most 100 | 10 |
| **Min. subtotal** | The minimum subtotal required for the coupon to be valid | 500 |
| **Max uses** | The total number of orders it can be used in (empty = unlimited) | 100 |
| **Expires** | Invalid after this date | 31.12.2026 |
| **Active** | If you turn it off, the coupon stops working but is not deleted | On |

### How does a coupon work? {#kupon-nasil-isler}

- The discount is taken off the **cart subtotal**; it cannot exceed the cart amount. The shipping fee is calculated on the amount after the discount (the free shipping threshold looks at the discounted amount).
- A **Free shipping** coupon leaves product prices untouched; when the code is used, the order's shipping fee becomes 0. Min. subtotal, usage limit and expiry still apply. For this type **Generate** gives a code starting with `KARGO-`.
- When an order is created, the coupon's "used" count goes up. If an unpaid order is cancelled or the reservation time runs out, the use is **given back**.
- **By default, the same e-mail address can use a coupon only once.** A customer who has already used that coupon on a non-cancelled order gets a "This coupon has already been used with this e-mail" warning on the second attempt. (The per-customer limit is a configurable field in the system; it is not editable in this panel at present.)
- When an invalid, expired, fully used or below-minimum coupon is entered, the customer sees a warning stating the reason.

> [!TIP]
> To test a new coupon yourself first, start with a low "Max uses" (for example 1) and a near expiry date; once you see it working, raise the limits.

### Common mistakes (coupons) {#sik-yapilan-hatalar-kuponlar}

- **Entering a percentage over 100%:** The save is rejected.
- **Mixing up fixed amount and percentage:** If you enter `50` and leave the type as **Percent**, you give a 50% discount.
- **Assuming an expired coupon is active:** A coupon past its date does not work, even if it shows as **Active** in the list.
- **Deleting a coupon:** Past orders are preserved, but the code can no longer be used. To pause it temporarily, turn **Active** off.

## Checkout deals {#kasa-onu-firsatlari}

A checkout deal offers other products **at a discount in the same cart** to a customer who buys a product. Example: a customer who buys a bag gets a macramé strap 20% off. No code is needed. When a trigger product is in the cart, a "Checkout deal" box appears on the **cart page**, in the **cart drawer** and on the **checkout page**. The box shows the discounted products with the old price struck through and the deal price; the customer adds one with a single **Add** tap. The discount appears on the cart line and as its own row, with the deal text, in the summary.

### Creating a deal

1. In the left menu click **Checkout deals**, then **New deal**.
2. Enter an **Internal name** (admin only) and the **Customer-facing text**. Example: `Çantanıza makrome askı %20 indirimli`.
3. Under **1. A customer who buys one of these…** search and add the trigger products (e.g. all bags).
4. Under **2. …gets these products at a discount** add the discounted products (e.g. macramé straps). They are shown in this order in the deal box.
5. Pick the **Discount type** and value, optionally a start and end date, and click **Save**.

| Field | Meaning | Example |
|---|---|---|
| **Discount type: Percentage** | A percentage off the discounted product's price | 20% |
| **Amount off per unit** | A fixed amount off each discounted unit | ₺50 |
| **Fixed price** | The discounted product sells at this price | ₺199 |
| **Discounted units per trigger unit** | With 1: 1 bag = 1 discounted strap, 2 bags = 2 discounted straps | 1 |
| **Start / End** | The deal switches itself on and off between these dates | 01.01.2027 – 15.01.2027 |
| **Active** | Turn off to pause the deal without deleting it | On |

### How a deal works

- When several eligible discounted products are in the cart, the **cheapest** one is discounted.
- A product cannot be both a trigger and a discounted product in the same deal. A unit gets at most one deal; when several deals cover the same product, the one higher in the list wins.
- **Deals never combine with discount codes.** If the customer enters a code, the deal discount is not applied to that cart; a note under the code field says how much the deal would save without the code.
- Deals apply to **website orders only**; Trendyol prices and orders are not affected.
- The discount is added to the order's discount total. The basket sent to the payment provider, the invoice and the VAT are all based on the discounted amount. The order detail and printed documents show the deal's name.

### Common mistakes (checkout deals)

- **Adding the same product on both sides:** Saving is refused; trigger and discounted products must be different.
- **Expecting it to work with a coupon:** A cart with a code does not get the deal.
- **Sold-out products:** Discounted products that are out of stock are not shown in the deal box.
