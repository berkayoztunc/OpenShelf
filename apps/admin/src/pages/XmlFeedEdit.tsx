import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Play, Plus, Trash2, X } from "lucide-react";
import {
  XML_FEED_OPS, XML_PRODUCT_FIELDS, XML_REQUIRED_FIELDS, XML_VARIANT_FIELDS, feedRegexError,
  type XmlFeedDraft, type XmlFeedOp, type XmlFeedRunResult, type XmlFeedSchemaInput, type XmlFieldMap,
} from "@openshelf/shared";
import { api, errMsg } from "../lib/api";
import { dateTime, money } from "../lib/format";
import { hasKey, useT } from "../i18n";
import { Badge, Banner, Button, Card, ConfirmDialog, ErrorState, Loading, PageHeader, SelectField, Table, Td, TextArea, TextField, Toggle, cx, inputClass, useToast } from "../components/ui";
import { runTone, type XmlFeedView } from "./XmlFeeds";

interface PathStat { path: string; count: number; sample: string }
interface Plan { action: "create" | "update" | "unchanged" | "skip"; productId: string | null; reason?: string }
interface Inspect {
  root: string; paths: PathStat[]; itemPath: string; itemCount: number; itemFields: PathStat[]; variantCandidates: PathStat[];
  suggestion: XmlFeedSchemaInput | null;
  preview: null | { items: number; products: number; variants: number; withProblems: number; rows: (XmlFeedDraft & { plan: Plan })[] };
}
type Field = (typeof XML_PRODUCT_FIELDS)[number] | (typeof XML_VARIANT_FIELDS)[number];
type Settings = NonNullable<XmlFeedSchemaInput["settings"]>;
type Sync = XmlFeedView["autoSync"];

const EMPTY_SCHEMA: XmlFeedSchemaInput = { itemPath: "", fields: {}, options: [], settings: {} };
const VALUE_OPS = new Set(["multiply", "add", "round", "replace", "regexReplace", "regexExtract", "prefix", "suffix", "truncate", "split", "default"]);
const VARIANT = new Set<string>(XML_VARIANT_FIELDS);
const uniq = (ps: PathStat[]) => ps.filter((p, i) => ps.findIndex((q) => q.path === p.path) === i);

/** Paths relative to a variant element, taken from the item-level stats ("Varyantlar/Varyant/StokKodu" -> "StokKodu"). */
function variantFields(stats: PathStat[], variantPath: string | undefined): PathStat[] {
  if (!variantPath) return [];
  const pre = `${variantPath.replace(/\/+$/, "")}/`;
  return stats.filter((s) => s.path.startsWith(pre)).map((s) => ({ ...s, path: s.path.slice(pre.length) }));
}
const clean = (m: XmlFieldMap | undefined): XmlFieldMap | undefined => {
  if (!m) return undefined;
  const out: XmlFieldMap = {};
  if (m.path?.trim()) out.path = m.path.trim();
  if (m.template?.trim()) out.template = m.template;
  if (m.value != null && m.value !== "") out.value = m.value;
  if (m.ops?.length) out.ops = m.ops;
  return out.path || out.template || out.value != null ? out : undefined;
};
function cleanSchema(s: XmlFeedSchemaInput): XmlFeedSchemaInput {
  const fields = Object.fromEntries(Object.entries(s.fields).map(([k, v]) => [k, clean(v)]).filter(([, v]) => v)) as XmlFeedSchemaInput["fields"];
  return {
    itemPath: s.itemPath.trim(), ...(s.variantPath?.trim() ? { variantPath: s.variantPath.trim() } : {}), ...(clean(s.groupBy) ? { groupBy: clean(s.groupBy) } : {}),
    fields, options: (s.options ?? []).filter((o) => o.name.trim() && clean(o.map)).map((o) => ({ name: o.name.trim(), map: clean(o.map)! })), settings: s.settings ?? {},
  };
}

const REGEX_OPS = new Set(["regexReplace", "regexExtract"]);
const schemaMaps = (s: XmlFeedSchemaInput) => [...Object.values(s.fields), s.groupBy, ...(s.options ?? []).map((o) => o.map)];

