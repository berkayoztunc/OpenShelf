import { briefMarkdown, buildEditBrief, isCategory, isGoal, type EditCategory, type EditGoal } from "./imageEdit";

/** Static knowledge the AI client reads once: how OpenShelf works, so tool use is correct without trial and error. */
export const GUIDE_URI = "openshelf://guide";
/** Admin user-guide chapters are served as resources `openshelf://help/<topic>` and through the help_* tools. */
export const HELP_URI = "openshelf://help/";

export const GUIDE = `# OpenShelf store management guide

You manage an e-commerce store (Turkish market) through these tools. Everything goes through the real admin API: the same validation, permissions and audit log apply.

## Conventions
- **Money is in minor units** (kuruş): 1999 = 19.99 TRY. Never send decimals.
- Customer-facing language is Turkish (tr) with English (en) alternatives. Currency is TRY.
- Lists are paged: page (from 1), pageSize (max 100). Look at "total" in the result.
- Ids are opaque strings; get them from list_* tools. Never invent ids.
- Tool results are JSON. A failed call returns the API error code and message: read it and correct the input.

## Safety model
- Your token has a level: read (look only), write (create/edit, reversible), full (also money, customer messages, deletion).
- Tools marked destructive need confirm: true. Without it they only describe what would happen. Ask the human before confirming anything that spends money, messages customers or deletes data.
- Never reveal personal data (names, phones, e-mails, addresses) beyond what the question needs.

## Domain rules
- **Orders**: statuses pending → awaiting_payment → paid → fulfilling → shipped → delivered; cancelled/refunded are terminal-ish. paid/refunded are set by payment flows, not by update_order_status. Abandoned checkouts (cancelled, unpaid website orders) can be deleted with delete_order / delete_cancelled_orders; a cancelled order the provider reports as paid is refused (use recheck_order_payment).
- **Channels** (orders.source): "website" orders are shipped via Geliver and invoiced via the e-invoice provider (create_shipment / create_invoice). "trendyol" orders are shipped and invoiced BY Trendyol; OpenShelf only mirrors them (cargo info appears on the order) and prints a shipping slip. Shipping/invoice tools reject Trendyol orders with channel_managed.
- **Stock**: OpenShelf is always the source of truth. Changing stock (adjust_stock) is pushed to Trendyol automatically; Trendyol never overwrites local stock. A Trendyol sale takes stock; a cancelled or returned Trendyol order puts it back once. Every 15 minutes stock and locally managed Trendyol prices that differ from what Trendyol last accepted are sent again. To see why a stock number is what it is, use list_stock_movements (filter by productId).
- **Products**: draft products are invisible on the storefront; archived are hidden. A product has variants (sku, barcode, per-channel prices website/trendyol, stock).
- **Marketing**: campaigns and any bulk message only reach customers whose latest consent is "marketing: yes". Unsubscribe links are added automatically and honoured immediately. Workflow: create_campaign (draft) → campaign_audience → preview_campaign → test_campaign → ask the human → send_campaign → poll get_campaign.
- **Settings**: use the typed patch tools (update_store_profile for the store name/contact/tax, update_seo_settings, update_branding, update_legal_pages, update_checkout_settings, update_tracking_settings, update_notification_settings): send ONLY the fields to change, nested objects merge. update_settings replaces a whole group (avoid). Read with get_settings_group.
- **SEO**: start with seo_audit (site-wide + per-product gaps), fix per item with update_product_seo / update_category_seo (title ≤70 ideally 50-60 chars, description ≤320 ideally 120-160) and site-wide with update_seo_settings / update_store_profile, then verify with seo_preview. Social images: 1200×630 (get_image_specs). robotsIndex=false hides the whole store from search engines.
- **Images / files**: call get_image_specs for sizes before generating (product 1600×2000 4:5, home banner 2400×1050 16:7 with the subject vertically centred (wide monitors crop a little at top and bottom; phones show the whole image), social 1200×630, logo 600×144 transparent, favicon 512×512; no text baked into photos). To GET a file into the store call upload_help once and pick the cheapest way that fits what you HAVE: (1) a public https link (also Google Drive / Dropbox share links) → add_product_images / set_store_image with 'url' (imports AND attaches in one call; upload_media_from_url takes up to 10 links); (2) image files the person attached to the chat in ChatGPT → import_attached_files (pass productId to attach in the same call); (3) image files inside your own code sandbox (generated or uploaded by the person) but no MCP token → FIRST run the preflight from upload_help (curl <store>/health must print 200, many sandboxes cannot reach the store: a "Could not resolve host" error means the sandbox network is restricted, nothing the server can fix); if it passes use create_upload_link (count = number of images) then curl -X PUT with the X-Upload-Ticket header, then attach the returned media ids; if it fails stop at once, use the tellTheHuman text (allow the store domain in the app's network settings, or drop the files in Katalog → Medya) and never offer import_attached_files outside ChatGPT; (4) a shell where you hold the token → curl to /mcp/upload with Authorization: Bearer; (5) nothing of the above → ask the human to drop the files in the admin panel (Katalog → Medya), then list_media and attach the ids. NEVER paste real image bytes as base64: chat clients truncate it, and upload_media refuses anything over ~20 KB without reading it. NEVER use update_product just to add images (it needs the whole product): use add_product_images. Read the 'warnings' of every import (wrong ratio / too small → regenerate). list_media shows the newest uploads (limit), update_media_alt sets an image's alt text (describe the picture: accessibility and SEO). **Editing existing photos** (new background, retouch, resize): ALWAYS call get_image_edit_kit first (or use the edit_product_images / image_edit_rules prompts) and follow it: the product must stay identical (mask it, edit only the background), resizing to 1600×2000 is done in code, never by the image model, results are checked with its QA checklist and shown to the human before upload. **Trendyol photos**: products imported from Trendyol keep their photos on Trendyol's CDN, which AI sandboxes usually cannot download from. To LOOK at one call view_image (the picture comes through this MCP connection). To USE one in a design, page or message put its proxyUrl (a public link on the store's own domain, cached) in the img tag; never try to download the CDN address.
- **Cart promotions (Kasa önü fırsatları)**: "buy X, get Y cheaper" without a code: create_promotion with triggerProductIds (e.g. bags) and targetProductIds (e.g. macramé straps), discountType percent/fixed/fixed_price. Shoppers see the unlocked offers in the cart with an add button; the cheapest eligible unit is discounted, perTrigger units per trigger unit. Website only; a valid coupon switches promotions off for that cart (they never stack), and the cart tells the shopper how much the promotion would have saved.
- **Announcement bar (Duyuru barı)**: update_announcement sets the strip above the header on every storefront page (text/textEn, optional link, marquee or static, tone, optional startsAt/endsAt window so it switches itself off). Use it to advertise a coupon code, e.g. "SEPETTE10 koduyla sepette %10 indirim" until 31 Dec.
- **Entry popup / age gate (Giriş pop-up'ı, +18)**: update_popup with ageGate true makes every visitor confirm they are over minAge (default 18) before browsing; 'No' leaves the site. Off by default; texts, exit address and how long the answer is remembered are configurable.
- **Storefront (Vitrin)**: the top menu is update_menu (auto, or manual items: categories with optional dropdown of sub-categories and custom links, max 12), the order of products is update_merchandising (defaultSort featured/newest/bestselling/price_asc/price_desc/name, pinned product ids, inStockFirst to push sold-out items last) and the products shown on the home page are update_homepage (mode auto with a limit, or manual with an ordered productIds list, optional section title) and, in the same group, categoryCards ('plain' default or 'image' = category cards use the category photo, uploaded as media kind=category and attached with update_category imageMediaId). Read the current value first (get_settings_group menu / merchandising / homepage), tell the human your plan, then save. Changes appear on the storefront within about a minute. To choose what to feature use list_products with sort=sold (best sellers) and stock=in.
- **Reporting**: store_insights (days 7, 30 or 90) gives revenue, orders, average order value, units and new customers against the previous period, a per-day series, website vs Trendyol split, top products and cities and the work queue (orders to ship, awaiting payment, missing invoices, failed jobs, sold-out and low stock, products without images). store_overview is the quick view of today and orders by status.
- **Orders list**: list_orders filters by status (comma list allowed), source, payment (succeeded/pending/failed/refunded/none), shipping (created/in_transit/delivered/returned/cancelled/none), invoice (issued/.../none), from/to dates and minTotal/maxTotal, and searches order number, customer name/e-mail/phone/city, product name/SKU and tracking number. payment=succeeded&shipping=none finds orders waiting to ship. Each row already carries payment, shipment and invoice state.
- **Products in bulk**: change one price with update_variant_price, and status, category or a percentage price change (up to 100 products) with bulk_update_products. Never resend a whole product (update_product) for these. list_products filters by stock, image=none, channel and sorts by price, stock, updated or sold.
- **XML product feeds**: supplier XML files come in through XML feeds (list_xml_feeds). To set one up: inspect_xml_feed with the sourceUrl (it guesses the product element and fields), adjust the schema and preview it with inspect_xml_feed { sourceUrl, schema } until no product has problems, show the human the preview, then create_xml_feed and run_xml_feed (repeat with runId/offset while next != null). New products default to draft. Products are matched by the feed's key, then SKU, then slug; updateExisting=priceStock keeps everything edited in the panel.
- **Help**: when you do not know how a feature works, what a setting does or what a status means, look it up in the store's own user guide instead of guessing: help_search (find the section), then help_read topic=... section=... (or the resources openshelf://help/<topic>); help_topics lists the chapters. The guide is available in Turkish and English (lang).
- **Match Trendyol listings to local variants**: trendyol_match_suggestions (reads only) lists suggestions (barcode first, then stock code = SKU), conflicts and stale mappings; link confirmed ones with the Trendyol mappings endpoint.
- **Put a product on Trendyol**: sync only updates products that already exist there. To create one: trendyol_prepare_product productId=... (reads only) returns what would be sent plus \`unresolved\` (brand, leaf category, required attributes it could not decide safely, each with suggestions or the first 50 option names) and \`problems\`. Resolve them with trendyol_find (kind brand/category/attributes/attributeValue) and pass the answers as \`overrides\` (brandId, categoryId, attrs {attributeId:{ids|custom}}, variantAttrs {variantId:{attributeId:{ids|custom}}}, variants[], title, description...), then call it again until ready=true. Show the user brand, category, title, variants with price/stock and the attribute choices, ask whether they agree, and only then call trendyol_create_product with the same overrides (confirm=true): in production that is a REAL write to the Trendyol seller account. Only leaf categories take products; never invent ids, take them from trendyol_find or the suggestions. Afterwards the variants show as awaiting approval; Trendyol approves later and stock/price sync then starts by itself.
- **Mock mode**: when enabled nothing real is sent/charged (check mock_status). Results are labelled mock.
- **Problems**: look at list_integration_events and list_outbox_jobs (retry with retry_outbox_job), trendyol_health for marketplace sync.
`;

