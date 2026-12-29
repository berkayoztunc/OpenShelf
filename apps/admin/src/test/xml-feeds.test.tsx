import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import XmlFeeds from "../pages/XmlFeeds";
import XmlFeedEdit from "../pages/XmlFeedEdit";
import { api } from "../lib/api";
import { asRole, mockApi, renderRoutes } from "./helpers";

const RUN = { runId: "r1", state: "done", trigger: "manual", startedAt: "2026-12-08T10:00:00Z", finishedAt: "2026-12-08T10:01:00Z", total: 3, processed: 3, created: 2, updated: 0, unchanged: 0, skipped: 1, missing: 0, errors: [{ key: "XF-300", message: "No product name" }] };
const SCHEMA = { itemPath: "Urunler/Urun", fields: { nameTr: { path: "UrunAdi" }, sku: { path: "StokKodu" }, price: { path: "Fiyat" } }, options: [], settings: {} };
const FEED = { id: "f1", name: "Tedarikçi A", sourceUrl: "https://supplier.example.com/feed.xml", uploadName: null, schema: SCHEMA, autoSync: "daily", lastRun: RUN, lastRunAt: "2026-12-08T10:01:00Z", linkedProducts: 2 };
const STATS = [{ path: "UrunAdi", count: 2, sample: "Seramik Kupa" }, { path: "StokKodu", count: 2, sample: "XF-100" }, { path: "Fiyat", count: 2, sample: "1.299,90" }, { path: "Marka", count: 2, sample: "Nuad" }];
const INSPECT = { root: "Urunler", paths: [{ path: "Urunler/Urun", count: 2, sample: "" }], itemPath: "Urunler/Urun", itemCount: 2, itemFields: STATS, variantCandidates: [], suggestion: SCHEMA, preview: null };
const PREVIEW = {
  ...INSPECT,
  preview: { items: 2, products: 2, variants: 2, withProblems: 1, rows: [
    { key: "XF-100", nameTr: "Seramik Kupa", brand: "Nuad", category: null, images: [], descriptionTr: null, problems: [], variants: [{ sku: "XF-100", price: 129990, stock: 5, options: null, title: null }], plan: { action: "create", productId: null } },
    { key: "XF-300", nameTr: "", brand: null, category: null, images: [], descriptionTr: null, problems: ["No product name"], variants: [{ sku: "XF-300", price: null, stock: null, options: null, title: null }], plan: { action: "skip", productId: null, reason: "No product name" } },
  ] },
};

beforeEach(() => { asRole("admin"); });
afterEach(() => vi.restoreAllMocks());

describe("XML feeds list", () => {
  it("shows each feed with its source host, schedule and last run", async () => {
    mockApi({ "GET /api/admin/xml-feeds": () => ({ items: [FEED] }) });
    renderRoutes({ "/xml-feeds": <XmlFeeds /> }, "/xml-feeds");
    const table = await screen.findByRole("table");
    expect(within(table).getByRole("link", { name: "Tedarikçi A" })).toHaveAttribute("href", "/xml-feeds/f1");
    expect(within(table).getByText("supplier.example.com")).toBeInTheDocument();
    expect(within(table).getByText("Once a day (06:00)")).toBeInTheDocument();
    expect(within(table).getByText(/2 new · 0 updated · 1 skipped/)).toBeInTheDocument();
  });
});