/** One cleaning step: op picker + its value (or the value map). */
function OpRow({ op, onChange, onRemove }: { op: XmlFeedOp; onChange: (o: XmlFeedOp) => void; onRemove: () => void }) {
  const { t, td } = useT();
  const mapText = Object.entries(op.map ?? {}).map(([a, b]) => `${a}=${b}`).join("\n");
  const regex = REGEX_OPS.has(op.op);
  const regexError = feedRegexError(op);
  return (
    <div className="flex flex-wrap items-start gap-2 rounded-lg border border-line bg-canvas p-2 text-xs">
      <span className="mt-1.5 font-medium">{td(`xml.op.${op.op}`)}</span>
      {VALUE_OPS.has(op.op) && <input aria-label={t(regex ? "xml.op.pattern" : "xml.op.value")} aria-invalid={!!regexError} spellCheck={!regex} className={cx(inputClass, "h-8 text-xs", regex ? "w-56 font-mono" : "w-28")} placeholder={td(`xml.op.${op.op}.ph`)} value={op.value ?? ""} onChange={(e) => onChange({ ...op, value: e.target.value })} />}
      {(op.op === "replace" || op.op === "regexReplace") && <input aria-label={t("xml.op.to")} className={cx(inputClass, "h-8 w-28 text-xs")} placeholder={t("xml.op.to")} value={op.to ?? ""} onChange={(e) => onChange({ ...op, to: e.target.value })} />}
      {op.op === "map" && (
        <textarea aria-label={t("xml.op.map.label")} className={cx(inputClass, "h-20 w-56 py-1 font-mono text-xs")} placeholder={"Evet=active\n*=draft"} defaultValue={mapText}
          onBlur={(e) => onChange({ ...op, map: Object.fromEntries(e.target.value.split("\n").map((l) => l.split("=")).filter((p) => p.length >= 2 && p[0]!.trim()).map(([a, ...b]) => [a!.trim(), b.join("=").trim()])) })} />
      )}
      {regex && (
        <label className="mt-1.5 flex items-center gap-1">
          <input type="checkbox" checked={!!op.flags?.includes("i")} onChange={(e) => onChange({ ...op, flags: (op.flags ?? "").replace("i", "") + (e.target.checked ? "i" : "") || undefined })} />{t("xml.op.ignoreCase")}
        </label>
      )}
      <button type="button" aria-label={t("xml.op.remove")} className="ml-auto mt-1 text-muted hover:text-danger" onClick={onRemove}><X size={14} /></button>
      {regex && <p className={cx("w-full", regexError ? "text-danger" : "text-muted")} role={regexError ? "alert" : undefined}>{regexError ? t("xml.op.regexInvalid", { error: regexError }) : td(`xml.op.${op.op}.hint`)}</p>}
    </div>
  );
}

