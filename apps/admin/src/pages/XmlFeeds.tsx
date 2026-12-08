import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FileCode2, Plus } from "lucide-react";
import type { XmlFeedRunResult } from "@openshelf/shared";
import { api } from "../lib/api";
import { dateTime } from "../lib/format";
import { useT } from "../i18n";
import { Badge, Card, EmptyState, ErrorState, Loading, PageHeader, Table, Td, type Tone } from "../components/ui";

export interface XmlFeedView {
  id: string; name: string; sourceUrl: string | null; uploadName: string | null; schema: unknown; autoSync: "off" | "hourly" | "daily";
  lastRun: XmlFeedRunResult | null; lastRunAt: string | null; linkedProducts?: number;
}

export const runTone = (r: XmlFeedRunResult | null): Tone => (!r ? "neutral" : r.state === "failed" ? "danger" : r.state === "running" ? "warning" : r.errors.length ? "warning" : "success");
const host = (u: string) => { try { return new URL(u).host; } catch { return u; } };

/** XML product feeds: supplier/marketplace XML files imported into the catalog with a transform schema. */
export default function XmlFeeds() {
  const { t, td } = useT();
  const q = useQuery({ queryKey: ["xml-feeds"], queryFn: () => api.get<{ items: XmlFeedView[] }>("/api/admin/xml-feeds") });
  const newBtn = <Link to="/xml-feeds/new" className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700"><Plus size={16} />{t("xml.new")}</Link>;
  return (
    <>
      <PageHeader title={t("xml.title")} description={t("xml.description")} guide="data#xml-urun-akislari" actions={newBtn} />
      <Card>
        {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} retry={() => q.refetch()} /> : !q.data?.items.length ? (
          <EmptyState icon={<FileCode2 size={20} />} title={t("xml.empty")} description={t("xml.emptyBody")} action={newBtn} />
        ) : (
          <Table caption={t("xml.title")} head={[t("xml.col.name"), t("xml.col.source"), t("xml.col.sync"), t("xml.col.lastRun"), t("xml.col.products")]}>
            {q.data.items.map((f) => (
              <tr key={f.id} className="border-t border-line">
                <Td><Link to={`/xml-feeds/${f.id}`} className="font-medium hover:underline">{f.name}</Link></Td>
                <Td className="text-muted">{f.sourceUrl ? host(f.sourceUrl) : f.uploadName ?? t("xml.source.none")}</Td>
                <Td><Badge tone={f.autoSync === "off" ? "neutral" : "info"}>{td(`xml.sync.${f.autoSync}`)}</Badge></Td>
                <Td>{f.lastRun ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge tone={runTone(f.lastRun)}>{td(`xml.run.state.${f.lastRun.state}`)}</Badge>
                    <span className="text-xs text-muted">{dateTime(f.lastRunAt)} · {t("xml.run.short", { created: f.lastRun.created, updated: f.lastRun.updated, skipped: f.lastRun.skipped })}</span>
                  </span>
                ) : <span className="text-muted">{t("xml.run.never")}</span>}</Td>
                <Td>{f.linkedProducts ?? 0}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
