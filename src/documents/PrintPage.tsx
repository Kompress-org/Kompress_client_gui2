import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { documentsApi } from "@/documents/api";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceProfileNames } from "@/workspace/workspaceCache";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { invoiceTemplatesFromResponse, type InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { canonicalTableName } from "@/tables/lib/tableNames";
import { Printer, Eye } from "lucide-react";
import { Hint } from "@/shared/ui/hint";
import { PageHeader } from "@/shared/layout/PageHeader";
import { RefreshButton } from "@/shared/layout/RefreshButton";

export default function PrintPage() {
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const profileTree = useWorkspaceResource(session?.profileTree);
  const nav = useNavigate();
  const workspaceProfile = ws.selectedProfileForTable || ws.selectedProfile;
  const workspaceTable = ws.selectedTable;
  // The workspace context is only the initial default; Print keeps its own explicit selection.
  const [profile, setProfile] = useState(workspaceProfile);
  const [table, setTable] = useState(workspaceTable);
  const [availableTables, setAvailableTables] = useState<string[]>([]);
  const activeRecord = ws.recordBuffers.find((buffer) => buffer.key === ws.activeRecordBufferKey);
  const initialRecordId = activeRecord?.profile === profile && activeRecord.table === table && !activeRecord.version
    ? String(activeRecord.id ?? "")
    : "";
  const [templates, setTemplates] = useState<InvoiceTemplateSummary[]>([]);
  const [templateName, setTemplateName] = useState("");
  const [recordId, setRecordId] = useState(initialRecordId);
  const [error, setError] = useState("");
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const templateRequest = useRef(0);
  const selectionRef = useRef(`${profile}\n${table}`);

  const availableProfiles = useMemo(
    () => Array.from(new Set([profile, workspaceProfile, ...(profileTree ? workspaceProfileNames(profileTree) : ws.profiles)].filter(Boolean))).sort(),
    [profile, workspaceProfile, profileTree, ws.profiles],
  );

  const compatibleTemplates = useMemo(
    () => templates.filter((template) => canonicalTableName(template.inputTableName) === canonicalTableName(table)),
    [table, templates],
  );
  const selectedTemplate = compatibleTemplates.find((template) => template.templateName === templateName);
  async function loadTemplates(targetProfile = profile) {
    const request = ++templateRequest.current;
    if (!targetProfile) {
      setTemplates([]);
      setAvailableTables([]);
      return;
    }
    setLoadingTemplates(true);
    setError("");
    try {
      const response = await documentsApi.listEnabledDocumentTemplates(targetProfile);
      if (request !== templateRequest.current) return;
      const next = invoiceTemplatesFromResponse(response);
      const tableNames = Array.from(new Set(next.map((template) => template.inputTableName).filter(Boolean))).sort();
      setTemplates(next);
      setAvailableTables(tableNames);
      setTable((current) => tableNames.includes(current)
        ? current
        : targetProfile === workspaceProfile && tableNames.includes(workspaceTable) ? workspaceTable : tableNames[0] ?? "");
    } catch (cause: any) {
      if (request !== templateRequest.current) return;
      setTemplates([]);
      setAvailableTables([]);
      setTable("");
      setTemplateName("");
      setError(translateError(cause));
    } finally {
      if (request === templateRequest.current) setLoadingTemplates(false);
    }
  }

  useEffect(() => {
    if (session?.isCurrent()) void session.profileTree.fetch().catch(() => undefined);
  }, [session]);

  useEffect(() => {
    if (!profile && availableProfiles[0]) setProfile(availableProfiles[0]);
  }, [availableProfiles, profile]);

  useEffect(() => {
    setTemplateName((current) => compatibleTemplates.some((template) => template.templateName === current)
      ? current
      : compatibleTemplates[0]?.templateName ?? "");
  }, [compatibleTemplates]);

  useEffect(() => {
    const selection = `${profile}\n${table}`;
    if (selectionRef.current === selection) return;
    selectionRef.current = selection;
    const automaticRecordId = activeRecord?.profile === profile && activeRecord.table === table && !activeRecord.version
      ? String(activeRecord.id ?? "")
      : "";
    setRecordId(automaticRecordId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, table]);

  useEffect(() => {
    void loadTemplates(profile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  function selectProfile(value: string) {
    if (value === profile) return;
    setProfile(value);
    setTable("");
    setTemplates([]);
    setAvailableTables([]);
    setTemplateName("");
    setRecordId("");
  }

  function selectTable(value: string) {
    if (value === table) return;
    setTable(value);
    const automaticRecordId = activeRecord?.profile === profile && activeRecord.table === value && !activeRecord.version
      ? String(activeRecord.id ?? "")
      : "";
    setRecordId(automaticRecordId);
  }

  async function loadRecord() {
    if (!selectedTemplate || !session?.isCurrent()) return;
    setLoadingRecord(true);
    setError("");
    try {
      const { document } = await documentsApi.getRecordDocument(
        profile, selectedTemplate.templateName, selectedTemplate.templateVersionId, recordId.trim(),
      );
      if (!session.isCurrent()) return;
      if (!document) throw new Error(tr("documents-snapshot-not-found"));
      const query = new URLSearchParams({ profile, document: document.document_id, revision: String(document.version_number) });
      nav(`/documents?${query}`);
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setLoadingRecord(false);
    }
  }

  return (
    <PageLayout>
      <PageHeaderRow>
        <PageHeader
          icon={<Printer className="h-6 w-6 text-primary-text" />}
          title={tr("print-invoice-title")}
          hint="print-invoice-subtitle"
        />
        {profile && table && (
          <Badge variant="secondary" className="ml-auto">{profile} / {table}</Badge>
        )}
      </PageHeaderRow>
      {error && (
        <Alert variant="destructive">
          <AlertTitle>{tr("msg-error")}</AlertTitle>
          <AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription>
        </Alert>
      )}
      <div className="grid min-w-0 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">{tr("print-invoice-source-heading")}<Hint id="print-invoice-source-description" /></CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="layout-fields grid gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="invoice-profile">{tr("print-invoice-profile")}</Label>
                <Select
                  value={profile}
                  onValueChange={selectProfile}
                  disabled={loadingRecord || availableProfiles.length === 0}
                >
                  <SelectTrigger id="invoice-profile">
                    <SelectValue placeholder={tr("print-invoice-profile-placeholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {availableProfiles.map((candidate) => (
                      <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invoice-table">{tr("print-invoice-table")}</Label>
                <Select
                  value={table}
                  onValueChange={selectTable}
                  disabled={loadingRecord || !profile || loadingTemplates || availableTables.length === 0}
                >
                  <SelectTrigger id="invoice-table">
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
                  onRefresh={loadTemplates}
                />
              </div>
              <Select
                value={templateName}
                onValueChange={setTemplateName}
                disabled={loadingRecord || !table || loadingTemplates || compatibleTemplates.length === 0}
              >
                <SelectTrigger id="invoice-template">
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
              {!loadingTemplates && compatibleTemplates.length === 0 && (
                <p className="text-xs text-warning-text">
                  {tr("print-invoice-no-compatible-template")}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invoice-record-id" className="flex items-center gap-1.5">{tr("print-invoice-record")}<Hint id="print-invoice-current-record-hint" /></Label>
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
                  onClick={loadRecord}
                  disabled={loadingRecord || !selectedTemplate || !recordId.trim()}
                >
                  <Eye />
                  {loadingRecord ? tr("msg-loading") : tr("record-documents-open-in-documents")}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </PageLayout>
  );
}
