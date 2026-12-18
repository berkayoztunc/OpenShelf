import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { api, errMsg } from "../lib/api";
import { useT } from "../i18n";
import { dateTime, money, toMajor, toMinor } from "../lib/format";
import { ProductPicker, type PickerKeys } from "../components/ProductPicker";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Loading, Modal, PageHeader, SelectField, Table, Td, TextField, Toggle, useToast } from "../components/ui";

type DiscountType = "percent" | "fixed" | "fixed_price";
/** Row as returned by GET /api/admin/promotions. */
export interface Promotion {
  id: string; name: string; labelTr: string; labelEn: string | null; triggerProductIds: string[]; targetProductIds: string[];
  discountType: DiscountType; discountValue: number; perTrigger: number; startsAt: string | null; endsAt: string | null; active: boolean; position: number;
}
interface Form {
  id?: string; name: string; labelTr: string; labelEn: string; triggerProductIds: string[]; targetProductIds: string[];
  discountType: DiscountType; value: string; perTrigger: string; startsAt: string; endsAt: string; active: boolean; position: number;
}
const blank: Form = { name: "", labelTr: "", labelEn: "", triggerProductIds: [], targetProductIds: [], discountType: "percent", value: "20", perTrigger: "1", startsAt: "", endsAt: "", active: true, position: 0 };

const PICK_KEYS: PickerKeys = {
  empty: "catalog.promos.pick.empty", missing: "catalog.promos.pick.missing", top: "catalog.promos.pick.top", up: "catalog.promos.pick.up", down: "catalog.promos.pick.down",
  remove: "catalog.promos.pick.remove", full: "catalog.promos.pick.full", searchLabel: "catalog.promos.pick.searchLabel", searchPlaceholder: "catalog.promos.pick.searchPlaceholder",
  searchHint: "catalog.promos.pick.searchHint", results: "catalog.promos.pick.results", none: "catalog.promos.pick.none", add: "catalog.promos.pick.add", addButton: "catalog.promos.pick.addButton",
};