export interface PromptArg { name: string; description: string; required?: boolean }
export interface PromptDef { name: string; description: string; text: string; arguments?: PromptArg[]; render?: (args: Record<string, string>) => string }

const CAT_HELP = "auto | bag | apparel | shoes | jewelry | accessory | home | other (default auto)";
const GOAL_HELP = "white_background | light_grey_background | lifestyle | cleanup | resize_only (default white_background)";
const pickCat = (v?: string): EditCategory | null => (isCategory(v) ? v : null);
const pickGoal = (v?: string): EditGoal => (isGoal(v) ? v : "white_background");

/** MCP-only image editing prompts (intentionally not in the user guide). */
const IMAGE_EDIT_PROMPTS: PromptDef[] = [
  {
    name: "edit_product_images",
    description: "Edit a product's existing photos with AI (new background, retouch, 1600×2000) WITHOUT changing the product",
    arguments: [
      { name: "productId", description: "product id (ask me if empty)" },
      { name: "category", description: CAT_HELP }, { name: "goal", description: GOAL_HELP },
      { name: "background", description: "optional background wish, e.g. 'warm beige linen'" },
    ],
    text: "",
    render: (a) => {
      const args = [a.productId ? `productId=${a.productId}` : "productId=<ask me which product>", `category=${pickCat(a.category) ?? "auto"}`, `goal=${pickGoal(a.goal)}`, a.background ? `background="${a.background}"` : ""].filter(Boolean).join(" ");
      return [
        `Edit the photos of a product in my store. Call get_image_edit_kit ${args}. Then follow the kit EXACTLY:`,
        "1. view_image every source image (productId + imageId) and write down colours, part counts (handles/straps/buttons/hardware), logos and texture: this is the reference.",
        "2. Tell me per image what you will do and the resize plan (source size → 1600×2000, which sides get extended). Wait for my OK.",
        "3. Edit with the kit's imagePrompt + negativePrompt. Lock the product: masked/inpaint editing of the background only, or cut out the product and composite the ORIGINAL product pixels onto a generated background. Never regenerate the whole photo.",
        "4. Resize/pad in code with the kit's resizeScript (uniform scale, no crop, no stretch, ~10% margin), never by the image model.",
        "5. Check every result against brief.qaChecklist next to the original. If any point fails, discard and redo; tell me what failed.",
        "6. Show me before/after. Only after my approval upload (upload_help decides how) and add_product_images mode=append with a descriptive alt text. Never delete or replace the originals unless I say so.",
      ].join("\n");
    },
  },
  {
    name: "image_edit_rules",
    description: "The full image-editing brief (prompt, negative prompt, keep-identical rules, size/resize rule, QA) to paste into any image AI",
    arguments: [{ name: "category", description: CAT_HELP.replace("auto | ", "") }, { name: "goal", description: GOAL_HELP }, { name: "background", description: "optional background wish" }],
    text: "",
    render: (a) => `Use these rules for every product photo edit in this conversation. Reply only with a short confirmation, then wait for the photo.\n\n${briefMarkdown(buildEditBrief({ category: pickCat(a.category) ?? "other", goal: pickGoal(a.goal), background: a.background || null }))}`,
  },
];

