import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { Button, Card, ConfirmDialog, useToast } from "../ui";
import { api, errMsg } from "../../lib/api";
import { dateTime } from "../../lib/format";
import { useT } from "../../i18n";

export interface StockCheckItem { variantId: string; productId: string; sku?: string; name: string; local: number; remote: number; since: string }
export interface StockCheck { at: string | null; checked: number; autoFix: boolean; items: StockCheckItem[] }
type Choice = { kind: "push" | "pull"; item: StockCheckItem };

/** Real Trendyol quantities against the stock here (hourly). Each difference is settled by hand, in either direction. */
export function StockCheckCard({ check, refreshKey }: { check: StockCheck; refreshKey: readonly unknown[] }) {
  const { t } = useT(); const toast = useToast(); const qc = useQueryClient();
  const [choice, setChoice] = useState<Choice | null>(null);
  const refreshSoon = () => { setTimeout(() => void qc.invalidateQueries({ queryKey: refreshKey }), 5000); };
  const run = useMutation({
    mutationFn: () => api.post("/api/admin/trendyol/sync/stock-check", {}),
    onSuccess: () => { toast.success(t("trendyol.stockCheck.queued")); refreshSoon(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const settle = useMutation({
    mutationFn: ({ kind, item }: Choice) => kind === "push"
      ? api.post("/api/admin/trendyol/sync/push", { productIds: [item.productId] })
      : api.post("/api/admin/trendyol/sync/pull", { productIds: [item.productId], stock: true }),
    onSuccess: () => { setChoice(null); toast.success(t("trendyol.stockCheck.settleQueued")); refreshSoon(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Card title={t("trendyol.stockCheck.title")} actions={<Button size="sm" variant="secondary" loading={run.isPending} onClick={() => run.mutate()}><RefreshCw size={14} />{t("trendyol.stockCheck.run")}</Button>}>
      <div className="space-y-3" data-testid="tdy-stock-check">
        <p className="text-sm text-muted">
          {check.at ? t("trendyol.stockCheck.last", { date: dateTime(check.at), n: check.checked }) : t("trendyol.stockCheck.never")}{" "}
          {t(check.autoFix ? "trendyol.stockCheck.autoOn" : "trendyol.stockCheck.autoOff")}{" "}
          <Link className="font-medium text-brand-ink hover:underline" to="/integrations?configure=trendyol">{t("trendyol.stockCheck.setting")}</Link>
        </p>
        {check.at && check.items.length === 0 && <p className="text-sm text-success">{t("trendyol.stockCheck.none")}</p>}
        {check.items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-muted">
                <th className="py-2 pr-3 font-medium">{t("trendyol.stockCheck.product")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("trendyol.stockCheck.here")}</th>
                <th className="px-3 py-2 text-right font-medium">Trendyol</th>
                <th className="px-3 py-2 font-medium">{t("trendyol.stockCheck.since")}</th>
                <th className="py-2 pl-3"><span className="sr-only">{t("trendyol.stockCheck.settle")}</span></th>
              </tr></thead>
              <tbody>{check.items.map((i) => (
                <tr key={i.variantId} data-testid="tdy-stock-diff" className="border-b border-line last:border-0">
                  <td className="py-2 pr-3"><Link className="font-medium text-ink hover:underline" to={`/products/${i.productId}`}>{i.name}</Link>{i.sku && <span className="block text-xs text-muted">{i.sku}</span>}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{i.local}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-warn">{i.remote}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{dateTime(i.since)}</td>
                  <td className="py-2 pl-3"><div className="flex justify-end gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setChoice({ kind: "push", item: i })}>{t("trendyol.stockCheck.push")}</Button>
                    <Button size="sm" variant="ghost" onClick={() => setChoice({ kind: "pull", item: i })}>{t("trendyol.stockCheck.pull")}</Button>
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
      <ConfirmDialog open={!!choice} title={t(choice?.kind === "pull" ? "trendyol.stockCheck.pull" : "trendyol.stockCheck.push")} loading={settle.isPending}
        message={choice ? t(choice.kind === "pull" ? "trendyol.stockCheck.pullConfirm" : "trendyol.stockCheck.pushConfirm", { name: choice.item.name, here: choice.item.local, there: choice.item.remote }) : ""}
        onConfirm={() => choice && settle.mutate(choice)} onClose={() => setChoice(null)} />
    </Card>
  );
}
