import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { api, errMsg, qs } from "../lib/api";
import { useT } from "../i18n";
import { ProductPicker, type PickerKeys } from "../components/ProductPicker";
import { Button, Card, ConfirmDialog, EmptyState, ErrorState, Loading, Modal, PageHeader, Table, Td, TextField, inputClass, useToast } from "../components/ui";

interface Member { productId: string; labelTr: string; labelEn: string }
/** Row as returned by GET /api/admin/product-groups. */
export interface ProductGroup { id: string; name: string; titleTr: string; titleEn: string; items: Member[] }
interface Suggestion { name: string; items: { productId: string; name: string; labelTr: string }[] }
type Form = Omit<ProductGroup, "id"> & { id?: string };
const blank: Form = { name: "", titleTr: "", titleEn: "", items: [] };

const PICK_KEYS: PickerKeys = {
  empty: "catalog.promos.pick.empty", missing: "catalog.promos.pick.missing", top: "catalog.promos.pick.top", up: "catalog.promos.pick.up", down: "catalog.promos.pick.down",
  remove: "catalog.promos.pick.remove", full: "catalog.groups.pick.full", searchLabel: "catalog.promos.pick.searchLabel", searchPlaceholder: "catalog.promos.pick.searchPlaceholder",
  searchHint: "catalog.promos.pick.searchHint", results: "catalog.promos.pick.results", none: "catalog.promos.pick.none", add: "catalog.promos.pick.add", addButton: "catalog.promos.pick.addButton",
};
interface Row { id: string; nameTr: string }

