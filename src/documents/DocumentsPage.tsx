import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronLeft, Ellipsis, FilePlus, Files, FileText, FileUp, FolderOpen, RefreshCw } from "lucide-react";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { documentsApi } from "@/documents/api";
import { DocumentBrowser } from "@/documents/components/DocumentBrowser";
import { DocumentDetail } from "@/documents/components/DocumentDetail";
import { DocumentTemplatesSection, type DocumentTemplatesMode } from "@/documents/components/DocumentTemplatesSection";
import { RecordDocumentDialog } from "@/documents/components/RecordDocumentDialog";
import { documentSourceKey, openedListEntry, readDocument, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import { createInvoiceSendings } from "@/documents/lib/invoiceSending";
import type { DocumentView } from "@/documents/lib/recordDocuments";
import { useInvoicesNeedingAction } from "@/documents/useInvoicesNeedingAction";
import { translate as tr, translateError } from "@/i18n";
import { einvoicingApi, onDeliveryChange } from "@/modules/einvoicing/api";
import { moduleScope } from "@/modules/shared/modules";
import { recordsApi } from "@/records/api";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { PageHeader } from "@/shared/layout/PageHeader";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";
import { Button } from "@/shared/ui/button";
import { TabsContent } from "@/shared/ui/tabs";
import { cn } from "@/shared/utils/utils";
import { useWorkspace } from "@/workspace/store";
import { useEnabledModules, useModuleConfiguration, useWorkspaceSession } from "@/workspace/useModuleConfiguration";

function Templates() {
  const profile = useWorkspace((ws) => ws.selectedProfile);
  const modules = useModuleConfiguration(moduleScope(profile));
  const canWrite = modules.configuration?.effective_modules.includes("documents_text");
  const [mode, setMode] = useState<DocumentTemplatesMode>("published");
  const active = mode === "new" && !canWrite ? "published" : mode;
  return (
    <div className="space-y-4">
      <PageHeaderRow>
        <PageHeader icon={<FileText />} title={active === "published" ? tr("nav-document-templates") : active === "new" ? tr("nav-new-document-template") : tr("nav-import-document-template")} />
        <div className="flex flex-wrap gap-2">
          {active === "published" ? <>
            <Button variant="outline" onClick={() => setMode("import")}><FileUp />{tr("nav-import-document-template")}</Button>
            {canWrite && <Button onClick={() => setMode("new")}><FilePlus />{tr("nav-new-document-template")}</Button>}
          </> : <Button variant="outline" onClick={() => setMode("published")}><ChevronLeft />{tr("nav-document-templates")}</Button>}
        </div>
      </PageHeaderRow>
      <DocumentTemplatesSection key={active} mode={active} />
    </div>
  );
}

function useSourceRows(profile: string, documents: DocumentSnapshot[], refresh: number) {
  const [rows, setRows] = useState(new Map<string, { row_display_values?: string[]; row_display_columns?: string[] }>());
  const requested = useRef(new Set<string>());
  useEffect(() => {
    requested.current = new Set();
    setRows(new Map());
  }, [profile, refresh]);
  useEffect(() => {
    const scope = requested.current;
    const sources = new Map(documents.flatMap((doc) => {
      const source = doc.source_records[0];
      return source ? [[documentSourceKey(source), source] as const] : [];
    }));
    const entries = [...sources].filter(([key]) => !scope.has(key));
    for (const [key] of entries) scope.add(key);
    void (async () => {
      for (let index = 0; index < entries.length && requested.current === scope; index += 8) {
        const batch = await Promise.all(entries.slice(index, index + 8).map(async ([key, source]) => {
          const row = await (source.row_version
            ? recordsApi.getRecordVersion(source.profile_name || profile, source.table_name, source.record_id, source.row_version)
            : recordsApi.getRecord(source.profile_name || profile, source.table_name, source.record_id)).catch(() => null);
          return [key, row?.row ?? row] as const;
        }));
        if (requested.current !== scope) return;
        setRows((current) => {
          const next = new Map(current);
          for (const [key, row] of batch) if (row) next.set(key, row);
          return next;
        });
      }
    })();
  }, [profile, documents]);
  useEffect(() => () => { requested.current = new Set(); }, []);
  return rows;
}

function useDocumentList(profile: string, table: string, refresh: number) {
  const [docs, setDocs] = useState<DocumentSnapshot[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const formatting = useRecordFormatting(profile);
  const session = useWorkspaceSession();
  const einvoicing = useEnabledModules(profile).includes("einvoicing");
  const sendings = useMemo(() => createInvoiceSendings(profile, einvoicing ? einvoicingApi.invoiceSendings : null),
    [profile, refresh, session, einvoicing]);
  useEffect(() => { void sendings.load(docs); }, [sendings, docs]);
  useEffect(() => onDeliveryChange((changedProfile) => {
    if (profile === changedProfile) void sendings.refresh();
  }), [profile, sendings]);
  const needingAction = useInvoicesNeedingAction(einvoicing ? profile : "", table, refresh, session);
  const listed = useMemo(() => [...docs, ...needingAction.invoices.map((item) => item.document)], [docs, needingAction.invoices]);
  const rows = useSourceRows(profile, listed, refresh);
  const openedWhileLoading = useRef<Map<string, DocumentSnapshot> | null>(null);
  const onOpened = useCallback((document: DocumentSnapshot) => {
    if (openedWhileLoading.current) {
      openedWhileLoading.current.set(document.document_id, document);
      return;
    }
    setDocs((current) => current.map((doc) =>
      doc.document_id === document.document_id ? openedListEntry(doc, document) : doc));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError("");
    setDocs([]);
    setTruncated(false);
    setBusy(!!profile);
    if (!profile) return;
    // A deep link may finish refreshing a draft before the list arrives.
    const opened = new Map<string, DocumentSnapshot>();
    openedWhileLoading.current = opened;
    void documentsApi.listDocuments(profile, table || null).then((response) => {
      if (cancelled) return;
      openedWhileLoading.current = null;
      const documents: DocumentSnapshot[] = response.documents.map((item: DocumentSnapshot) => {
        const doc = readDocument(item);
        const refreshed = opened.get(doc.document_id);
        return refreshed ? openedListEntry(doc, refreshed) : doc;
      });
      setDocs(documents);
      setTruncated(response.has_more);
      setBusy(false);
    }).catch((cause) => {
      if (!cancelled) { openedWhileLoading.current = null; setBusy(false); setError(translateError(cause)); }
    });
    return () => { cancelled = true; openedWhileLoading.current = null; };
  }, [profile, table, refresh]);

  function name(doc: DocumentSnapshot) {
    const source = doc.source_records[0];
    if (!source) return `#${doc.document_id}`;
    const row = rows.get(documentSourceKey(source));
    const label = row && formatting.labelParts(row, source.table_name).filter(Boolean).join(" · ");
    return label ? (table ? label : `${source.table_name} · ${label}`) : `${source.table_name} · #${source.record_id}`;
  }
  return { docs, truncated, name, busy, error, onOpened, sendings, needingAction };
}

export default function DocumentsPage() {
  const ws = useWorkspace();
  const canManageTemplates = useAuth((auth) => canManage(auth.permissions, STRUCT_TABLE));
  const [params, setParams] = useSearchParams();
  const section = canManageTemplates && params.get("section") === "templates" ? "templates" : "documents";
  const workspaceProfile = ws.selectedProfileForTable || ws.selectedProfile;
  const profile = params.get("profile") || workspaceProfile;
  const table = profile === workspaceProfile && ws.selectedTable !== "doc_runs" ? ws.selectedTable : "";
  const [wholeProfile, setWholeProfile] = useState(false);
  const scopedTable = wholeProfile ? "" : table;
  const scope = scopedTable ? `${profile}/${scopedTable}` : profile;
  const [refresh, setRefresh] = useState(0);
  const [locked, setLocked] = useState(false);
  const selected = params.get("document") ?? "";
  const revision = useMemo<DocumentView | undefined>(() => {
    if (params.has("issue")) return { issue: Number(params.get("issue")) };
    if (params.has("draft")) return "draft";
    return Number(params.get("revision")) || undefined;
  }, [params]);
  const lookup = params.has("lookup");
  const list = useDocumentList(section === "documents" ? profile : "", scopedTable, refresh);

  function select(id = "", version?: DocumentView, targetProfile = profile) {
    const next = new URLSearchParams();
    if (targetProfile !== workspaceProfile || id) next.set("profile", targetProfile);
    if (id) next.set("document", id);
    if (version === "draft") next.set("draft", "1");
    else if (typeof version === "object") next.set("issue", String(version.issue));
    else if (version) next.set("revision", String(version));
    setParams(next, { replace: true });
  }

  const listActions = (
    <>
      <DropdownMenuItem disabled={locked || list.busy || !profile} onSelect={() => setRefresh((n) => n + 1)}>
        <RefreshCw />{tr("gui-refresh")}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={locked} onSelect={() => {
        const next = new URLSearchParams(params);
        next.set("lookup", "1");
        setParams(next, { replace: true });
      }}>
        <FolderOpen />{tr("documents-open-record")}
      </DropdownMenuItem>
    </>
  );

  return (
    <PageLayout>
      <SectionSwitcher
        value={section}
        onSwitch={(next) => setParams(next === "templates" ? { section: "templates" } : {}, { replace: true })}
        label={tr("nav-documents")}
        sections={[
          { value: "documents", label: tr("nav-documents"), icon: <Files /> },
          { value: "templates", label: tr("nav-document-templates"), icon: <FileText />, hidden: !canManageTemplates, disabled: locked },
        ]}
      >
        <TabsContent value="documents" className="@container/workspace space-y-3">
          <PageHeaderRow>
            <PageHeader icon={<Files className="size-6 text-primary-text" />} title={tr("nav-documents")} hint="documents-page-description" hintArgs={{ scope }} description={scope} />
            <div className="flex flex-wrap items-center gap-2">
              {table && (
                <Select value={wholeProfile ? "profile" : "table"} disabled={locked} onValueChange={(value) => {
                  setWholeProfile(value === "profile");
                  select();
                }}>
                  <SelectTrigger aria-label={tr("documents-scope")}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="table">{tr("documents-current-table")}</SelectItem>
                    <SelectItem value="profile">{tr("documents-whole-profile")}</SelectItem>
                  </SelectContent>
                </Select>
              )}
              {(!selected || !profile) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button variant="outline"><Ellipsis />{tr("gui-more")}</Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">{listActions}</DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </PageHeaderRow>
          {list.error && <ErrorAlert>{list.error}</ErrorAlert>}
          {!profile ? <p className="text-sm text-muted-foreground">{tr("msg-choose-a-profile")}</p> : (
            <div className={cn("grid min-w-0 items-start gap-3", selected && "@[51rem]/workspace:grid-cols-[17rem_minmax(0,1fr)]")}>
              <div className={cn("min-w-0", selected && "hidden @[51rem]/workspace:block")}>
                <DocumentBrowser key={scope} {...list} disabled={locked} selected={selected} onOpen={(id, version) => select(id, version)} />
              </div>
              {selected && <DocumentDetail
                key={JSON.stringify([profile, selected, revision, refresh])}
                profile={profile} id={selected} revision={revision} name={list.name} listActions={listActions}
                onSelect={(version) => select(selected, version)}
                onBack={() => select()}
                sendings={list.sendings} onOpened={list.onOpened}
                onChanged={(view) => { select(selected, view); setRefresh((n) => n + 1); }}
                onLock={setLocked}
              />}
            </div>
          )}
          {lookup && <RecordDocumentDialog
            initialProfile={profile} initialTable={params.get("table") || table} initialRecordId={params.get("record") ?? ""}
            onClose={() => select(selected, revision)}
            onOpen={(target, id, sourceTable) => {
              if (sourceTable !== table) setWholeProfile(true);
              select(id, undefined, target);
              setRefresh((n) => n + 1);
            }}
          />}
        </TabsContent>
        {canManageTemplates && <TabsContent value="templates"><Templates /></TabsContent>}
      </SectionSwitcher>
    </PageLayout>
  );
}