/** Source of one field: a path from the XML (list), a custom path/template/fixed value, then its cleaning steps. */
function MapEditor({ label, required, map, paths, onChange, hint }: { label: string; required?: boolean; map: XmlFieldMap | undefined; paths: PathStat[]; onChange: (m: XmlFieldMap | undefined) => void; hint?: string }) {
  const { t, td } = useT();
  const listed = !!map?.path && paths.some((p) => p.path === map.path) && !map.template && map.value == null;
  const [custom, setCustom] = useState(!!map && !listed && !!(map.path || map.template || map.value != null));
  const mode = map?.template != null ? "template" : map?.value != null && !map.path ? "value" : "path";
  const sample = map?.path ? paths.find((p) => p.path === map.path)?.sample : undefined;
  const setOps = (ops: XmlFeedOp[]) => onChange({ ...(map ?? {}), ops });
  return (
    <div className="grid gap-2 border-t border-line py-3 first:border-t-0 md:grid-cols-[11rem_1fr]">
      <div>
        <p className="text-sm font-medium">{label}{required && <span className="text-danger"> *</span>}</p>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <select aria-label={label} className={cx(inputClass, "h-9 min-w-0 flex-1 text-sm")} value={custom ? "__custom" : map?.path ?? ""}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "__custom") { setCustom(true); return; }
              setCustom(false); onChange(v ? { path: v, ops: map?.ops } : undefined);
            }}>
            <option value="">{t("xml.map.none")}</option>
            {paths.map((p) => <option key={p.path} value={p.path}>{p.path}{p.sample ? ` — ${p.sample.slice(0, 40)}` : ""}</option>)}
            <option value="__custom">{t("xml.map.custom")}</option>
          </select>
          <select aria-label={t("xml.op.addStep")} className={cx(inputClass, "h-9 w-40 text-sm")} value="" disabled={!map}
            onChange={(e) => { if (e.target.value) setOps([...(map?.ops ?? []), { op: e.target.value as XmlFeedOp["op"] }]); }}>
            <option value="">{t("xml.op.addStep")}</option>
            {XML_FEED_OPS.map((o) => <option key={o} value={o}>{td(`xml.op.${o}`)}</option>)}
          </select>
        </div>
        {custom && (
          <div className="flex flex-wrap gap-2">
            <select aria-label={t("xml.map.mode")} className={cx(inputClass, "h-9 w-36 text-sm")} value={mode}
              onChange={(e) => { const txt = map?.path ?? map?.template ?? map?.value ?? ""; const ops = map?.ops; onChange(e.target.value === "template" ? { template: txt, ops } : e.target.value === "value" ? { value: txt, ops } : { path: txt, ops }); }}>
              <option value="path">{t("xml.map.mode.path")}</option>
              <option value="template">{t("xml.map.mode.template")}</option>
              <option value="value">{t("xml.map.mode.value")}</option>
            </select>
            <input aria-label={t("xml.map.customValue", { field: label })} className={cx(inputClass, "h-9 min-w-0 flex-1 font-mono text-sm")} placeholder={td(`xml.map.mode.${mode}.ph`)}
              value={(mode === "template" ? map?.template : mode === "value" ? map?.value : map?.path) ?? ""}
              onChange={(e) => onChange({ ...(mode === "template" ? { template: e.target.value } : mode === "value" ? { value: e.target.value } : { path: e.target.value }), ops: map?.ops })} />
          </div>
        )}
        {sample && <p className="truncate text-xs text-muted">{t("xml.map.sample")}: <code className="font-mono">{sample}</code></p>}
        {(map?.ops ?? []).map((o, i) => (
          <OpRow key={i} op={o} onChange={(n) => setOps(map!.ops!.map((x, j) => (j === i ? n : x)))} onRemove={() => setOps(map!.ops!.filter((_, j) => j !== i))} />
        ))}
      </div>
    </div>
  );
}

const PLAN_TONE = { create: "success", update: "info", unchanged: "neutral", skip: "danger" } as const;