/** Ürün aileleri: products that are colours/models of one another; the product page shows them under the photo. */
export default function ProductGroups() {
  const { t } = useT();
  const qc = useQueryClient(); const toast = useToast();
  const list = useQuery({ queryKey: ["product-groups"], queryFn: async () => (await api.get<{ items: ProductGroup[] }>("/api/admin/product-groups")).items });
  const hints = useQuery({ queryKey: ["product-groups", "suggestions"], queryFn: async () => (await api.get<{ items: Suggestion[] }>("/api/admin/product-groups/suggestions")).items });
  const [f, setF] = useState<Form | null>(null);
  const [del, setDel] = useState<ProductGroup | null>(null);
  const ids = f?.items.map((i) => i.productId) ?? [];
  const idSet = [...ids].sort().join(",");
  // same key as ProductPicker: names come from its cache
  const names = useQuery({ queryKey: ["products", "byIds", idSet], enabled: ids.length > 0, placeholderData: (p) => p, queryFn: async () => (await api.get<{ items: Row[] }>(`/api/admin/products${qs({ ids: idSet, pageSize: 100 })}`)).items });
  const refresh = () => qc.invalidateQueries({ queryKey: ["product-groups"] });
  const save = useMutation({
    mutationFn: ({ id, ...x }: Form) => { const body = { ...x, name: x.name.trim() }; return id ? api.put(`/api/admin/product-groups/${id}`, body) : api.post("/api/admin/product-groups", body); },
    onSuccess: () => { refresh(); setF(null); toast.success(t("catalog.groups.saved")); }, onError: (e) => toast.error(errMsg(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/api/admin/product-groups/${id}`),
    onSuccess: () => { refresh(); setDel(null); toast.success(t("catalog.groups.deleted")); }, onError: (e) => toast.error(errMsg(e)),
  });
  const setIds = (next: string[]) => setF((s) => s && { ...s, items: next.map((productId) => s.items.find((i) => i.productId === productId) ?? { productId, labelTr: "", labelEn: "" }) });
  const setLabel = (id: string, p: Partial<Member>) => setF((s) => s && { ...s, items: s.items.map((i) => (i.productId === id ? { ...i, ...p } : i)) });
  const nameOf = (id: string) => names.data?.find((p) => p.id === id)?.nameTr ?? "…";
  const valid = !!f && !!f.name.trim() && f.items.length >= 2;

  return (
    <>
      <PageHeader title={t("catalog.groups.title")} description={t("catalog.groups.description")} guide="catalog#urun-aileleri" actions={<Button onClick={() => setF(blank)}>{t("catalog.groups.new")}</Button>} />
      <div className="space-y-6">
        {!!hints.data?.length && (
          <Card testId="group-suggestions" title={<span className="inline-flex items-center gap-2"><Sparkles size={16} aria-hidden />{t("catalog.groups.suggest.title")}</span>} description={t("catalog.groups.suggest.description")}>
            <ul className="divide-y divide-line">
              {hints.data.map((s) => (
                <li key={s.items[0]!.productId} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{s.name} <span className="font-normal text-muted">{t("catalog.groups.count", { n: s.items.length })}</span></p>
                    <p className="truncate text-xs text-muted">{s.items.map((i) => i.labelTr || i.name).join(", ")}</p>
                  </div>
                  <Button size="sm" variant="secondary" aria-label={t("catalog.groups.suggest.reviewAria", { name: s.name })} onClick={() => setF({ ...blank, name: s.name, items: s.items.map((i) => ({ productId: i.productId, labelTr: i.labelTr, labelEn: "" })) })}>{t("catalog.groups.suggest.review")}</Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card>
          {list.isPending ? <Loading /> : list.isError ? <ErrorState error={list.error} retry={() => list.refetch()} /> :
            list.data.length === 0 ? <EmptyState title={t("catalog.groups.empty.title")} description={t("catalog.groups.empty.body")} action={<Button onClick={() => setF(blank)}>{t("catalog.groups.new")}</Button>} /> : (
              <Table head={[t("catalog.groups.col.name"), t("catalog.groups.col.products"), ""]} caption={t("catalog.groups.title")}>{list.data.map((g) => (
                <tr key={g.id}>
                  <Td><span className="font-medium">{g.name}</span></Td>
                  <Td className="text-sm">{t("catalog.groups.count", { n: g.items.length })}<span className="block max-w-md truncate text-xs text-muted">{g.items.map((i) => i.labelTr).filter(Boolean).join(", ")}</span></Td>
                  <Td className="text-right"><Button size="sm" variant="ghost" onClick={() => setF(g)}>{t("common.edit")}</Button><Button size="sm" variant="ghost" onClick={() => setDel(g)}>{t("common.delete")}</Button></Td>
                </tr>
              ))}</Table>
            )}
        </Card>
      </div>
      <Modal wide open={!!f} onClose={() => setF(null)} title={f?.id ? t("catalog.groups.modal.edit") : t("catalog.groups.new")}
        footer={<><Button variant="ghost" onClick={() => setF(null)}>{t("common.cancel")}</Button><Button loading={save.isPending} disabled={!valid} onClick={() => f && save.mutate({ id: f.id, name: f.name, titleTr: f.titleTr, titleEn: f.titleEn, items: f.items })}>{t("common.save")}</Button></>}>
        {f && <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField label={t("catalog.groups.name.label")} hint={t("catalog.groups.name.hint")} maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <TextField label={t("catalog.groups.titleTr.label")} hint={t("catalog.groups.titleTr.hint")} maxLength={60} value={f.titleTr} onChange={(e) => setF({ ...f, titleTr: e.target.value })} />
            <TextField label={t("catalog.groups.titleEn.label")} maxLength={60} value={f.titleEn} onChange={(e) => setF({ ...f, titleEn: e.target.value })} />
          </div>
          <section aria-labelledby="group-products">
            <h3 id="group-products" className="text-sm font-semibold">{t("catalog.groups.products.title")}</h3>
            <p className="mb-3 text-xs text-muted">{t("catalog.groups.products.description")}</p>
            <ProductPicker ids={ids} onChange={setIds} max={40} keys={PICK_KEYS} />
          </section>
          {f.items.length > 0 && (
            <section aria-labelledby="group-labels" className="border-t border-line pt-5">
              <h3 id="group-labels" className="text-sm font-semibold">{t("catalog.groups.labels.title")}</h3>
              <p className="mb-3 text-xs text-muted">{t("catalog.groups.labels.description")}</p>
              <ul className="space-y-2">
                {f.items.map((i, k) => (
                  <li key={i.productId} className="grid items-center gap-2 sm:grid-cols-3">
                    <span className="truncate text-sm">{k + 1}. {nameOf(i.productId)}</span>
                    <input aria-label={t("catalog.groups.label.tr", { n: k + 1 })} placeholder={t("catalog.groups.label.trPlaceholder")} maxLength={40} className={inputClass} value={i.labelTr} onChange={(e) => setLabel(i.productId, { labelTr: e.target.value })} />
                    <input aria-label={t("catalog.groups.label.en", { n: k + 1 })} placeholder={t("catalog.groups.label.enPlaceholder")} maxLength={40} className={inputClass} value={i.labelEn} onChange={(e) => setLabel(i.productId, { labelEn: e.target.value })} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>}
      </Modal>
      <ConfirmDialog open={!!del} danger title={t("catalog.groups.delete.title")} message={t("catalog.groups.delete.message", { name: del?.name ?? "" })} confirmLabel={t("common.delete")} loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} onClose={() => setDel(null)} />
    </>
  );
}
