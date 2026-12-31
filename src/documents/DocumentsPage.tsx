import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Files, FileText, FolderOpen, ReceiptText } from "lucide-react";
import { canManage, canOpenTemplates, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { AddTemplateDialog } from "@/documents/add_template/AddTemplateDialog";
import { documentsApi } from "@/documents/api";
import { DocumentBrowser } from "@/documents/components/DocumentBrowser";
import { DocumentDetail } from "@/documents/components/DocumentDetail";
import { DocumentProfilePicker } from "@/documents/components/DocumentProfilePicker";
import { DocumentTemplatesSection, type TemplateLeaveRef } from "@/documents/components/DocumentTemplatesSection";
import { RecordDocumentDialog } from "@/documents/components/RecordDocumentDialog";
import { DocumentState, documentSourceKey, openedListEntry, readDocument, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import { documentTables } from "@/documents/lib/documentTables";
import type { InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { documentProfiles, type DocumentView } from "@/documents/lib/recordDocuments";
import { translate as tr, translateError } from "@/i18n";
import { invoiceReviewRoute, reviewReturnRoute } from "@/modules/einvoicing/prepared/review";
import { enabledModulesInTree } from "@/modules/shared/modules";
import { recordsApi } from "@/records/api";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { PageHeader } from "@/shared/layout/PageHeader";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";
import { Button } from "@/shared/ui/button";
import { TabsContent } from "@/shared/ui/tabs";
import { cn } from "@/shared/utils/utils";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { TableKindFilter } from "@/tables/table_kind_filter/TableKindFilter";
import { useTableKindFilter } from "@/tables/table_kind_filter/hiddenTableKinds";
import { inActiveProfile } from "@/workspace/profile_switch/activeProfile";
import { useWorkspace } from "@/workspace/store";
import { useModuleTree, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceSharedProfile } from "@/workspace/workspaceCache";

function Templates({ beforeLeave, onForm }: { beforeLeave: TemplateLeaveRef; onForm: (template?: InvoiceTemplateSummary) => void }) {
  const profile = useWorkspace((ws) => ws.selectedProfile);
  const session = useWorkspaceSession();
  const tree = useModuleTree(profile);
  const admin = useAuth(auth => canManage(auth.permissions, STRUCT_TABLE));
  const access = admin ? "admin" : "creator";
  const [params, setParams] = useSearchParams();
  const [handoff] = useState(() => ({ session, profile, params: new URLSearchParams(params) }));
  const [reset, setReset] = useState(0);
  const connection = useMemo(() => crypto.randomUUID(), [session]);
  useEffect(() => registerUnsavedDiscardHandler(() => setReset((value) => value + 1)), []);
  useEffect(() => {
    if (!params.has("editTemplate")) return;
    const next = new URLSearchParams(params);
    next.delete("editTemplate");
    setParams(next, { replace: true });
  }, [params, setParams]);
  // The server refuses to list the templates of global, so none are asked for until a profile is chosen.
  if (!session || !documentProfiles(tree, profile, profile).profile) return (
    <div className="space-y-4">
      <PageHeaderRow><PageHeader icon={<FileText />} title={tr("nav-document-templates")} /></PageHeaderRow>
      <DocumentProfilePicker help={tr("documents-choose-profile-templates")} />
    </div>
  );
  return <DocumentTemplatesSection key={JSON.stringify([connection, profile, reset, access])}
    access={access} onForm={onForm}
    beforeLeave={beforeLeave} handoff={admin && !reset && session === handoff.session && profile === handoff.profile ? handoff.params : undefined} />;
}

function useDocumentList(profile: string, table: string, refresh: number) {
  const scope = JSON.stringify([profile, table]);
  const [loadedScope, setLoadedScope] = useState("");
  const loaded = loadedScope === scope;
  const [docs, setDocs] = useState<DocumentSnapshot[]>([]);
  const [rows, setRows] = useState(new Map<string, { row_display_values?: string[]; row_display_columns?: string[] }>());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const formatting = useRecordFormatting(profile);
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
    setLoadedScope("");
    setDocs([]);
    setRows(new Map());
  }, [scope]);

  useEffect(() => {
    let cancelled = false;
    setError("");
    setBusy(!!profile);
    if (!profile) return;
    // A deep link may finish refreshing a draft before the list arrives.
    const opened = new Map<string, DocumentSnapshot>();
    openedWhileLoading.current = opened;
    void documentsApi.listDocuments(profile, table || null).then(async (response) => {
      if (cancelled) return;
      openedWhileLoading.current = null;
      const documents: DocumentSnapshot[] = response.documents.map((item: DocumentSnapshot) => {
        const doc = readDocument(item);
        const refreshed = opened.get(doc.document_id);
        return refreshed ? openedListEntry(doc, refreshed) : doc;
      });
      setDocs(documents);
      setLoadedScope(scope);
      setBusy(false);
      const sources = new Map(documents.flatMap((doc) => {
        const source = doc.source_records[0];
        return doc.state === DocumentState.Draft && source ? [[documentSourceKey(source), source] as const] : [];
      }));
      setRows((current) => new Map([...current].filter(([key]) => sources.has(key))));
      const entries = [...sources];
      for (let index = 0; index < entries.length && !cancelled; index += 8) {
        const batch = await Promise.all(entries.slice(index, index + 8).map(async ([key, source]) => {
          const row = await recordsApi.getRecord(source.profile_name || profile, source.table_name, source.record_id).catch(() => null);
          return [key, row?.row ?? row] as const;
        }));
        if (cancelled) return;
        setRows((current) => {
          const next = new Map(current);
          for (const [key, row] of batch) {
            if (row) next.set(key, row);
            else next.delete(key);
          }
          return next;
        });
      }
    }).catch((cause) => {
      if (cancelled) return;
      openedWhileLoading.current = null;
      setLoadedScope("");
      setDocs([]);
      setRows(new Map());
      setBusy(false);
      setError(translateError(cause));
    });
    return () => { cancelled = true; openedWhileLoading.current = null; };
  }, [profile, table, refresh, scope]);

  function name(doc: DocumentSnapshot) {
    const source = doc.source_records[0];
    if (!source) return `#${doc.document_id}`;
    const row = loaded && doc.state === DocumentState.Draft && rows.get(documentSourceKey(source));
    const label = row && formatting.labelParts(row, source.table_name).filter(Boolean).join(" · ");
    return label ? (table ? label : `${source.table_name} · ${label}`) : `${source.table_name} · #${source.record_id}`;
  }
  return { docs: loaded ? docs : [], name, busy, loaded, error, onOpened };
}

export default function DocumentsPage() {
  const ws = useWorkspace();
  const navigate = useNavigate();
  const canManageTemplates = useAuth((auth) => canOpenTemplates(auth.permissions, ws.selectedProfile));
  const [params, setParams] = useSearchParams();
  const section = canManageTemplates && params.get("section") === "templates" ? "templates" : "documents";
  const beforeLeave = useRef<TemplateLeaveRef["current"]>(null);
  const workspaceProfile = ws.selectedProfile;
  const address = params.get("profile");
  // An address of another profile shows this one's documents. Its document would be a different one here.
  const outside = !!address && !inActiveProfile(address, workspaceProfile);
  const requestedProfile = outside ? workspaceProfile : address || workspaceProfile;
  const tree = useModuleTree(requestedProfile);
  const profile = documentProfiles(tree, requestedProfile, workspaceProfile).profile;
  const shared = workspaceSharedProfile(tree);
  const invoices = tree && shared && enabledModulesInTree(tree, shared).includes("einvoicing");
  const returnToReview = invoices && reviewReturnRoute(params, ws.selectedProfile, shared);
  const table = profile === (ws.selectedProfileForTable || workspaceProfile) && ws.selectedTable !== "doc_runs" ? ws.selectedTable : "";
  const [sourceFilter, setSourceFilter] = useState({ profile: "", table: "" });
  const scopedTable = sourceFilter.profile === profile ? sourceFilter.table : "";
  const scope = scopedTable ? `${profile}/${scopedTable}` : profile;
  const [refresh, setRefresh] = useState(0);
  const [locked, setLocked] = useState(false);
  // Kept here, because saving into another profile selects it and loads the templates again.
  const [form, setForm] = useState<{ template?: InvoiceTemplateSummary }>();
  const [saved, setSaved] = useState(0);
  const selected = outside ? "" : params.get("document") ?? "";
  const revision = useMemo<DocumentView | undefined>(() => {
    if (params.has("issue")) return { issue: Number(params.get("issue")) };
    if (params.has("draft")) return "draft";
    return Number(params.get("revision")) || undefined;
  }, [params]);
  const lookup = !outside && params.has("lookup");
  const list = useDocumentList(section === "documents" ? profile : "", scopedTable, refresh);
  const hiddenKinds = useTableKindFilter(state => state.hidden);
  const hasTables = !!tree?.profiles?.find(item => item.name === profile)?.tables?.length;
  const sources = documentTables({ tree, profile, shared, documents: list.docs, inUse: [table, scopedTable], hidden: hiddenKinds });

  function leaveTemplates(leave: () => void) {
    // Nothing is open to be asked about while the templates wait for a profile.
    if (beforeLeave.current) beforeLeave.current(leave);
    else leave();
  }

  function select(id = "", version?: DocumentView, targetProfile = profile) {
    const next = new URLSearchParams();
    if (targetProfile !== workspaceProfile || id) next.set("profile", targetProfile);
    if (id) next.set("document", id);
    if (version === "draft") next.set("draft", "1");
    else if (typeof version === "object") next.set("issue", String(version.issue));
    else if (version) next.set("revision", String(version));
    setParams(next, { replace: true });
  }

  return (
    <PageLayout>
      <SectionSwitcher
        value={section}
        onSwitch={(next) => {
          const switchSection = () => setParams(next === "templates" ? { section: "templates" } : {}, { replace: true });
          if (section === "templates") leaveTemplates(switchSection);
          else switchSection();
        }}
        label={tr("nav-documents")}
        trailing={section === "templates" && returnToReview && (
          <Button variant="outline" size="sm" onClick={() => leaveTemplates(() => navigate(returnToReview))}>
            <ArrowLeft />{tr("documents-workspace-return")}
          </Button>
        )}
        sections={[
          { value: "documents", label: tr("nav-documents"), icon: <Files /> },
          { value: "templates", label: tr("nav-document-templates"), icon: <FileText />, hidden: !canManageTemplates, disabled: locked },
        ]}
      >
        <TabsContent value="documents" className="@container/workspace space-y-3">
          <PageHeaderRow>
            <PageHeader icon={<Files className="size-6 text-primary-text" />} title={tr("nav-documents")} hint={profile ? "documents-page-description" : undefined} hintArgs={{ scope }} description={scope} />
            <div className="flex flex-wrap items-center gap-2">
              {hasTables && <TableKindFilter />}
              {sources.length > 0 && (
                <Select value={scopedTable ? `table:${scopedTable}` : "profile"} disabled={locked} onValueChange={(value) => {
                  setSourceFilter({ profile, table: value === "profile" ? "" : value.slice(6) });
                  select();
                }}>
                  <SelectTrigger className="max-w-60" aria-label={tr("documents-scope")}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="profile">{tr("documents-whole-profile")}</SelectItem>
                    {sources.map(name => <SelectItem key={name} value={`table:${name}`}>{name}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
              <RefreshButton disabled={locked || !profile} loading={list.busy} onRefresh={() => setRefresh(n => n + 1)} />
              {invoices && <Button variant="outline" disabled={locked || !profile} onClick={() => navigate(invoiceReviewRoute(profile === shared ? "" : profile))}>
                <ReceiptText />{tr("documents-workspace-invoices")}
              </Button>}
              <Button disabled={locked || !profile} onClick={() => {
                const next = new URLSearchParams(params);
                next.set("lookup", "1");
                setParams(next, { replace: true });
              }}><FolderOpen />{tr("documents-workspace-create")}</Button>
            </div>
          </PageHeaderRow>
          {list.error && <ErrorAlert>{list.error}</ErrorAlert>}
          {!profile ? <DocumentProfilePicker help={tr("documents-choose-profile-help")} /> : (
            <div className={cn("grid min-w-0 items-start gap-3", selected && "@[51rem]/workspace:grid-cols-[17rem_minmax(0,1fr)]")}>
              <div className={cn("min-w-0", selected && "hidden @[51rem]/workspace:block")}>
                <DocumentBrowser key={profile} {...list} shared={shared} busy={list.busy && !list.loaded} disabled={locked || list.busy} selected={selected} onOpen={select} />
              </div>
              {selected && <DocumentDetail
                key={JSON.stringify([profile, selected, revision, refresh])}
                profile={profile} id={selected} revision={revision} name={list.name}
                onSelect={(version) => select(selected, version)}
                onBack={() => select()}
                onOpened={list.onOpened}
                onChanged={(view) => { select(selected, view); setRefresh((n) => n + 1); }}
                onLock={setLocked}
              />}
            </div>
          )}
          {lookup && profile && <RecordDocumentDialog
            initialProfile={requestedProfile} initialTable={params.get("table") || scopedTable || table} initialRecordId={params.get("record") ?? ""}
            onClose={() => select(selected, revision)}
            onOpen={(target, id, sourceTable, view) => {
              if (sourceTable !== scopedTable) setSourceFilter({ profile: target, table: "" });
              select(id, view, target);
              setRefresh((n) => n + 1);
            }}
          />}
        </TabsContent>
        {canManageTemplates && <TabsContent value="templates"><Templates key={JSON.stringify([ws.selectedProfile, saved])} beforeLeave={beforeLeave}
          onForm={template => setForm({ template })} /></TabsContent>}
      </SectionSwitcher>
      {form && <AddTemplateDialog template={form.template} onClose={() => setForm(undefined)}
        onSaved={() => { setForm(undefined); setSaved(n => n + 1); }} />}
    </PageLayout>
  );
}