describe("XML feed editor", () => {
  it("reads the XML, takes the suggested mapping, previews and creates the feed", async () => {
    const m = mockApi({
      "POST /api/admin/xml-feeds/inspect": (_p, b: any) => (b?.schema ? PREVIEW : INSPECT),
      "POST /api/admin/xml-feeds$": (_p, b: any) => ({ ...FEED, id: "f2", name: b.name, lastRun: null }),
      "GET /api/admin/xml-feeds/f2": () => ({ ...FEED, id: "f2", lastRun: null }),
    });
    const u = userEvent.setup();
    renderRoutes({ "/xml-feeds/new": <XmlFeedEdit />, "/xml-feeds/:id": <XmlFeedEdit /> }, "/xml-feeds/new");
    await u.type(screen.getByLabelText(/Feed name/), "Tedarikçi B");
    await u.type(screen.getByLabelText("XML address"), "https://supplier.example.com/feed.xml");
    await u.click(screen.getByRole("button", { name: "Read XML" }));
    expect(await screen.findByTestId("xml-inspect-summary")).toHaveTextContent("2 product elements");
    expect(m.post).toHaveBeenCalledWith("/api/admin/xml-feeds/inspect", expect.objectContaining({ sourceUrl: "https://supplier.example.com/feed.xml" }));
    // suggestion applied: SKU mapped to StokKodu, item path filled
    expect(screen.getByLabelText("SKU")).toHaveValue("StokKodu");
    expect(screen.getByLabelText(/Product element path/)).toHaveValue("Urunler/Urun");
    // map an extra field and add a cleaning step
    await u.selectOptions(screen.getByLabelText("Brand"), "Marka");
    const steps = screen.getAllByLabelText("+ Cleaning step");
    await u.selectOptions(steps[XML_INDEX.price]!, "multiply");
    await u.type(screen.getByLabelText("Value"), "1.2");
    await u.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByTestId("xml-preview-summary")).toHaveTextContent("2 products, 2 variants. With problems: 1");
    expect(screen.getByText("Will be created")).toBeInTheDocument();
    expect(screen.getAllByText("No product name").length).toBeGreaterThan(0);
    await u.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(m.post).toHaveBeenCalledWith("/api/admin/xml-feeds", expect.objectContaining({
      name: "Tedarikçi B", sourceUrl: "https://supplier.example.com/feed.xml", autoSync: "off",
      schema: expect.objectContaining({ itemPath: "Urunler/Urun", fields: expect.objectContaining({ brand: { path: "Marka" }, price: { path: "Fiyat", ops: [{ op: "multiply", value: "1.2" }] } }) }),
    })));
  });

  it("adds a regex step, blocks saving while the pattern is broken and saves it once fixed", async () => {
    const m = mockApi({
      "GET /api/admin/xml-feeds/f1": () => FEED,
      "PUT /api/admin/xml-feeds/f1": () => FEED,
    });
    const u = userEvent.setup();
    renderRoutes({ "/xml-feeds/:id": <XmlFeedEdit /> }, "/xml-feeds/f1");
    await screen.findByTestId("xml-last-run");
    await u.selectOptions(screen.getAllByLabelText("+ Cleaning step")[XML_INDEX.price]!, "regexReplace");
    const pattern = screen.getByLabelText("Regex pattern");
    await u.type(pattern, "(TL");
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid pattern");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await u.type(pattern, ")$");
    await u.click(screen.getByLabelText("Ignore case"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(m.put).toHaveBeenCalledWith("/api/admin/xml-feeds/f1", expect.objectContaining({
      schema: expect.objectContaining({ fields: expect.objectContaining({ price: { path: "Fiyat", ops: [{ op: "regexReplace", value: "(TL)$", flags: "i" }] } }) }),
    })));
  });

  it("runs a saved feed chunk by chunk until the API says it is finished", async () => {
    const calls: unknown[] = [];
    mockApi({
      "GET /api/admin/xml-feeds/f1": () => FEED,
      "POST /api/admin/xml-feeds/f1/run": (_p, b) => {
        calls.push(b);
        return calls.length === 1 ? { run: { ...RUN, state: "running", processed: 25, total: 40, created: 25 }, next: 25 } : { run: { ...RUN, total: 40, processed: 40, created: 40, skipped: 0, errors: [] }, next: null };
      },
    });
    const u = userEvent.setup();
    renderRoutes({ "/xml-feeds/:id": <XmlFeedEdit /> }, "/xml-feeds/f1");
    expect(await screen.findByTestId("xml-last-run")).toHaveTextContent("1 errors");
    await u.click(screen.getByRole("button", { name: "Run now" }));
    await u.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Run now" }));
    await waitFor(() => expect(calls).toEqual([{}, { runId: "r1", offset: 25 }]));
    expect(await screen.findByText(/Done: 40 new/)).toBeInTheDocument();
    expect(vi.mocked(api.get)).toHaveBeenCalled();
  });
});

/** Position of a field's "+ Cleaning step" picker: product fields first, then variant fields (see XML_PRODUCT_FIELDS / XML_VARIANT_FIELDS). */
const XML_INDEX = { price: 13 + 3 } as const;
