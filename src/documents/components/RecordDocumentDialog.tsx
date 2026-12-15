import { translate as tr, translateError } from "@/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { documentsApi } from "@/documents/api";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceProfileNames } from "@/workspace/workspaceCache";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { invoiceTemplatesFromResponse, type InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { canonicalTableName } from "@/tables/lib/tableNames";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Files } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";

export function RecordDocumentDialog({ initialProfile, initialTable, initialRecordId, onClose, onOpen }: {
  initialProfile: string;
  initialTable: string;
  initialRecordId: string;
  onClose: () => void;
  onOpen: (profile: string, id: string, revision: number, table: string) => void;
}) {
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const profileTree = useWorkspaceResource(session?.profileTree);
  const profiles = Array.from(new Set([initialProfile, ...(profileTree ? workspaceProfileNames(profileTree) : ws.profiles)].filter(Boolean))).sort();
  const [profile, setProfile] = useState(initialProfile);
  const [table, setTable] = useState(initialTable);
  const [recordId, setRecordId] = useState(initialRecordId);
  const [templates, setTemplates] = useState<InvoiceTemplateSummary[]>([]);
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState("");
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [reload, setReload] = useState(0);
  const request = useRef(0);
  const availableTables = Array.from(new Set(templates.map((template) => template.inputTableName))).sort();
  const compatibleTemplates = useMemo(() => templates.filter((template) =>
    canonicalTableName(template.inputTableName) === canonicalTableName(table)), [table, templates]);
  const selectedTemplate = compatibleTemplates.length === 1 ? compatibleTemplates[0]
    : compatibleTemplates.find((template) => template.templateName === chosen);
  const templateName = selectedTemplate?.templateName ?? "";

  useEffect(() => {
    void session?.profileTree.fetch().catch(() => {});
  }, [session]);
  useEffect(() => {
    if (!profile && profiles[0]) setProfile(profiles[0]);
  }, [profile, profiles[0]]);

  async function loadRecord(template: InvoiceTemplateSummary, id: string) {
    const current = ++request.current;
    setLoadingRecord(true);
    setError("");
    try {
      const { document } = await documentsApi.getRecordDocument(profile, template.templateName, template.templateVersionId, id);
      if (current !== request.current || !session?.isCurrent()) return;
      if (!document) throw new Error(tr("documents-snapshot-not-found"));
      onOpen(profile, document.document_id, document.version_number, template.inputTableName);
    } catch (cause) {
      if (current === request.current) setError(translateError(cause));
    } finally {
      if (current === request.current) setLoadingRecord(false);
    }
  }

  useEffect(() => {
    if (!profile) { setLoadingTemplates(false); return; }
    const current = ++request.current;
    setLoadingTemplates(true);
    setError("");
    setChosen("");
    void documentsApi.listEnabledDocumentTemplates(profile).then((response) => {
      if (current !== request.current) return;
      const next = invoiceTemplatesFromResponse(response);
      setTemplates(next);
      if (!initialRecordId) {
        setTable((current) => next.find((item) => canonicalTableName(item.inputTableName) === canonicalTableName(current))?.inputTableName
          ?? (new Set(next.map((item) => item.inputTableName)).size === 1 ? next[0].inputTableName : ""));
      }
      setLoadingTemplates(false);
      const matches = next.filter((item) => canonicalTableName(item.inputTableName) === canonicalTableName(initialTable));
      if (!reload && profile === initialProfile && initialRecordId && matches.length === 1) {
        void loadRecord(matches[0], initialRecordId);
      }
    }).catch((cause) => {
      if (current !== request.current) return;
      setLoadingTemplates(false);
      setError(translateError(cause));
    });
    return () => { request.current += 1; };
  }, [profile, reload, initialProfile, initialRecordId, initialTable]);

  const direct = !!initialRecordId && profile === initialProfile && table === initialTable;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr("documents-open-record")}</DialogTitle>
          <DialogDescription>{direct ? `${profile} / ${table} · #${recordId}` : tr("documents-record-hint")}</DialogDescription>
        </DialogHeader>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {direct ? (
          <div className="grid gap-2">
            {loadingTemplates || loadingRecord ? <p role="status">{tr("msg-loading")}</p> : <>
              {compatibleTemplates.length > 1 && <Label>{tr("print-invoice-template-placeholder")}</Label>}
              {compatibleTemplates.map((template) => (
                <Button key={template.templateVersionId} variant="outline" className="justify-start" onClick={() => void loadRecord(template, recordId)}>
                  <Files /><span className="truncate">{template.templateName} · v{template.version}</span>
                </Button>
              ))}
              {!compatibleTemplates.length && !error && <p className="text-sm">{tr("print-invoice-no-compatible-template")}</p>}
              <Button variant="ghost" onClick={onClose}>{tr("nav-documents")}</Button>
            </>}
          </div>
        ) : (
          <form className="grid gap-4" onSubmit={(event) => {
            event.preventDefault();
            if (selectedTemplate && recordId.trim() && !loadingRecord && !loadingTemplates) void loadRecord(selectedTemplate, recordId.trim());
          }}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="invoice-profile">{tr("print-invoice-profile")}</Label>
                <Select
                  value={profile}
                  onValueChange={(value) => { setProfile(value); setTable(""); setTemplates([]); setRecordId(""); setError(""); }}
                  disabled={loadingRecord || profiles.length === 0}
                >
                  <SelectTrigger className="w-full min-w-0" id="invoice-profile">
                    <SelectValue placeholder={tr("print-invoice-profile-placeholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {profiles.map((candidate) => (
                      <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invoice-table">{tr("print-invoice-table")}</Label>
                <Select
                  value={table}
                  onValueChange={(value) => { setTable(value); setRecordId(""); setChosen(""); setError(""); }}
                  disabled={loadingRecord || !profile || loadingTemplates || availableTables.length === 0}
                >
                  <SelectTrigger className="w-full min-w-0" id="invoice-table">
                    <SelectValue placeholder={tr("print-invoice-table-placeholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {availableTables.map((candidate) => (
                      <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Label htmlFor="invoice-template">{tr("print-invoice-template")}</Label>
                <RefreshButton
                  className="ml-auto"
                  label={tr("gui-refresh")}
                  loading={loadingTemplates}
                  disabled={loadingRecord || !profile}
                  onRefresh={() => setReload((n) => n + 1)}
                />
              </div>
              <Select
                value={templateName}
                onValueChange={setChosen}
                disabled={loadingRecord || !table || loadingTemplates || compatibleTemplates.length === 0}
              >
                <SelectTrigger className="w-full min-w-0" id="invoice-template">
                  <SelectValue placeholder={tr("print-invoice-template-placeholder")} />
                </SelectTrigger>
                <SelectContent>
                  {compatibleTemplates.map((template) => (
                    <SelectItem key={template.templateName} value={template.templateName}>
                      {template.templateName}
                      {" · v"}
                      {template.version}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!loadingTemplates && (!availableTables.length || table && !compatibleTemplates.length) && (
                <p className="text-xs text-warning-text">
                  {tr("print-invoice-no-compatible-template")}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invoice-record-id" className="flex items-center gap-1.5">{tr("print-invoice-record")}</Label>
              <div className="flex gap-2">
                <Input
                  id="invoice-record-id"
                  value={recordId}
                  onChange={(event) => setRecordId(event.target.value)}
                  placeholder={tr("gui-record-id-e-g-42")}
                  className="font-mono"
                  disabled={loadingRecord || !profile || !table || !selectedTemplate}
                />
                <Button
                  variant="secondary"
                  type="submit"
                  disabled={loadingRecord || loadingTemplates || !selectedTemplate || !recordId.trim()}
                >
                  <Files />
                  {loadingRecord ? tr("msg-loading") : tr("gui-open")}
                </Button>
              </div>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
