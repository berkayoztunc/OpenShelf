import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Scale, X } from "lucide-react";
import { api, qs } from "../lib/api";
import { dateTime } from "../lib/format";
import { hasKey, useT } from "../i18n";
import type { Paged } from "../lib/types";
import { Badge, Button, Card, EmptyState, ErrorState, FilterBar, Loading, PageHeader, Pagination, SelectField, StatTile, Table, Td, TextField, type Tone } from "../components/ui";
import { Typeahead } from "../components/Typeahead";

/** Same list as the API (workers/api/src/routes/admin-stock.ts). */
export const STOCK_REASONS = ["adjustment", "sale", "return", "trendyol_sale", "trendyol_cancel", "trendyol_return", "trendyol_sync"] as const;

interface Movement {
  id: number; at: string; delta: number; reason: string; refType: string | null; variantId: string; sku: string | null; variantTitle: string | null;
  productId: string | null; productName: string | null; orderId: string | null; orderNumber: string | null; note: string | null; stockAfter: number;
}
interface Current { variantId: string; sku: string; title: string | null; total: number; reserved: number; available: number }
type Result = Paged<Movement> & { summary: { added: number; removed: number; net: number }; current?: Current[] };
interface ProductHit { id: string; nameTr: string; variants?: { sku: string }[] }

