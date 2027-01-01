import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readFile, writeFile } from "@tauri-apps/plugin-fs";
import { legalArchiveApi } from "@/modules/legal_archive/api";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { moduleScope } from "@/modules/shared/modules";
import { formatLocalDateTime, formatTemporal } from "@/shared/temporal/temporal";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { PageLayout } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import type { Int64 } from "@/shared/utils/int64";
import { EntryKind, type Entry } from "./api";
import { VerifyChainBar } from "./VerifyChainBar";
import { EntryDetail } from "./EntryDetail";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { archivePickedFile } from "./archivePickedFile";

const selectStyle = "h-9 rounded-md border border-input bg-background px-2";
const kinds = [[EntryKind.Any, "legal-archive-kind-any"], [EntryKind.Document, "legal-archive-kind-document"], [EntryKind.Xml, "legal-archive-kind-xml"], [EntryKind.File, "legal-archive-kind-file"]] as const;
const kindLabel = (kind: number) => tr(kinds.find(([value]) => value === kind)?.[1] ?? "legal-archive-kind-file");

export default function ArchivePage() {
  const profile = useWorkspace(s => s.selectedProfile); const auth = useAuth(); const connection = useConnection();
  return <ArchiveScope key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role, connection.endpoint])} profile={profile} />;
}

function ArchiveScope({ profile }: { profile: string }) {
  useTranslation();
  const modules = useModuleConfiguration(moduleScope(profile)); const blocked = moduleUnavailable(modules, "legal_archive");
  const guardArchive = useActionGuard(profile, blocked, modules.revision);
  const [kind, setKind] = useState<number>(EntryKind.Any); const [entries, setEntries] = useState<Entry[]>([]);
  const [more, setMore] = useState(false); const [nextBeforeId, setNextBeforeId] = useState<Int64>("0");
  const [filter, setFilter] = useState(""); const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<Entry | null>(null); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const [chainRevision, setChainRevision] = useState(0);
  const alive = useRef(true); const request = useRef(0); const maxEntryId = useRef<Int64>("0");
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { const timer = setTimeout(() => setQuery(filter.trim()), 250); return () => clearTimeout(timer); }, [filter]);

  async function run(work: () => Promise<void>) {
    setBusy(true); setError("");
    try { await work(); } catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { if (alive.current) setBusy(false); }
  }
  // A fresh load supersedes every request still in flight; "load older" continues the current one.
  async function load(before?: Int64) {
    const ticket = before ? request.current : ++request.current;
    const page = await legalArchiveApi.archiveEntries(profile, kind, before, null, query);
    if (!alive.current || ticket !== request.current) return;
    const newest = page.entries[0]?.id ?? "0";
    if (BigInt(newest) > BigInt(maxEntryId.current)) { maxEntryId.current = newest; setChainRevision(n => n + 1); }
    setEntries(current => before ? [...current, ...page.entries] : page.entries);
    setMore(page.has_more); setNextBeforeId(page.next_before_id);
  }
  useEffect(() => { if (profile && !blocked) void run(() => load()); }, [profile, blocked, kind, query, modules.revision]);

  // Files are archived only when the user picks one; nothing goes in on its own.
  function storeFile() {
    return guardArchive(isCurrent => run(async () => {
      const path = await open({ multiple: false });
      if (typeof path !== "string") return;
      const entry = await archivePickedFile(profile, path, isCurrent, readFile, legalArchiveApi.archiveStoreFile);
      if (!entry || !isCurrent()) return;
      if (BigInt(entry.id) > BigInt(maxEntryId.current)) maxEntryId.current = entry.id;
      setChainRevision(n => n + 1);
      toast.success(tr("legal-archive-stored", { id: entry.id })); await load();
    }));
  }
  async function openEntry(id: Int64) { setOpened(await legalArchiveApi.archiveEntry(profile, id)); }
  async function saveEntry(entry: Entry) {
    const path = await save({ defaultPath: entry.title });
    if (path) await writeFile(path, Uint8Array.from(entry.content));
  }

  return <PageLayout>
    <PageHeader title={tr("legal-archive-title")} hint="legal-archive-description" />
    {profile && <ModuleNotice state={modules} module="legal_archive" />}
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {profile && !blocked && <div className="grid gap-4 max-sm:grid-cols-1">
      <div className="flex flex-wrap items-end gap-3">
        <select className={selectStyle} aria-label={tr("legal-archive-kind")} value={kind} onChange={e => setKind(Number(e.target.value))}>
          {kinds.map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}</select>
        <Input className="max-w-xs" placeholder={tr("legal-archive-filter")} value={filter} onChange={e => setFilter(e.target.value)} />
        <Button variant="outline" disabled={busy} onClick={() => void storeFile()}>{tr("legal-archive-store-file")}</Button>
        <VerifyChainBar profile={profile} revision={chainRevision} disabled={busy} />
      </div>
      {entries.length === 0 && <p className="text-sm text-muted-foreground">{tr("legal-archive-empty")}</p>}
      <div className="grid gap-1 max-sm:grid-cols-1">
        {entries.map(entry => <button key={entry.id} type="button" className="flex flex-wrap items-center gap-3 rounded-md border p-2 text-left text-sm hover:bg-muted" onClick={() => run(() => openEntry(entry.id))}>
          <span className="font-medium max-sm:min-w-0 max-sm:basis-full max-sm:break-all">{entry.title}</span><span className="text-muted-foreground">{kindLabel(entry.kind)}</span>
          <span className="text-muted-foreground">{entry.media_type}</span>
          {entry.source && <span className="text-muted-foreground">{entry.source.table_name} #{entry.source.record_id}</span>}
          {entry.retain_until && <span className="text-muted-foreground">{tr("legal-archive-retain-until", { date: formatTemporal(entry.retain_until) })}</span>}
          <span className="ml-auto text-muted-foreground">{formatLocalDateTime(entry.archived_at)}</span>
        </button>)}
      </div>
      {more && <Button variant="outline" disabled={busy} onClick={() => run(() => load(nextBeforeId))}>{tr("legal-archive-more")}</Button>}
      {opened && <EntryDetail entry={opened} busy={busy} onSave={entry => void run(() => saveEntry(entry))} onClose={() => setOpened(null)} />}
    </div>}
  </PageLayout>;
}
