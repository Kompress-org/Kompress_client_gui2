import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readFile, writeFile } from "@tauri-apps/plugin-fs";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { moduleScope } from "@/lib/modules";
import { formatLocalDateTime, formatTemporal } from "@/lib/temporal";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EntryKind, type Entry } from "./api";
import { VerifyChainBar } from "./VerifyChainBar";

const selectStyle = "h-9 rounded-md border border-input bg-background px-2";
const kinds = [[EntryKind.Any, "legal-archive-kind-any"], [EntryKind.Document, "legal-archive-kind-document"], [EntryKind.Xml, "legal-archive-kind-xml"], [EntryKind.File, "legal-archive-kind-file"]] as const;
const kindLabel = (kind: number) => tr(kinds.find(([value]) => value === kind)?.[1] ?? "legal-archive-kind-file");
const mediaTypes: Record<string, string> = { pdf: "application/pdf", xml: "application/xml", txt: "text/plain", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };
const textual = (mediaType: string) => mediaType.startsWith("text/") || mediaType.endsWith("/xml") || mediaType.endsWith("+xml");

export default function ArchivePage() {
  const profile = useWorkspace(s => s.selectedProfile); const auth = useAuth(); const connection = useConnection();
  return <ArchiveScope key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role, connection.endpoint])} profile={profile} />;
}

function ArchiveScope({ profile }: { profile: string }) {
  useTranslation();
  const modules = useModuleConfiguration(moduleScope(profile)); const blocked = moduleUnavailable(modules, "legal_archive");
  const [kind, setKind] = useState<number>(EntryKind.Any); const [entries, setEntries] = useState<Entry[]>([]);
  const [more, setMore] = useState(false); const [filter, setFilter] = useState("");
  const [opened, setOpened] = useState<Entry | null>(null); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const [chainRevision, setChainRevision] = useState(0);
  const alive = useRef(true); const maxEntryId = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function run(work: () => Promise<void>) {
    setBusy(true); setError("");
    try { await work(); } catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { if (alive.current) setBusy(false); }
  }
  async function load(before = 0) {
    const page = await api.archiveEntries(profile, kind, before);
    if (!alive.current) return;
    const newest = page[0]?.id ?? 0;
    if (newest > maxEntryId.current) { maxEntryId.current = newest; setChainRevision(n => n + 1); }
    setEntries(current => before ? [...current, ...page] : page); setMore(page.length === 100);
  }
  useEffect(() => { if (profile && !blocked) void run(() => load()); }, [profile, blocked, kind, modules.revision]);

  // Files are archived only when the user picks one; nothing goes in on its own.
  async function storeFile() {
    const path = await open({ multiple: false });
    if (typeof path !== "string") return;
    const name = path.split(/[\\/]/).pop() ?? path;
    const extension = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
    const entry = await api.archiveStoreFile(profile, { title: name, media_type: mediaTypes[extension] ?? "application/octet-stream", content: await readFile(path) });
    maxEntryId.current = Math.max(maxEntryId.current, entry.id); setChainRevision(n => n + 1);
    toast.success(tr("legal-archive-stored", { id: String(entry.id) })); await load();
  }
  async function openEntry(id: number) { setOpened(await api.archiveEntry(profile, id)); }
  async function saveEntry(entry: Entry) {
    const path = await save({ defaultPath: entry.title });
    if (path) await writeFile(path, Uint8Array.from(entry.content));
  }
  const needle = filter.trim().toLowerCase();
  const shown = needle ? entries.filter(entry => entry.title.toLowerCase().includes(needle) || entry.search_text.toLowerCase().includes(needle)) : entries;

  return <PageLayout>
    <PageHeader title={tr("legal-archive-title")} hint="legal-archive-description" />
    {profile && <ModuleNotice state={modules} module="legal_archive" />}
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {profile && !blocked && <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <select className={selectStyle} aria-label={tr("legal-archive-kind")} value={kind} onChange={e => setKind(Number(e.target.value))}>
          {kinds.map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}</select>
        <Input className="max-w-xs" placeholder={tr("legal-archive-filter")} value={filter} onChange={e => setFilter(e.target.value)} />
        <Button variant="outline" disabled={busy} onClick={() => run(storeFile)}>{tr("legal-archive-store-file")}</Button>
        <VerifyChainBar profile={profile} revision={chainRevision} disabled={busy} />
      </div>
      {shown.length === 0 && <p className="text-sm text-muted-foreground">{tr("legal-archive-empty")}</p>}
      <div className="grid gap-1">
        {shown.map(entry => <button key={entry.id} type="button" className="flex flex-wrap items-center gap-3 rounded-md border p-2 text-left text-sm hover:bg-muted" onClick={() => run(() => openEntry(entry.id))}>
          <span className="font-medium">{entry.title}</span><span className="text-muted-foreground">{kindLabel(entry.kind)}</span>
          <span className="text-muted-foreground">{entry.media_type}</span>
          {entry.source && <span className="text-muted-foreground">{entry.source.table_name} #{entry.source.record_id}</span>}
          {entry.retain_until && <span className="text-muted-foreground">{tr("legal-archive-retain-until", { date: formatTemporal(entry.retain_until) })}</span>}
          <span className="ml-auto text-muted-foreground">{formatLocalDateTime(entry.archived_at)}</span>
        </button>)}
      </div>
      {more && <Button variant="outline" disabled={busy} onClick={() => run(() => load(entries[entries.length - 1].id))}>{tr("legal-archive-more")}</Button>}
      {opened && <section className="grid gap-2 rounded-md border p-3">
        <div className="flex flex-wrap items-center gap-3"><h2 className="font-semibold">{opened.title}</h2>
          <span className="text-xs text-muted-foreground">SHA-256 {opened.content_sha256}</span>
          {opened.retain_until && <span className="text-xs text-muted-foreground">{tr("legal-archive-retain-until", { date: formatTemporal(opened.retain_until) })}</span>}
          <Button size="sm" className="ml-auto" onClick={() => run(() => saveEntry(opened))}>{tr("legal-archive-save")}</Button>
          <Button size="sm" variant="outline" onClick={() => setOpened(null)}>{tr("legal-archive-close")}</Button></div>
        {textual(opened.media_type) && <pre className="max-h-96 overflow-auto rounded-md bg-muted p-2 text-xs">{new TextDecoder().decode(Uint8Array.from(opened.content))}</pre>}
      </section>}
    </div>}
  </PageLayout>;
}