/** yyyy-mm-dd (local) → ISO at local midnight; "" → null */
const dayToIso = (d: string) => (d ? new Date(`${d}T00:00:00`).toISOString() : null);
const isoToDay = (s: string | null) => { if (!s) return ""; const d = new Date(s); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function promoStatus(p: Pick<Promotion, "active" | "startsAt" | "endsAt">, now = Date.now()): "live" | "scheduled" | "ended" | "paused" {
  if (!p.active) return "paused";
  if (p.endsAt && new Date(p.endsAt).getTime() <= now) return "ended";
  if (p.startsAt && new Date(p.startsAt).getTime() > now) return "scheduled";
  return "live";
}
const TONE = { live: "success", scheduled: "info", ended: "neutral", paused: "neutral" } as const;

export default function Promotions() {
  const { t } = useT();
  const qc = useQueryClient(); const toast = useToast();
  const list = useQuery({ queryKey: ["promotions"], queryFn: async () => (await api.get<{ items: Promotion[] }>("/api/admin/promotions")).items });
  const [f, setF] = useState<Form | null>(null);
  const [del, setDel] = useState<Promotion | null>(null);
  const save = useMutation({
    mutationFn: (x: Form) => {
      const body = {
        name: x.name.trim(), labelTr: x.labelTr.trim(), labelEn: x.labelEn.trim() || null, triggerProductIds: x.triggerProductIds, targetProductIds: x.targetProductIds,
        discountType: x.discountType, discountValue: x.discountType === "percent" ? Number(x.value) : toMinor(x.value), perTrigger: Number(x.perTrigger) || 1,
        startsAt: dayToIso(x.startsAt), endsAt: dayToIso(x.endsAt), active: x.active, position: x.position,
      };
      return x.id ? api.put(`/api/admin/promotions/${encodeURIComponent(x.id)}`, body) : api.post("/api/admin/promotions", body);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["promotions"] }); setF(null); toast.success(t("catalog.promos.saved")); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/api/admin/promotions/${encodeURIComponent(id)}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["promotions"] }); setDel(null); toast.success(t("catalog.promos.deleted")); }, onError: (e) => toast.error(errMsg(e)),
  });
  const edit = (p: Promotion) => setF({
    id: p.id, name: p.name, labelTr: p.labelTr, labelEn: p.labelEn ?? "", triggerProductIds: p.triggerProductIds, targetProductIds: p.targetProductIds,
    discountType: p.discountType, value: p.discountType === "percent" ? String(p.discountValue) : toMajor(p.discountValue), perTrigger: String(p.perTrigger),
    startsAt: isoToDay(p.startsAt), endsAt: isoToDay(p.endsAt), active: p.active, position: p.position,
  });
  const discountText = (p: Promotion) => p.discountType === "percent" ? `%${p.discountValue}` : p.discountType === "fixed" ? `−${money(p.discountValue)}` : `${money(p.discountValue)}`;
  const windowText = (p: Promotion) => p.startsAt && p.endsAt ? t("catalog.promos.range", { from: dateTime(p.startsAt), to: dateTime(p.endsAt) })
    : p.startsAt ? t("catalog.promos.from", { date: dateTime(p.startsAt) }) : p.endsAt ? t("catalog.promos.until", { date: dateTime(p.endsAt) }) : t("catalog.promos.always");
  const overlap = !!f && f.triggerProductIds.some((id) => f.targetProductIds.includes(id));
  const valid = !!f && !!f.name.trim() && !!f.labelTr.trim() && f.triggerProductIds.length > 0 && f.targetProductIds.length > 0 && Number(f.value) > 0 && !overlap
    && (f.discountType !== "percent" || Number(f.value) <= 100) && (!f.startsAt || !f.endsAt || f.startsAt < f.endsAt);

  return (
    <>
      <PageHeader title={t("catalog.promos.title")} description={t("catalog.promos.description")} guide="catalog#kasa-onu-firsatlari" actions={<Button onClick={() => setF(blank)}>{t("catalog.promos.new")}</Button>} />
      <Card>
        {list.isPending ? <Loading /> : list.isError ? <ErrorState error={list.error} retry={() => list.refetch()} /> :
          list.data.length === 0 ? <EmptyState title={t("catalog.promos.empty.title")} description={t("catalog.promos.empty.body")} action={<Button onClick={() => setF(blank)}>{t("catalog.promos.new")}</Button>} /> : (
            <Table head={[t("catalog.promos.col.name"), t("catalog.promos.col.products"), t("catalog.promos.col.discount"), t("catalog.promos.col.window"), t("catalog.promos.col.status"), ""]} caption={t("catalog.promos.caption")}>{list.data.map((p) => {
              const st = promoStatus(p);
              return (
                <tr key={p.id}>
                  <Td><span className="font-medium">{p.name}</span><span className="block text-xs text-muted">{p.labelTr}</span></Td>
                  <Td className="text-sm">{t("catalog.promos.products", { trigger: p.triggerProductIds.length, target: p.targetProductIds.length })}</Td>
                  <Td>{discountText(p)}<span className="block text-xs text-muted">{t(`catalog.promos.type.${p.discountType}`)}</span></Td>
                  <Td className="text-sm">{windowText(p)}</Td>
                  <Td><Badge tone={TONE[st]}>{t(`catalog.promos.status.${st}`)}</Badge></Td>
                  <Td className="text-right"><Button size="sm" variant="ghost" onClick={() => edit(p)}>{t("common.edit")}</Button><Button size="sm" variant="ghost" onClick={() => setDel(p)}>{t("common.delete")}</Button></Td>
                </tr>
              );
            })}</Table>
          )}
      </Card>
      <Modal wide open={!!f} onClose={() => setF(null)} title={f?.id ? t("catalog.promos.modal.edit") : t("catalog.promos.modal.new")}
        footer={<><Button variant="ghost" onClick={() => setF(null)}>{t("common.cancel")}</Button><Button loading={save.isPending} disabled={!valid} onClick={() => f && save.mutate(f)}>{t("common.save")}</Button></>}>
        {f && <div className="space-y-5">
          <p className="flex items-start gap-2 rounded-md bg-info-soft p-2.5 text-xs text-info"><Info size={14} className="mt-0.5 shrink-0" aria-hidden />{t("catalog.promos.couponNote")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label={t("catalog.promos.name.label")} hint={t("catalog.promos.name.hint")} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <TextField label={t("catalog.promos.labelTr.label")} hint={t("catalog.promos.labelTr.hint")} value={f.labelTr} onChange={(e) => setF({ ...f, labelTr: e.target.value })} />
            <TextField label={t("catalog.promos.labelEn.label")} hint={t("catalog.promos.labelEn.hint")} value={f.labelEn} onChange={(e) => setF({ ...f, labelEn: e.target.value })} />
          </div>
          <section aria-labelledby="promo-trigger">
            <h3 id="promo-trigger" className="text-sm font-semibold">{t("catalog.promos.trigger.title")}</h3>
            <p className="mb-3 text-xs text-muted">{t("catalog.promos.trigger.description")}</p>
            <ProductPicker ids={f.triggerProductIds} onChange={(ids) => setF({ ...f, triggerProductIds: ids })} max={100} keys={PICK_KEYS} dragHint={false} />
          </section>
          <section aria-labelledby="promo-target" className="border-t border-line pt-5">
            <h3 id="promo-target" className="text-sm font-semibold">{t("catalog.promos.target.title")}</h3>
            <p className="mb-3 text-xs text-muted">{t("catalog.promos.target.description")}</p>
            <ProductPicker ids={f.targetProductIds} onChange={(ids) => setF({ ...f, targetProductIds: ids })} max={100} keys={PICK_KEYS} />
            {overlap && <p role="alert" className="mt-2 text-sm text-danger">{t("catalog.promos.overlap")}</p>}
          </section>
          <div className="grid gap-3 border-t border-line pt-5 sm:grid-cols-3">
            <SelectField label={t("catalog.promos.type.label")} value={f.discountType} onChange={(e) => { const discountType = e.target.value as DiscountType; setF({ ...f, discountType, value: discountType === "percent" ? "20" : "" }); }}>
              <option value="percent">{t("catalog.promos.type.percent")}</option><option value="fixed">{t("catalog.promos.type.fixed")}</option><option value="fixed_price">{t("catalog.promos.type.fixed_price")}</option>
            </SelectField>
            <TextField label={t(`catalog.promos.value.${f.discountType}`)} inputMode="decimal" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
            <TextField label={t("catalog.promos.perTrigger.label")} hint={t("catalog.promos.perTrigger.hint")} type="number" min={1} max={10} value={f.perTrigger} onChange={(e) => setF({ ...f, perTrigger: e.target.value })} />
            <TextField label={t("catalog.promos.startsAt.label")} type="date" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} />
            <TextField label={t("catalog.promos.endsAt.label")} hint={t("catalog.promos.endsAt.hint")} type="date" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} />
          </div>
          <Toggle label={t("catalog.promos.active.label")} hint={t("catalog.promos.active.hint")} checked={f.active} onChange={(v) => setF({ ...f, active: v })} />
        </div>}
      </Modal>
      <ConfirmDialog open={!!del} danger title={t("catalog.promos.delete.title")} message={t("catalog.promos.delete.message", { name: del?.name ?? "" })} confirmLabel={t("common.delete")} loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} onClose={() => setDel(null)} />
    </>
  );
}