export default function XmlFeedEdit() {
  const { id } = useParams();
  const isNew = !id || id === "new";
  const { t, td } = useT();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const feed = useQuery({ queryKey: ["xml-feed", id], enabled: !isNew, queryFn: () => api.get<XmlFeedView>(`/api/admin/xml-feeds/${id}`) });

  const [name, setName] = useState("");
  const [srcMode, setSrcMode] = useState<"url" | "file">("url");
  const [url, setUrl] = useState("");
  const [autoSync, setAutoSync] = useState<Sync>("off");
  const [schema, setSchema] = useState<XmlFeedSchemaInput>(EMPTY_SCHEMA);
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<Inspect | null>(null);
  const [json, setJson] = useState<string | null>(null);
  const [askRun, setAskRun] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [progress, setProgress] = useState<XmlFeedRunResult | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const loaded = useRef(false);

  useEffect(() => {
    if (!feed.data || loaded.current) return;
    loaded.current = true;
    setName(feed.data.name); setUrl(feed.data.sourceUrl ?? ""); setSrcMode(feed.data.sourceUrl ? "url" : "file"); setAutoSync(feed.data.autoSync);
    setSchema({ ...EMPTY_SCHEMA, ...(feed.data.schema as XmlFeedSchemaInput) });
  }, [feed.data]);

  const settings: Settings = schema.settings ?? {};
  const setSettings = (p: Partial<Settings>) => setSchema((s) => ({ ...s, settings: { ...(s.settings ?? {}), ...p } }));
  const setField = (k: Field, m: XmlFieldMap | undefined) => setSchema((s) => ({ ...s, fields: { ...s.fields, [k]: m } }));
  const itemPaths = info?.itemFields ?? [];
  const varPaths = useMemo(() => variantFields(itemPaths, schema.variantPath), [itemPaths, schema.variantPath]);
  // variant fields read the variant element first and fall back to the product element, so both lists are offered
  const pathsFor = (k: Field) => (VARIANT.has(k) && varPaths.length ? uniq([...varPaths, ...itemPaths]) : itemPaths);

  /** Reads the XML (and, with a schema, previews the first products). */
  const inspect = useMutation({
    mutationFn: async (withSchema: boolean) => {
      const body = withSchema ? cleanSchema(schema) : undefined;
      if (srcMode === "file" && file) {
        const fd = new FormData(); fd.append("file", file);
        if (schema.itemPath) fd.append("itemPath", schema.itemPath);
        if (body) fd.append("schema", JSON.stringify(body));
        if (!isNew) fd.append("feedId", id!);
        return api.upload<Inspect>("/api/admin/xml-feeds/inspect", fd);
      }
      if (srcMode === "url") {
        if (!url.trim()) throw new Error(t("xml.source.urlMissing"));
        return api.post<Inspect>("/api/admin/xml-feeds/inspect", { sourceUrl: url.trim(), itemPath: schema.itemPath || undefined, schema: body, ...(isNew ? {} : { feedId: id }) });
      }
      if (!isNew && feed.data?.uploadName) return api.post<Inspect>("/api/admin/xml-feeds/inspect", { feedId: id, itemPath: schema.itemPath || undefined, schema: body });
      throw new Error(t("xml.source.fileMissing"));
    },
    onSuccess: (r, withSchema) => {
      setInfo(r);
      // first read of a new feed: take the suggested item path and field guesses
      if (!withSchema && !Object.keys(schema.fields).length && r.suggestion) setSchema((s) => ({ ...s, itemPath: r.suggestion!.itemPath, fields: r.suggestion!.fields, settings: s.settings }));
      else if (!schema.itemPath) setSchema((s) => ({ ...s, itemPath: r.itemPath }));
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const save = useMutation({
    mutationFn: async () => {
      const payload = { name: name.trim(), sourceUrl: srcMode === "url" ? url.trim() || null : null, schema: cleanSchema(schema), autoSync };
      const saved = isNew ? await api.post<XmlFeedView>("/api/admin/xml-feeds", payload) : await api.put<XmlFeedView>(`/api/admin/xml-feeds/${id}`, payload);
      if (srcMode === "file" && file) { const fd = new FormData(); fd.append("file", file); await api.upload(`/api/admin/xml-feeds/${saved.id}/upload`, fd); }
      return saved;
    },
    onSuccess: (f) => {
      setFile(null); qc.invalidateQueries({ queryKey: ["xml-feeds"] }); qc.invalidateQueries({ queryKey: ["xml-feed", f.id] });
      toast.success(t("xml.saved"));
      if (isNew) { loaded.current = false; nav(`/xml-feeds/${f.id}`, { replace: true }); }
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  /** Runs the import chunk by chunk (the API does ~25 products per call) and shows progress. */
  const run = useMutation({
    mutationFn: async (resume: boolean) => {
      const last = feed.data?.lastRun;
      let body: { runId?: string; offset?: number } = resume && last?.state !== "done" && last ? { runId: last.runId, offset: last.processed } : {};
      for (let guard = 0; guard < 2000; guard++) {
        const r = await api.post<{ run: XmlFeedRunResult; next: number | null }>(`/api/admin/xml-feeds/${id}/run`, body);
        setProgress(r.run);
        if (r.next == null) return r.run;
        body = { runId: r.run.runId, offset: r.next };
      }
      throw new Error("too many chunks");
    },
    onSuccess: (r) => { setAskRun(false); qc.invalidateQueries({ queryKey: ["xml-feed", id] }); qc.invalidateQueries({ queryKey: ["xml-feeds"] }); qc.invalidateQueries({ queryKey: ["products"] }); toast.success(t("xml.run.done", { created: r.created, updated: r.updated, unchanged: r.unchanged, skipped: r.skipped })); },
    onError: (e) => { setAskRun(false); qc.invalidateQueries({ queryKey: ["xml-feed", id] }); toast.error(errMsg(e)); },
  });

  const del = useMutation({
    mutationFn: () => api.del(`/api/admin/xml-feeds/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["xml-feeds"] }); toast.success(t("xml.deleted")); nav("/xml-feeds"); },
    onError: (e) => { setAskDelete(false); toast.error(errMsg(e)); },
  });

  if (!isNew && feed.isLoading) return <Loading />;
  if (!isNew && feed.error) return <ErrorState error={feed.error} retry={() => feed.refetch()} />;

  const last = progress ?? feed.data?.lastRun ?? null;
  const missingRequired = XML_REQUIRED_FIELDS.filter((k) => !clean(schema.fields[k]));
  const badRegex = schemaMaps(schema).some((m) => m?.ops?.some((o) => feedRegexError(o)));
  const canSave = !!name.trim() && !!schema.itemPath.trim() && !missingRequired.length && !badRegex;
  const dirty = !isNew && feed.data && JSON.stringify(cleanSchema(schema)) !== JSON.stringify(feed.data.schema);
  const pct = last && last.total ? Math.round((last.processed / last.total) * 100) : 0;

  return (
    <>
      <Link to="/xml-feeds" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft size={14} />{t("xml.back")}</Link>
      <PageHeader title={isNew ? t("xml.new") : feed.data?.name ?? ""} description={t("xml.edit.description")} guide="data#xml-urun-akislari"
        actions={!isNew && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setAskDelete(true)}><Trash2 size={14} />{t("xml.delete")}</Button>
            <Button onClick={() => setAskRun(true)} disabled={!!dirty || run.isPending} loading={run.isPending}><Play size={14} />{t("xml.run.button")}</Button>
          </div>
        )} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          {/* 1. source */}
          <Card title={t("xml.step.source")} description={t("xml.step.source.body")}>
            <div className="grid gap-4 md:grid-cols-2">
              <TextField label={t("xml.name")} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("xml.name.ph")} required />
              <SelectField label={t("xml.source.mode")} value={srcMode} onChange={(e) => setSrcMode(e.target.value as "url" | "file")}>
                <option value="url">{t("xml.source.url")}</option>
                <option value="file">{t("xml.source.file")}</option>
              </SelectField>
            </div>
            {srcMode === "url" ? (
              <TextField className="mt-4" label={t("xml.source.urlLabel")} hint={t("xml.source.urlHint")} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://tedarikci.com/xml/urunler.xml?token=…" />
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <input ref={fileInput} type="file" accept=".xml,application/xml,text/xml" className="sr-only" aria-label={t("xml.source.fileLabel")} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                <Button variant="secondary" onClick={() => fileInput.current?.click()}>{t("xml.source.choose")}</Button>
                <span className="text-sm text-muted">{file?.name ?? feed.data?.uploadName ?? t("xml.source.noFile")}</span>
              </div>
            )}
            <Button className="mt-4" variant="secondary" loading={inspect.isPending && !inspect.variables} onClick={() => inspect.mutate(false)}>{t("xml.inspect")}</Button>
            {info && (
              <p className="mt-3 text-sm text-muted" data-testid="xml-inspect-summary">{t("xml.inspect.summary", { root: info.root, items: info.itemCount, path: info.itemPath })}</p>
            )}
          </Card>

          {/* 2. structure */}
          <Card title={t("xml.step.structure")} description={t("xml.step.structure.body")}>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="xml-item" className="block text-[13px] font-medium">{t("xml.itemPath")} <span className="text-danger">*</span></label>
                <input id="xml-item" list="xml-item-list" className={cx(inputClass, "font-mono text-sm")} value={schema.itemPath} placeholder="Urunler/Urun" onChange={(e) => setSchema((s) => ({ ...s, itemPath: e.target.value }))} />
                <datalist id="xml-item-list">{info?.paths.map((p) => <option key={p.path} value={p.path}>{t("xml.count", { n: p.count })}</option>)}</datalist>
                <p className="text-xs text-muted">{t("xml.itemPath.hint")}</p>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="xml-variant" className="block text-[13px] font-medium">{t("xml.variantPath")}</label>
                <input id="xml-variant" list="xml-variant-list" className={cx(inputClass, "font-mono text-sm")} value={schema.variantPath ?? ""} placeholder="Varyantlar/Varyant" onChange={(e) => setSchema((s) => ({ ...s, variantPath: e.target.value }))} />
                <datalist id="xml-variant-list">{info?.variantCandidates.map((p) => <option key={p.path} value={p.path} />)}</datalist>
                <p className="text-xs text-muted">{t("xml.variantPath.hint")}</p>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="xml-group" className="block text-[13px] font-medium">{t("xml.groupBy")}</label>
                <input id="xml-group" list="xml-field-list" className={cx(inputClass, "font-mono text-sm")} value={schema.groupBy?.path ?? ""} placeholder="ModelKodu" onChange={(e) => setSchema((s) => ({ ...s, groupBy: e.target.value ? { path: e.target.value } : undefined }))} />
                <datalist id="xml-field-list">{itemPaths.filter((p) => p.sample).map((p) => <option key={p.path} value={p.path} />)}</datalist>
                <p className="text-xs text-muted">{t("xml.groupBy.hint")}</p>
              </div>
            </div>
          </Card>

          {/* 3. fields */}
          <Card title={t("xml.step.fields")} description={t("xml.step.fields.body")}>
            {!info && <Banner tone="neutral" className="mb-3">{t("xml.fields.inspectFirst")}</Banner>}
            <h3 className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted">{t("xml.fields.product")}</h3>
            {XML_PRODUCT_FIELDS.map((k) => (
              <MapEditor key={k} label={td(`xml.field.${k}`)} hint={hasKey(`xml.field.${k}.hint`) ? td(`xml.field.${k}.hint`) : undefined} required={(XML_REQUIRED_FIELDS as readonly string[]).includes(k)}
                map={schema.fields[k]} paths={pathsFor(k)} onChange={(m) => setField(k, m)} />
            ))}
            <h3 className="mt-5 text-xs font-semibold uppercase tracking-wide text-muted">{t("xml.fields.variant")}</h3>
            {XML_VARIANT_FIELDS.map((k) => (
              <MapEditor key={k} label={td(`xml.field.${k}`)} hint={hasKey(`xml.field.${k}.hint`) ? td(`xml.field.${k}.hint`) : undefined} required={(XML_REQUIRED_FIELDS as readonly string[]).includes(k)}
                map={schema.fields[k]} paths={pathsFor(k)} onChange={(m) => setField(k, m)} />
            ))}
            <h3 className="mt-5 text-xs font-semibold uppercase tracking-wide text-muted">{t("xml.fields.options")}</h3>
            <p className="text-xs text-muted">{t("xml.fields.options.hint")}</p>
            {(schema.options ?? []).map((o, i) => (
              <div key={i} className="mt-2 flex flex-wrap items-center gap-2">
                <input aria-label={t("xml.option.name")} className={cx(inputClass, "h-9 w-36 text-sm")} placeholder={t("xml.option.name")} value={o.name}
                  onChange={(e) => setSchema((s) => ({ ...s, options: s.options!.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) }))} />
                <select aria-label={t("xml.option.source", { n: i + 1 })} className={cx(inputClass, "h-9 min-w-0 flex-1 text-sm")} value={o.map.path ?? ""}
                  onChange={(e) => setSchema((s) => ({ ...s, options: s.options!.map((x, j) => (j === i ? { ...x, map: { path: e.target.value } } : x)) }))}>
                  <option value="">{t("xml.map.none")}</option>
                  {uniq([...varPaths, ...itemPaths]).filter((p) => p.sample).map((p) => <option key={p.path} value={p.path}>{p.path} — {p.sample.slice(0, 30)}</option>)}
                </select>
                <Button size="sm" variant="ghost" aria-label={t("xml.option.remove")} onClick={() => setSchema((s) => ({ ...s, options: s.options!.filter((_, j) => j !== i) }))}><X size={14} /></Button>
              </div>
            ))}
            {(schema.options ?? []).length < 5 && (
              <Button className="mt-2" size="sm" variant="secondary" onClick={() => setSchema((s) => ({ ...s, options: [...(s.options ?? []), { name: "", map: {} }] }))}><Plus size={14} />{t("xml.option.add")}</Button>
            )}
          </Card>

          {/* 4. preview */}
          <Card title={t("xml.step.preview")} description={t("xml.step.preview.body")}
            actions={<Button size="sm" loading={inspect.isPending && inspect.variables === true} disabled={!schema.itemPath || !!missingRequired.length || badRegex} onClick={() => inspect.mutate(true)}>{t("xml.preview")}</Button>}>
            {missingRequired.length > 0 && <Banner tone="warning">{t("xml.fields.missing", { fields: missingRequired.map((k) => td(`xml.field.${k}`)).join(", ") })}</Banner>}
            {info?.preview && (
              <>
                <p className="mb-3 text-sm" data-testid="xml-preview-summary">{t("xml.preview.summary", { items: info.preview.items, products: info.preview.products, variants: info.preview.variants, problems: info.preview.withProblems })}</p>
                <Table caption={t("xml.step.preview")} minWidth="46rem" head={[t("xml.col.action"), t("xml.field.nameTr"), t("xml.field.sku"), t("xml.field.price"), t("xml.field.stock"), t("xml.col.more")]}>
                  {info.preview.rows.map((r) => (
                    <tr key={r.key} className="border-t border-line align-top">
                      <Td><Badge tone={PLAN_TONE[r.plan.action]}>{td(`xml.plan.${r.plan.action}`)}</Badge>{r.plan.reason && <p className="mt-1 max-w-[14rem] text-xs text-danger">{r.plan.reason}</p>}</Td>
                      <Td><p className="font-medium">{r.nameTr || "—"}</p><p className="text-xs text-muted">{[r.brand, r.category].filter(Boolean).join(" · ")}</p></Td>
                      <Td className="font-mono text-xs">{r.variants.map((v) => <div key={v.sku}>{v.sku}{v.options ? ` (${Object.values(v.options).join(" / ")})` : v.title ? ` (${v.title})` : ""}</div>)}</Td>
                      <Td className="text-xs">{r.variants.map((v) => <div key={v.sku}>{v.price != null ? money(v.price) : "—"}</div>)}</Td>
                      <Td className="text-xs">{r.variants.map((v) => <div key={v.sku}>{v.stock ?? "—"}</div>)}</Td>
                      <Td className="text-xs text-muted">{t("xml.preview.more", { images: r.images.length })}{r.descriptionTr ? ` · ${r.descriptionTr.slice(0, 60)}…` : ""}</Td>
                    </tr>
                  ))}
                </Table>
              </>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          {/* settings */}
          <Card title={t("xml.step.settings")}>
            <div className="space-y-4">
              <SelectField label={t("xml.set.updateExisting")} value={settings.updateExisting ?? "all"} onChange={(e) => setSettings({ updateExisting: e.target.value as Settings["updateExisting"] })} hint={td(`xml.set.updateExisting.${settings.updateExisting ?? "all"}.hint`)}>
                <option value="all">{t("xml.set.updateExisting.all")}</option>
                <option value="priceStock">{t("xml.set.updateExisting.priceStock")}</option>
                <option value="none">{t("xml.set.updateExisting.none")}</option>
              </SelectField>
              <Toggle checked={settings.createNew ?? true} onChange={(v) => setSettings({ createNew: v })} label={t("xml.set.createNew")} hint={t("xml.set.createNew.hint")} />
              <SelectField label={t("xml.set.defaultStatus")} value={settings.defaultStatus ?? "draft"} onChange={(e) => setSettings({ defaultStatus: e.target.value as Settings["defaultStatus"] })} hint={t("xml.set.defaultStatus.hint")}>
                <option value="draft">{t("xml.set.status.draft")}</option>
                <option value="active">{t("xml.set.status.active")}</option>
              </SelectField>
              <SelectField label={t("xml.set.missing")} value={settings.missing ?? "keep"} onChange={(e) => setSettings({ missing: e.target.value as Settings["missing"] })} hint={t("xml.set.missing.hint")}>
                <option value="keep">{t("xml.set.missing.keep")}</option>
                <option value="zeroStock">{t("xml.set.missing.zeroStock")}</option>
                <option value="archive">{t("xml.set.missing.archive")}</option>
              </SelectField>
              <SelectField label={t("xml.set.priceUnit")} value={settings.priceUnit ?? "major"} onChange={(e) => setSettings({ priceUnit: e.target.value as Settings["priceUnit"] })}>
                <option value="major">{t("xml.set.priceUnit.major")}</option>
                <option value="minor">{t("xml.set.priceUnit.minor")}</option>
              </SelectField>
              <Toggle checked={settings.createCategories ?? false} onChange={(v) => setSettings({ createCategories: v })} label={t("xml.set.createCategories")} hint={t("xml.set.createCategories.hint")} />
              <SelectField label={t("xml.set.autoSync")} value={autoSync} onChange={(e) => setAutoSync(e.target.value as Sync)} hint={t("xml.set.autoSync.hint")}>
                <option value="off">{t("xml.sync.off")}</option>
                <option value="hourly">{t("xml.sync.hourly")}</option>
                <option value="daily">{t("xml.sync.daily")}</option>
              </SelectField>
              <Button className="w-full" disabled={!canSave} loading={save.isPending} onClick={() => save.mutate()}>{t("xml.save")}</Button>
              {dirty && <p className="text-xs text-warn">{t("xml.unsaved")}</p>}
            </div>
          </Card>

          {/* last run */}
          {!isNew && (
            <Card title={t("xml.lastRun")}>
              {!last ? <p className="text-sm text-muted">{t("xml.run.never")}</p> : (
                <div className="space-y-3 text-sm" data-testid="xml-last-run">
                  <div className="flex items-center gap-2"><Badge tone={runTone(last)}>{td(`xml.run.state.${last.state}`)}</Badge><span className="text-xs text-muted">{dateTime(last.finishedAt ?? last.startedAt)} · {td(`xml.run.trigger.${last.trigger}`)}</span></div>
                  {last.state === "running" && (
                    <div aria-label={t("xml.run.progress")} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-hover">
                      <div className="h-full bg-brand-600 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  )}
                  <p>{t("xml.run.counts", { processed: last.processed, total: last.total })}</p>
                  <ul className="grid grid-cols-2 gap-1 text-xs">
                    {(["created", "updated", "unchanged", "skipped", "missing"] as const).map((k) => <li key={k}><span className="text-muted">{td(`xml.run.${k}`)}:</span> <b>{last[k]}</b></li>)}
                  </ul>
                  {last.error && <Banner tone="danger">{last.error}</Banner>}
                  {last.errors.length > 0 && (
                    <details><summary className="cursor-pointer text-xs font-medium text-danger">{t("xml.run.errors", { n: last.errors.length })}</summary>
                      <ul className="mt-1 max-h-60 space-y-0.5 overflow-auto text-xs">{last.errors.map((e, i) => <li key={i}><code className="font-mono">{e.key}</code>: {e.message}</li>)}</ul>
                    </details>
                  )}
                  {last.state !== "done" && !run.isPending && feed.data?.lastRun && <Button size="sm" variant="secondary" onClick={() => run.mutate(true)}>{t("xml.run.resume")}</Button>}
                  {feed.data?.linkedProducts != null && <p className="text-xs text-muted">{t("xml.linked", { n: feed.data.linkedProducts })}</p>}
                </div>
              )}
            </Card>
          )}

          {/* schema JSON */}
          <Card title={t("xml.json")} description={t("xml.json.body")}>
            {json == null ? (
              <Button size="sm" variant="secondary" onClick={() => setJson(JSON.stringify(cleanSchema(schema), null, 2))}>{t("xml.json.show")}</Button>
            ) : (
              <>
                <TextArea label={t("xml.json")} className="h-72 font-mono text-xs" value={json} onChange={(e) => setJson(e.target.value)} />
                <div className="mt-2 flex gap-2">
                  <Button size="sm" onClick={() => { try { const v = JSON.parse(json) as XmlFeedSchemaInput; if (!v || typeof v.itemPath !== "string" || typeof v.fields !== "object") throw new Error(); setSchema({ ...EMPTY_SCHEMA, ...v }); setJson(null); toast.success(t("xml.json.applied")); } catch { toast.error(t("xml.json.invalid")); } }}>{t("xml.json.apply")}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setJson(null)}>{t("xml.json.close")}</Button>
                </div>
              </>
            )}
          </Card>
        </div>
      </div>

      <ConfirmDialog open={askRun} loading={run.isPending} title={t("xml.run.confirmTitle")} message={t("xml.run.confirmMessage")} confirmLabel={t("xml.run.button")}
        onConfirm={() => run.mutate(false)} onClose={() => { if (!run.isPending) setAskRun(false); }} />
      <ConfirmDialog open={askDelete} danger loading={del.isPending} title={t("xml.delete.confirmTitle")} message={t("xml.delete.confirmMessage")} confirmLabel={t("xml.delete")}
        onConfirm={() => del.mutate()} onClose={() => setAskDelete(false)} />
    </>
  );
}