export const PROMPTS: PromptDef[] = [
  ...IMAGE_EDIT_PROMPTS,
  { name: "generate_product_images", description: "Plan and add images for a product that fit the store", text: "Ask me which product. Call get_image_specs, upload_help and get_product. Describe the images you would create (angles, background, 1600×2000 4:5, subject centred with margin, no text). After I approve, generate them. If they have public https links use add_product_images with `url` (all in ONE call, with alt text); otherwise follow upload_help (curl to /mcp/upload, or ask me to drop the files in Katalog → Medya and use list_media) and then add_product_images with the media ids. Best shot first. Check the warnings. Never resend the whole product and do not delete existing images without asking." },
  { name: "daily_report", description: "Summarise how the store is doing today", text: "Use store_overview and list_orders (newest first) to write a short daily report: orders and revenue today, orders waiting to ship (website vs Trendyol), low-stock products, failed background jobs or integration errors. Money in TRY with 2 decimals. Be concise." },
  { name: "low_stock_review", description: "Find products running out of stock", text: "List active products (list_products, status=active) and find variants with low or zero stock. Return a table: product, sku, stock. Do NOT change stock; suggest what to reorder." },
  { name: "unshipped_orders", description: "Which paid orders still need action", text: "List orders with status paid or fulfilling (list_orders). Split them into website orders (need a shipment: create_shipment) and Trendyol orders (Trendyol ships them; check cargo info via get_order). Report counts and the oldest ones. Do not create shipments without asking." },
  { name: "build_menu", description: "Propose and set the storefront top menu", text: "Call get_settings_group menu and list_categories (and list_products sort=sold to see what sells). Propose a short menu (4-7 items): the best-selling top-level categories first, 'All products' only if useful, optional custom links (campaigns, about, contact) the owner names. Show me the plan as a list with Turkish labels, wait for my OK, then update_menu with auto=false and the complete items list. Never invent URLs: ask for them. Afterwards read the group back and confirm." },
  { name: "arrange_storefront", description: "Choose the storefront product order, pinned products and home page selection", text: "Call get_settings_group merchandising and homepage, list_products (sort=sold, status=active) and list_products stock=out. Recommend (1) a defaultSort and 6-12 products to pin, (2) the home page selection: 8-12 in-stock products with images, best sellers mixed with new arrivals (mode=manual, productIds in display order). Give one line of reasoning per product, skip sold-out and draft ones, and ask for my OK. Then update_merchandising (defaultSort=featured when pinning, inStockFirst=true) and update_homepage. Do not change product data." },
  { name: "draft_campaign", description: "Draft a marketing campaign (does not send)", text: "Ask me for the goal and channel (email or sms). Then create_campaign as a DRAFT with a short Turkish message using {{name}}, run campaign_audience, preview_campaign and tell me the audience size. Do NOT call send_campaign; I will confirm separately." },
];