const reasonTone = (r: string): Tone => (r === "sale" || r === "trendyol_sale" ? "danger" : r === "adjustment" || r === "trendyol_sync" ? "neutral" : "success");
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export default function StockMovements() {
  const { t, td } = useT();
  const [sp, setSp] = useSearchParams();
  const productId = sp.get("productId") ?? "";
  const f = { reason: sp.get("reason") ?? "", direction: sp.get("direction") ?? "", from: sp.get("from") ?? "", to: sp.get("to") ?? "" };
  const page = Number(sp.get("page")) || 1;
  /** Any filter change goes back to page 1; empty values are dropped from the URL. */
  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    if (!("page" in patch)) next.delete("page");
    setSp(next, { replace: true });
  };
  const [search, setSearch] = useState("");

  const product = useQuery({ queryKey: ["product", productId], enabled: !!productId, queryFn: () => api.get<{ id: string; nameTr: string }>(`/api/admin/products/${productId}`) });
  const q = useQuery({
    queryKey: ["stock-movements", productId, f, page], placeholderData: (prev) => prev,
    queryFn: () => api.get<Result>(`/api/admin/stock-movements${qs({ productId, ...f, page, pageSize: 50 })}`),
  });
  const reasonText = (r: string) => (hasKey(`stock.reason.${r}`) ? td(`stock.reason.${r}`) : r);
  const filtered = !!(productId || f.reason || f.direction || f.from || f.to);

  return (
    <>
      <PageHeader title={t("stock.title")} description={t("stock.description")} guide="catalog#stok-defteri-nedir" />
      <Card>
        <FilterBar>
          {productId ? (
            <div className="space-y-1.5">
              <span className="block text-[13px] font-medium">{t("stock.filter.product")}</span>
              <span className="flex h-10 items-center gap-2 rounded-lg border border-line px-3 text-sm">
                <Link to={`/products/${productId}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{product.data?.nameTr ?? "…"}</Link>
                <Button type="button" size="sm" variant="ghost" aria-label={t("stock.filter.clearProduct")} title={t("stock.filter.clearProduct")} onClick={() => set({ productId: "" })}><X size={14} /></Button>
              </span>
            </div>
          ) : (
            <Typeahead<ProductHit> label={t("stock.filter.product")} path="/api/admin/products" value={search} onChange={setSearch} minChars={2}
              placeholder={t("stock.filter.product.placeholder")}
              render={(p) => <><span className="font-medium">{p.nameTr}</span>{p.variants?.[0]?.sku && <span className="ml-2 font-mono text-xs text-muted">{p.variants[0].sku}</span>}</>}
              onPick={(p) => { setSearch(""); set({ productId: p.id }); }} />
          )}
          <SelectField label={t("stock.filter.reason")} value={f.reason} onChange={(e) => set({ reason: e.target.value })}>
            <option value="">{t("stock.filter.all")}</option>
            {STOCK_REASONS.map((r) => <option key={r} value={r}>{reasonText(r)}</option>)}
          </SelectField>
          <SelectField label={t("stock.filter.direction")} value={f.direction} onChange={(e) => set({ direction: e.target.value })}>
            <option value="">{t("stock.filter.all")}</option>
            <option value="in">{t("stock.filter.in")}</option>
            <option value="out">{t("stock.filter.out")}</option>
          </SelectField>
          <TextField label={t("stock.filter.from")} type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} />
          <TextField label={t("stock.filter.to")} type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} />
          {filtered && <div className="flex items-end"><Button type="button" variant="ghost" onClick={() => setSp(new URLSearchParams(), { replace: true })}>{t("stock.filter.reset")}</Button></div>}
        </FilterBar>

        {q.isPending ? <Loading /> : q.isError ? <ErrorState error={q.error} retry={() => q.refetch()} /> : (<>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <StatTile label={t("stock.summary.added")} value={signed(q.data.summary.added)} icon={<ArrowUp size={15} />} tone="success" />
            <StatTile label={t("stock.summary.removed")} value={q.data.summary.removed ? `-${q.data.summary.removed}` : "0"} icon={<ArrowDown size={15} />} tone="danger" />
            <StatTile label={t("stock.summary.net")} value={signed(q.data.summary.net)} icon={<Scale size={15} />} hint={t("stock.summary.count", { n: q.data.total })} />
          </div>
          {q.data.current && q.data.current.length > 0 && (
            <div className="mb-4 rounded-lg border border-line px-4 py-3 text-sm" data-testid="stock-current">
              <p className="mb-1.5 font-medium">{t("stock.current.title")}</p>
              <ul className="space-y-1">{q.data.current.map((v) => (
                <li key={v.variantId} className="flex flex-wrap gap-x-3"><span className="font-mono text-xs leading-5">{v.sku}</span>{v.title && <span className="text-muted">{v.title}</span>}
                  <span className="tabular-nums">{t("stock.current.line", { total: v.total, reserved: v.reserved, available: v.available })}</span></li>
              ))}</ul>
            </div>
          )}
          {q.data.items.length === 0 ? <EmptyState title={t("stock.empty")} description={filtered ? t("stock.emptyFiltered") : t("stock.emptyBody")} /> : (<>
            <Table minWidth="52rem" caption={t("stock.caption")} head={[t("stock.col.time"), t("stock.col.product"), t("stock.col.change"), t("stock.col.after"), t("stock.col.reason"), t("stock.col.source")]}>{q.data.items.map((m) => (
              <tr key={m.id}>
                <Td>{dateTime(m.at)}</Td>
                <Td>
                  {m.productId ? <button type="button" className="text-left font-medium hover:underline" onClick={() => set({ productId: m.productId! })}>{m.productName ?? m.productId}</button> : <span className="text-muted">{t("stock.deletedVariant")}</span>}
                  <span className="block font-mono text-xs text-muted">{m.sku}{m.variantTitle ? ` · ${m.variantTitle}` : ""}</span>
                </Td>
                <Td><span className={`font-semibold tabular-nums ${m.delta > 0 ? "text-success" : "text-danger"}`}>{signed(m.delta)}</span></Td>
                <Td><span className="tabular-nums">{m.stockAfter}</span></Td>
                <Td><Badge tone={reasonTone(m.reason)}>{reasonText(m.reason)}</Badge></Td>
                <Td>{m.orderId ? <Link to={`/orders/${m.orderId}`} className="hover:underline">{m.orderNumber ?? m.orderId.slice(0, 8)}</Link>
                  : m.note ? <span className="text-muted">{m.note}</span>
                  : m.refType === "product_import" || m.refType === "product_pull" ? <span className="text-muted">{td(`stock.source.${m.refType}`)}</span> : "-"}</Td>
              </tr>
            ))}</Table>
            <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={(p) => set({ page: String(p) })} />
          </>)}
        </>)}
      </Card>
    </>
  );
}
