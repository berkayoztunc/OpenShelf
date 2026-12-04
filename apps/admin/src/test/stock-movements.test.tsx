import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StockMovements from "../pages/StockMovements";
import { asRole, mockApi, renderRoutes } from "./helpers";

const ROW = (id: number, delta: number, reason: string, extra: Record<string, unknown> = {}) => ({
  id, at: new Date(Date.UTC(2026, 11, 1, 12)).toISOString(), delta, reason, refType: null, variantId: "v1", sku: "VAZO-1", variantTitle: null,
  productId: "p1", productName: "Seramik Vazo", orderId: null, orderNumber: null, note: null, stockAfter: 10, ...extra,
});
const RESULT = {
  items: [
    ROW(3, 1, "trendyol_cancel", { refType: "order", orderId: "o1", orderNumber: "TY-555", stockAfter: 10 }),
    ROW(2, -1, "trendyol_sale", { refType: "order", orderId: "o1", orderNumber: "TY-555", stockAfter: 9 }),
    ROW(1, 10, "adjustment", { refType: "admin", note: "first count", stockAfter: 10 }),
  ],
  total: 3, page: 1, pageSize: 50, summary: { added: 11, removed: 1, net: 10 },
  current: [{ variantId: "v1", sku: "VAZO-1", title: null, total: 10, reserved: 0, available: 10 }],
};

beforeEach(() => { asRole("staff"); });
afterEach(() => vi.restoreAllMocks());

describe("stock history page", () => {
  it("shows each change with sign, stock after, reason and the order link; summary and current stock for the product", async () => {
    const m = mockApi({ "GET /api/admin/stock-movements": () => RESULT, "GET /api/admin/products/p1": () => ({ id: "p1", nameTr: "Seramik Vazo" }) });
    renderRoutes({ "/stock-movements": <StockMovements /> }, "/stock-movements?productId=p1");
    const table = await screen.findByRole("table");
    expect(within(table).getByText("Trendyol cancel")).toBeInTheDocument();
    expect(within(table).getByText("-1")).toBeInTheDocument();
    expect(within(table).getAllByRole("link", { name: "TY-555" })[0]).toHaveAttribute("href", "/orders/o1");
    expect(within(table).getByText("first count")).toBeInTheDocument();
    expect(screen.getByText("+11")).toBeInTheDocument();
    expect(screen.getByTestId("stock-current")).toHaveTextContent("sellable 10");
    expect(m.get.mock.calls.some(([p]) => String(p).includes("productId=p1"))).toBe(true);
  });
  it("sends the reason and direction filters to the API", async () => {
    const m = mockApi({ "GET /api/admin/stock-movements": () => RESULT });
    const u = userEvent.setup(); renderRoutes({ "/stock-movements": <StockMovements /> }, "/stock-movements");
    await screen.findByRole("table");
    await u.selectOptions(screen.getByLabelText("Reason"), "trendyol_return");
    await u.selectOptions(screen.getByLabelText("Direction"), "out");
    await waitFor(() => expect(m.get.mock.calls.some(([p]) => String(p).includes("reason=trendyol_return") && String(p).includes("direction=out"))).toBe(true));
  });
});
