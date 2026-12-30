import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Files, ReceiptText, Search } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { documentsApi } from "@/documents/api";
import { versionLabel } from "@/documents/components/TemplateLibrary";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceProfileNames, workspaceSharedProfile, workspaceTableName } from "@/workspace/workspaceCache";
import { useInvoiceSource } from "@/modules/einvoicing/prepared/useInvoiceSource";
import { recordsApi } from "@/records/api";
import { RecordPickDialog } from "@/records/components/RecordPickDialog";
import { normalizeRecordId, recordIdFromResponse } from "@/records/lib/openExactRecord";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { invoiceTemplatesFromResponse, type InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { activeDraft, recordDocumentForTemplate, type DocumentRecordLike, type DocumentView } from "@/documents/lib/recordDocuments";
import { canonicalTableName } from "@/tables/lib/tableNames";
import { tableProfile } from "@/tables/lib/tableTarget";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";

export function RecordDocumentDialog({ initialProfile, initialTable, initialRecordId, onClose, onOpen }: {
  initialProfile: string;
  initialTable: string;
  initialRecordId: string;
  onClose: () => void;
  onOpen: (profile: string, id: string, table: string, view?: DocumentView) => void;
}) {
  const navigate = useNavigate();
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const tree = useWorkspaceResource(session?.profileTree);
  const profiles = Array.from(new Set([initialProfile, ...(tree ? workspaceProfileNames(tree) : ws.profiles)].filter(Boolean))).sort();
  const [profile, setProfile] = useState(initialProfile);
  const [table, setTable] = useState(initialTable);
  const [input, setInput] = useState(initialRecordId);
  const [record, setRecord] = useState(initialRecordId);
  const [picking, setPicking] = useState(false);
  const [templates, setTemplates] = useState<InvoiceTemplateSummary[]>([]);
  const [error, setError] = useState("");
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [opening, setOpening] = useState(false);
  const [reload, setReload] = useState(0);
  const [found, setFound] = useState<{ key: string; row: unknown; docs: DocumentRecordLike[] }>();
  const direct = !!initialRecordId && !!initialProfile && !!initialTable;
  const tables = Array.from(new Set(templates.map(template => template.inputTableName))).sort();
  const compatible = templates.filter(template => canonicalTableName(template.inputTableName) === canonicalTableName(table));
  const catalog = useMemo(() => profile ? session?.tableCatalog(profile) : undefined, [profile, session]);
  const entries = useWorkspaceResource(catalog)?.filter(item => workspaceTableName(item) === table);
  const entry = entries?.find(item => !item.global) ?? entries?.[0];
  const owner = tableProfile(entry, entry?.global ? workspaceSharedProfile(tree) : profile);
  const source = direct ? profile : entry && !owner.conflict && !owner.malformed ? owner.profile : "";
  const formatting = useRecordFormatting(source);
  const invoices = useInvoiceSource(source, table, record, true);
  const key = JSON.stringify([profile, source, table, record, reload]);
  const ready = found?.key === key ? found : undefined;
  const open = useActionGuard(key, session, ready, templates);

  useEffect(() => {
    void session?.profileTree.fetch().catch(() => {});
  }, [session]);
  useEffect(() => {
    if (!profile && profiles[0]) setProfile(profiles[0]);
  }, [profile, profiles[0]]);

  useEffect(() => {
    if (!profile || !catalog) { setLoadingTemplates(false); return; }
    let current = true;
    setLoadingTemplates(true);
    setTemplates([]);
    setError("");
    void Promise.all([documentsApi.listEnabledDocumentTemplates(profile), catalog.fetch()]).then(([response]) => {
      if (!current) return;
      const next = invoiceTemplatesFromResponse(response);
      setTemplates(next);
      if (!direct) setTable(value =>
        next.find(item => canonicalTableName(item.inputTableName) === canonicalTableName(value))?.inputTableName
        ?? (new Set(next.map(item => item.inputTableName)).size === 1 ? next[0].inputTableName : ""));
    }).catch(cause => { if (current) setError(translateError(cause)); })
      .finally(() => { if (current) setLoadingTemplates(false); });
    return () => { current = false; };
  }, [profile, catalog, direct, reload]);

  useEffect(() => {
    setFound(undefined);
    if (!record || !source || !table || loadingTemplates) return;
    if (!normalizeRecordId(record)) { setError(tr("documents-source-record-invalid")); return; }
    let current = true;
    void Promise.all([recordsApi.getRecord(source, table, record), documentsApi.listDocuments(profile, table, record)])
      .then(([response, result]) => {
        if (!current) return;
        if (recordIdFromResponse(response) !== record) throw new Error(tr("documents-source-record-invalid"));
        setFound({ key, row: response.row ?? response, docs: result.documents });
      }).catch(cause => { if (current) setError(translateError(cause)); });
    return () => { current = false; };
  }, [source, profile, table, record, key, loadingTemplates]);

  function prepare(template: InvoiceTemplateSummary) {
    if (!ready || !session?.isCurrent()) return;
    void open(async current => {
      setOpening(true);
      setError("");
      try {
        // The server resolves earlier versions of this template and serializes concurrent opens.
        const { document } = await documentsApi.getRecordDocument(profile, template.templateName, template.templateVersionId, record);
        if (!current() || !session.isCurrent()) return;
        if (!document) throw new Error(tr("documents-snapshot-not-found"));
        const existing = ready.docs.find(item => item.document_id === document.document_id);
        onOpen(profile, document.document_id, table, activeDraft(existing?.history) ? "draft" : undefined);
      } catch (cause) {
        if (current()) setError(translateError(cause));
      } finally { setOpening(false); }
    });
  }

  return <Dialog open onOpenChange={visible => { if (!visible && !opening) onClose(); }}>
    <DialogContent className="max-h-[92dvh] min-w-0 overflow-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>{tr("documents-workspace-create")}</DialogTitle>
        <DialogDescription>{direct ? `${profile} / ${table} · #${record}` : tr("documents-workspace-record-hint")}</DialogDescription>
      </DialogHeader>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {!direct && <>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="invoice-profile">{tr("print-invoice-profile")}</Label>
            <Select value={profile} disabled={opening || !profiles.length} onValueChange={value => {
              setProfile(value); setTemplates([]); setTable(""); setRecord(""); setInput(""); setError("");
            }}>
              <SelectTrigger className="w-full" id="invoice-profile"><SelectValue placeholder={tr("print-invoice-profile-placeholder")} /></SelectTrigger>
              <SelectContent>{profiles.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="invoice-table">{tr("documents-workspace-table")}</Label>
            <Select value={table} disabled={opening || loadingTemplates || !tables.length} onValueChange={value => {
              setTable(value); setRecord(""); setInput(""); setError("");
            }}>
              <SelectTrigger className="w-full" id="invoice-table"><SelectValue placeholder={tr("documents-workspace-table")} /></SelectTrigger>
              <SelectContent>{tables.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        {table && !loadingTemplates && !source && <ErrorAlert>{tr("print-invoice-table-identity-missing")}</ErrorAlert>}
        <form className="flex flex-wrap gap-2" onSubmit={event => {
          event.preventDefault();
          if (source && !opening && input.trim()) { setRecord(input.trim()); setError(""); }
        }}>
          <Button type="button" disabled={opening || !source || !table || loadingTemplates} onClick={() => setPicking(true)}>
            <Search />{tr("documents-workspace-pick")}
          </Button>
          <Input className="min-w-24 flex-1" value={input} inputMode="numeric" disabled={opening || !source || !table || loadingTemplates}
            aria-label={tr("print-invoice-record")} placeholder={tr("gui-record-id-e-g-42")}
            onChange={event => { setInput(event.target.value); setRecord(""); setError(""); }} />
          <Button variant="outline" type="submit" disabled={opening || !source || !input.trim() || loadingTemplates}>{tr("print-invoice-load-record")}</Button>
        </form>
        {picking && <RecordPickDialog open onOpenChange={setPicking} profile={source} targetTable={table} fieldName={table}
          onChoose={id => { setInput(id); setRecord(id); setError(""); }} />}
      </>}
      <div className="flex items-center justify-between gap-2 text-sm">
        <bdi className="min-w-0 break-words font-medium">{ready && [formatting.label(ready.row, "", table), `#${record}`].filter(Boolean).join(" · ")}</bdi>
        <RefreshButton loading={loadingTemplates} disabled={opening || !profile} onRefresh={() => setReload(n => n + 1)} />
      </div>
      {(loadingTemplates || record && !ready && !error && source) && <p role="status">{tr("msg-loading")}</p>}
      {ready && invoices.route && <Button disabled={opening} onClick={() => navigate(invoices.route!)}>
        <ReceiptText />{tr("documents-workspace-review-invoice")}
      </Button>}
      {ready && invoices.browse && <Button variant="outline" disabled={opening} onClick={() => navigate(invoices.browse!)}>
        <ReceiptText />{tr("documents-workspace-invoices")}
      </Button>}
      {!loadingTemplates && !error && !invoices.route && (!tables.length || table && !compatible.length) &&
        <p className="text-sm text-muted-foreground">{tr("record-documents-no-templates")}</p>}
      {ready && !invoices.pending && !(source === invoices.shared && invoices.route) && compatible.map(template => {
        const match = recordDocumentForTemplate(ready.docs, source, table, record, template.templateVersionId);
        const draft = match && (match.state === "draft" || !!activeDraft(match.raw.history));
        return <div key={template.templateVersionId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
          <span className="min-w-0 break-words">{template.templateName} · {template.format === "text" ? tr("text-template-title") : "Typst"} · {versionLabel(template)}</span>
          <Button size="sm" variant="outline" disabled={opening || !template.templateVersionId}
            onClick={() => match ? onOpen(profile, match.id, table, draft ? "draft" : match.version) : prepare(template)}>
            <Files />{tr(match ? draft ? "documents-workspace-continue" : "documents-latest"
              : template.existingTables ? "documents-workspace-prepare" : "gui-open")}
          </Button>
        </div>;
      })}
    </DialogContent>
  </Dialog>;
}
