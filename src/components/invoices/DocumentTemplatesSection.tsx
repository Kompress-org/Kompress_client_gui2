import { useEffect, useMemo, useState } from "react";
import { api, DEFAULT_TEXT_PDF_LAYOUT, type TextPdfLayout, type InvoiceTemplateFormat, type TextTemplateOutline } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { translate as tr, translateError } from "@/i18n";
import { moduleAllowsFieldType, moduleScope } from "@/lib/modules";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { ManagedTableKind, parseManagedTableKind } from "@/lib/protocolEnums";
import { linkTargetsFromCatalog } from "@/lib/linkProjections";
import { open } from "@tauri-apps/plugin-dialog";
import { CheckCircle2 } from "lucide-react";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/components/layout/Disclosure";
import { formatTemporal } from "@/lib/temporal";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { hasInvoiceRenderFunction } from "@/lib/invoiceHydration";
import { invoiceTemplatesFromResponse, type InvoiceTemplateSummary } from "@/lib/invoiceTemplates";
import { TextTemplateTestData } from "@/components/invoices/TextTemplateTestData";
import { TextTemplateEditor } from "@/components/invoices/TextTemplateEditor";
import { TextTemplateTables } from "@/components/invoices/TextTemplateTables";
import { InvoiceTemplateMappingEditor } from "@/components/invoices/InvoiceTemplateMappingEditor";
import type { InvoiceSourceTable } from "@/components/invoices/InvoiceTemplateMappingEditor";
import type { ApplyInvoiceTemplateMapping } from "@/lib/invoiceTemplateMapping";
import { uiText } from "@/lib/uiText";
import { MessageDialog } from "@/components/layout/MessageDialog";
import { RefreshButton } from "@/components/layout/RefreshButton";

const TYPE_DISPLAY_ORDER = [
  "text", "boolean", "money", "account", "accounting",
  "int", "bigint", "numeric", "temporal", "duration", "period", "phone",
  "iban", "email_address", "credit_card", "gtin", "link", "from",
];
const ACCOUNTING_TYPES = ["account", "accounting", "account_group", "account_balance_side", "account_statement_class", "account_currency", "account_revaluation_adjustment", "account_revaluation_gain", "account_revaluation_loss", "account_revaluation_policy", "account_revaluation_source", "account_revaluation_period", "accounting_payment_method"];

// "published" enables templates already in the library; "new" writes a text
// template from scratch; "import" starts from a template file.
export type DocumentTemplatesMode = "published" | "new" | "import";

export function DocumentTemplatesSection({ mode }: { mode: DocumentTemplatesMode }) {
  const ws = useWorkspace();
  const profile = ws.selectedProfile;
  const modules = useModuleConfiguration(moduleScope(profile));
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [columnTypes, setColumnTypes] = useState<string[]>([]);
  const [columnTypeMeta, setColumnTypeMeta] = useState<Record<string, any>>({});
  const [columnTypeGroups, setColumnTypeGroups] = useState<Record<string, string[]>>({});
  const [linkTargets, setLinkTargets] = useState<string[]>([]);
  const [invoiceSourceTables, setInvoiceSourceTables] = useState<InvoiceSourceTable[]>([]);
  // A profile uses one document provider; its templates are in that format.
  const documentFormat: InvoiceTemplateFormat | null = modules.configuration?.effective_modules.includes("documents_text")
    ? "text"
    : modules.configuration?.effective_modules.includes("documents_typst") ? "typst" : null;
  const [templateSetupSuccess, setTemplateSetupSuccess] = useState<{ name: string; table: string } | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [templateTable, setTemplateTable] = useState("");
  const [templatePath, setTemplatePath] = useState("");
  const [templateSource, setTemplateSource] = useState("");
  const [listRows, setListRows] = useState<Record<string, number>>({});
  const [positions, setPositions] = useState<Record<string, number>>({});
  const [values, setValues] = useState<Record<string, string>>({});
  const [textOutline, setTextOutline] = useState<TextTemplateOutline>({ tags: [], fields: [], problem: null });
  const [pdfLayout, setPdfLayout] = useState<TextPdfLayout>({ ...DEFAULT_TEXT_PDF_LAYOUT });
  const [pdfLayoutOpen, setPdfLayoutOpen] = useState(false);
  const [pdfLayoutOpened, setPdfLayoutOpened] = useState(false);
  const [textPdfUrl, setTextPdfUrl] = useState("");
  const [textPdfError, setTextPdfError] = useState("");
  const changedPdfLayout = pdfLayoutOpened && Object.keys(DEFAULT_TEXT_PDF_LAYOUT).some(
    (key) => pdfLayout[key as keyof TextPdfLayout] !== DEFAULT_TEXT_PDF_LAYOUT[key as keyof TextPdfLayout],
  ) ? pdfLayout : undefined;
  function resetTestData() {
    setPdfLayout({ ...DEFAULT_TEXT_PDF_LAYOUT }); setPdfLayoutOpen(false); setPdfLayoutOpened(false);
    setTextPdfUrl(""); setTextPdfError("");
    setListRows({}); setPositions({}); setValues({});
    if (documentFormat === "text") setTemplateSampleJson("{}");
    setTextOutline({ tags: [], fields: [], problem: null });
  }
  useEffect(() => { resetTestData(); }, [mode, profile]);
  const [importedTemplateFields, setImportedTemplateFields] = useState<string[]>([]);
  const [templateCompilerVersion, setTemplateCompilerVersion] = useState("");
  const [typstStatus, setTypstStatus] = useState<{ available: boolean; version: string; error: string } | null>(null);
  const [templateSampleJson, setTemplateSampleJson] = useState('{\n  "number": "INV-2026-001",\n  "issued_at": "2026-08-30",\n  "customer_name": "Example customer",\n  "items": []\n}');
  const [templatePreviewUrl, setTemplatePreviewUrl] = useState("");
  const [templatePreviewCompiler, setTemplatePreviewCompiler] = useState("");
  const [templatePreviewText, setTemplatePreviewText] = useState("");
  const [reviewedTemplateSignature, setReviewedTemplateSignature] = useState("");
  const [templateCatalogue, setTemplateCatalogue] = useState<InvoiceTemplateSummary[]>([]);
  const [templateCatalogueLoading, setTemplateCatalogueLoading] = useState(false);
  const [selectedCatalogueTemplateName, setSelectedCatalogueTemplateName] = useState("");
  const [enabledTemplateNames, setEnabledTemplateNames] = useState<Set<string>>(new Set());
  const [templateCatalogueError, setTemplateCatalogueError] = useState("");
  const [templateMapping, setTemplateMapping] = useState<{ fieldPaths: string[]; templateVersionId: string; versionLabel: string; templateName: string; inputTableName: string; candidate: boolean } | null>(null);

  const visibleColumnTypes = useMemo(() => columnTypes.filter((type) => {
    const members = columnTypeGroups[type] ?? [];
    const allowed = (member: string) => moduleAllowsFieldType(modules.configuration, member);
    return members.length ? members.some(allowed) : allowed(type);
  }), [columnTypeGroups, columnTypes, modules.configuration]);
  const selectedCatalogueTemplate = useMemo(
    () => templateCatalogue.find((candidate) => candidate.templateName === selectedCatalogueTemplateName),
    [templateCatalogue, selectedCatalogueTemplateName],
  );
  const isInvoiceTemplateEnabled = (name: string) => enabledTemplateNames.has(name.trim().toLocaleLowerCase());

  function clearTemplatePreview() {
    setTemplatePreviewUrl((current) => { if (current) URL.revokeObjectURL(current); return ""; });
    setTemplatePreviewCompiler("");
    setTemplatePreviewText("");
    setReviewedTemplateSignature("");
    setTemplateMapping(null);
  }

  useEffect(() => () => { if (templatePreviewUrl) URL.revokeObjectURL(templatePreviewUrl); }, [templatePreviewUrl]);

  useEffect(() => () => { if (textPdfUrl) URL.revokeObjectURL(textPdfUrl); }, [textPdfUrl]);

  useEffect(() => {
    let cancelled = false;
    setTextPdfUrl(""); setTextPdfError("");
    if (!pdfLayoutOpen || documentFormat !== "text" || mode === "published") return;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const text = await api.renderTextInvoice(templateSource, templateSampleJson);
          if (cancelled) return;
          const pdf = await api.renderTextPdf(text, pdfLayout);
          if (cancelled) return;
          setTextPdfUrl(URL.createObjectURL(new Blob([Uint8Array.from(pdf)], { type: "application/pdf" })));
        } catch (cause) { if (!cancelled) setTextPdfError(translateError(cause)); }
      })();
    }, 500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [pdfLayoutOpen, pdfLayout, templateSource, templateSampleJson, documentFormat, mode]);

  async function loadInvoiceCatalogue() {
    if (!profile) return;
    if (!documentFormat) {
      setTemplateCatalogue([]);
      setEnabledTemplateNames(new Set());
      return;
    }
    setTemplateCatalogueLoading(true);
    setTemplateCatalogueError("");
    try {
      const [catalogue, enabled] = await Promise.all([
        api.listDocumentTemplates(documentFormat, ""),
        api.listEnabledDocumentTemplates(profile),
      ]);
      setTemplateCatalogue(invoiceTemplatesFromResponse(catalogue));
      setEnabledTemplateNames(new Set(invoiceTemplatesFromResponse(enabled).map((template) => template.templateName.toLocaleLowerCase())));
    } catch (cause: any) {
      setTemplateCatalogueError(translateError(cause));
    } finally {
      setTemplateCatalogueLoading(false);
    }
  }

  async function reviewPublishedTemplate(template: InvoiceTemplateSummary) {
    setBusy(true); setError(""); setOk("");
    try {
      const fieldPaths = await api.parseInvoiceTemplateContract(template.sourceCode, template.format);
      setTemplateMapping({ fieldPaths, templateVersionId: template.templateVersionId, versionLabel: `v${template.version}`, templateName: template.templateName, inputTableName: template.inputTableName, candidate: false });
    } catch (cause: any) { setError(translateError(cause)); } finally { setBusy(false); }
  }

  async function pickInvoiceTemplate() {
    try {
      if (!documentFormat) throw new Error(tr("invoice-document-module-required"));
      const selected = await open({ filters: [documentFormat === "text" ? { name: "Text", extensions: ["txt"] } : { name: "Typst", extensions: ["typ"] }] });
      if (typeof selected !== "string") return;
      setBusy(true); setError(""); setOk("");
      const source = String(await api.renderTemplate(selected));
      const fieldPaths = documentFormat === "text" ? [] : await api.parseInvoiceTemplateContract(source, documentFormat);
      const filename = selected.split(/[\\/]/).at(-1)?.replace(/\.(typ|txt)$/i, "") ?? "invoice";
      const suggestedName = filename.toLocaleLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "invoice";
      setTemplatePath(selected);
      setTemplateSource(source);
      resetTestData();
      setImportedTemplateFields(fieldPaths);
      setSelectedCatalogueTemplateName("");
      setTemplateName(suggestedName);
      setTemplateTable(suggestedName);
      clearTemplatePreview();
      if (documentFormat !== "text") setOk(tr("invoice-import-read-success", { count: String(fieldPaths.length) }));
    } catch (cause: any) {
      setTemplatePath("");
      setTemplateSource("");
      resetTestData();
      setImportedTemplateFields([]);
      clearTemplatePreview();
      setError(translateError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function preflightInvoiceTemplate() {
    if (!templateSource) throw new Error(tr("invoice-import-required"));
    if (!templateName.trim() || !templateTable.trim()) throw new Error(tr("invoice-template-fields-required"));
    if (!documentFormat) throw new Error(tr("invoice-document-module-required"));
    if (documentFormat === "typst" && !hasInvoiceRenderFunction(templateSource)) throw new Error(tr("invoice-template-render-function-required"));
    let sample: unknown;
    try {
      sample = JSON.parse(templateSampleJson);
      if (!sample || typeof sample !== "object" || Array.isArray(sample)) throw new Error();
    } catch {
      throw new Error(tr("invoice-template-sample-json-invalid"));
    }
    let compilerVersion = "";
    if (documentFormat === "text") {
      setTemplatePreviewText(await api.renderTextInvoice(templateSource, JSON.stringify(sample)));
    } else {
      const rendered = await api.renderInvoicePdf(templateSource, JSON.stringify(sample));
      const bytes = Uint8Array.from(rendered.pdf);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      setTemplatePreviewUrl((current) => { if (current) URL.revokeObjectURL(current); return url; });
      compilerVersion = String(rendered.compiler_version ?? "").replace(/^typst\s+/i, "").trim();
      if (!compilerVersion) throw new Error(tr("invoice-template-compiler-version-missing"));
      setTemplatePreviewCompiler(compilerVersion);
      setTemplateCompilerVersion(compilerVersion);
    }
    const fieldPaths = await api.parseInvoiceTemplateContract(templateSource, documentFormat);
    return { format: documentFormat, source: templateSource, compilerVersion, fieldPaths, signature: `${documentFormat}\n${templateName.trim().toLocaleLowerCase()}\n${templateTable.trim().toLocaleLowerCase()}\n${compilerVersion}\n${JSON.stringify(sample)}\n${templateSource}\n${JSON.stringify(changedPdfLayout)}` };
  }

  async function previewInvoiceTemplate() {
    setBusy(true); setError(""); setOk("");
    try {
      const candidate = await preflightInvoiceTemplate();
      setReviewedTemplateSignature(candidate.signature);
      setTemplateMapping({ fieldPaths: candidate.fieldPaths, templateVersionId: "", versionLabel: tr("invoice-mapping-new-version"), templateName: templateName.trim(), inputTableName: templateTable.trim(), candidate: true });
      setOk(tr("invoice-template-preflight-ready"));
    } catch (cause: any) {
      clearTemplatePreview();
      setError(translateError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function applyReviewedTemplateMapping(mapping: ApplyInvoiceTemplateMapping) {
    if (!profile) throw new Error(tr("error-profile-required"));
    if (!templateMapping) return;
    setBusy(true); setError(""); setOk("");
    try {
      let versionId = templateMapping.templateVersionId;
      if (templateMapping.candidate) {
        if (isInvoiceTemplateEnabled(templateMapping.templateName)) throw new Error(tr("invoice-mapping-already-enabled"));
        const candidate = await preflightInvoiceTemplate();
        if (candidate.signature !== reviewedTemplateSignature) throw new Error(tr("invoice-template-review-required"));
        const registered: any = await api.registerInvoiceTemplate(templateName.trim(), templateTable.trim(), candidate.source, candidate.compilerVersion, candidate.format, candidate.format === "text" ? changedPdfLayout : undefined);
        const version = registered.template_version ?? registered.templateVersion;
        versionId = String(version?.id ?? version?.template_version_id ?? version?.templateVersionId ?? "");
      }
      if (!versionId || !/^\d+$/.test(versionId) || versionId === "0") throw new Error(tr("print-invoice-template-version-missing"));
      const response: any = await api.applyInvoiceTemplateTable(profile, templateMapping.templateName, versionId, mapping.tables, mapping.fieldBindings);
      if (!response.success) throw new Error(tr("msg-the-template-was-refused"));
      const root = (response.tables ?? []).find((generated: any) => !(generated.collection_path ?? generated.collectionPath));
      const rootTable = root?.table_name ?? root?.tableName ?? templateMapping.inputTableName;
      setTemplateSetupSuccess({ name: templateMapping.templateName, table: rootTable });
      setTemplateName("");
      setTemplateTable("");
      setTemplatePath("");
      setTemplateSource("");
      resetTestData();
      setImportedTemplateFields([]);
      setTemplateCompilerVersion("");
      setTemplateSampleJson("");
      setSelectedCatalogueTemplateName("");
      clearTemplatePreview();
      await loadInvoiceCatalogue();
      if (rootTable) ws.setSelectedTable(rootTable, profile);
    } catch (cause: any) {
      throw new Error(translateError(cause));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    if (!profile) return;
    setBusy(true); setError("");
    void Promise.all([api.getProfileDetails(profile), api.listColumnTypes(), api.getTableCatalog(profile)]).then(([details, types, catalog]) => {
      if (cancelled) return;
      const typeList: any[] = types.column_types ?? types.columnTypes ?? types ?? [];
      const typeMeta: Record<string, any> = {};
      const typeGroups: Record<string, string[]> = {};
      const offeredTypes = new Set<string>();
      typeList.forEach((candidate: any) => {
        const name = String(candidate?.name ?? candidate ?? "").trim().toLowerCase();
        if (!name) return;
        const meta = typeof candidate === "object" ? candidate : {};
        typeMeta[name] = meta;
        if (meta.declarable === false || meta.creation_only || meta.creationOnly) return;
        const catalogGroup = String(meta.group ?? "").trim().toLowerCase();
        const group = ACCOUNTING_TYPES.includes(name) ? "accounting" : catalogGroup;
        offeredTypes.add(group || name);
        if (group) typeGroups[group] = [...(typeGroups[group] ?? []), name];
      });
      offeredTypes.add("from");
      if (typeGroups.accounting) typeGroups.accounting.sort((left, right) => ACCOUNTING_TYPES.indexOf(left) - ACCOUNTING_TYPES.indexOf(right));
      const sortedTypes = Array.from(offeredTypes).sort((left, right) => {
        const leftIndex = TYPE_DISPLAY_ORDER.indexOf(left);
        const rightIndex = TYPE_DISPLAY_ORDER.indexOf(right);
        if (leftIndex === -1 && rightIndex === -1) return left.localeCompare(right);
        if (leftIndex === -1) return 1;
        if (rightIndex === -1) return -1;
        return leftIndex - rightIndex;
      });
      setColumnTypes(sortedTypes.length ? sortedTypes : ["text", "int", "numeric", "temporal", "boolean", "money", "link"]);
      setColumnTypeMeta(typeMeta);
      setColumnTypeGroups(typeGroups);
      setLinkTargets(linkTargetsFromCatalog(catalog, "", false));
      setInvoiceSourceTables((details.tables ?? []).filter((candidate: any) => parseManagedTableKind(candidate.table_kind ?? candidate.tableKind) === ManagedTableKind.Dynamic).map((candidate: any) => ({
        name: String(candidate.name),
        columns: (candidate.columns ?? []).map((column: any) => ({ name: String(column.name), fieldType: String(column.field_type ?? column.fieldType ?? "text") })),
      })));
    }).catch((cause: any) => {
      if (!cancelled) setError(translateError(cause));
    }).finally(() => {
      if (!cancelled) setBusy(false);
    });
    return () => { cancelled = true; };
  }, [profile]);

  useEffect(() => {
    void loadInvoiceCatalogue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, documentFormat]);

  useEffect(() => {
    api.getTypstStatus().then((status) => {
      setTypstStatus(status);
      if (status.available) setTemplateCompilerVersion((current) => current || status.version.replace(/^typst\s+/i, ""));
    }).catch(() => setTypstStatus(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  const detailsSection = (
    <section className="space-y-3 rounded-lg border p-4">
      <div>
        <h3 className="font-semibold">{mode === "new" ? tr("invoice-new-details-step-heading") : tr("invoice-details-step-heading")}</h3>
        <p className={uiText.hint}>{mode === "new" ? tr("invoice-new-details-step-description") : tr("invoice-details-step-description")}</p>
      </div>
      <div className="layout-fields grid gap-3">
        <div className="space-y-1">
          <Label htmlFor="invoice-template-name">{tr("invoice-template-name-placeholder")}</Label>
          <Input
            id="invoice-template-name"
            value={templateName}
            onChange={(e) => {
              setTemplateName(e.target.value);
              clearTemplatePreview();
            }}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="invoice-input-table">{tr("invoice-input-table-placeholder")}</Label>
          <Input
            id="invoice-input-table"
            value={templateTable}
            onChange={(e) => {
              setTemplateTable(e.target.value);
              clearTemplatePreview();
            }}
          />
        </div>
      </div>
    </section>
  );

  return (
    <div className="space-y-4">
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}
      {ok && (
        <FeedbackAlert tone="success" descriptionClassName="whitespace-pre-wrap">{ok}</FeedbackAlert>
      )}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap gap-3 sm:items-start">
            <div className="min-w-0 flex-1">
              <CardTitle>{tr("gui-table-from-invoice-template")}</CardTitle>
              <CardDescription>
                {documentFormat === "text" ? tr("gui-generates-a-table-family-from-a-text-invoice-template") : tr("gui-generates-a-table-family-from-a-typst-invoice-template-")}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {mode === "published" ? (
          <section className="space-y-3 rounded-lg border bg-muted p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{tr("invoice-use-published-heading")}</h3>
              <Badge variant="secondary">{templateCatalogue.length}</Badge>
              <RefreshButton className="ml-auto" label={tr("gui-refresh")} loading={templateCatalogueLoading} disabled={!profile} onRefresh={loadInvoiceCatalogue} />
            </div>
            <p className={uiText.hint}>{tr("invoice-use-published-description")}</p>
            <div className="flex flex-wrap gap-2">
              <Select
                value={selectedCatalogueTemplateName}
                onValueChange={(name) => {
                  const selected = templateCatalogue.find((candidate) => candidate.templateName === name);
                  if (!selected) return;
                  setSelectedCatalogueTemplateName(selected.templateName);
                  setTemplateCompilerVersion(selected.compilerVersion);
                  setTemplatePath("");
                  setTemplateSource("");
                  resetTestData();
                  setImportedTemplateFields([]);
                  setTemplateName("");
                  setTemplateTable("");
                  clearTemplatePreview();
                }}
              >
                <SelectTrigger className="min-w-0 flex-1">
                  <SelectValue placeholder={tr("invoice-select-published-template")} />
                </SelectTrigger>
                <SelectContent>
                  {templateCatalogue.map((template) => (
                    <SelectItem key={template.templateName} value={template.templateName}>
                      {template.templateName}
                      {" · v"}
                      {template.version}
                      {" · "}
                      {template.inputTableName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="secondary"
                disabled={busy || !selectedCatalogueTemplate || isInvoiceTemplateEnabled(selectedCatalogueTemplate.templateName)}
                onClick={() => selectedCatalogueTemplate && reviewPublishedTemplate(selectedCatalogueTemplate)}
              >
                {selectedCatalogueTemplate && isInvoiceTemplateEnabled(selectedCatalogueTemplate.templateName)
                  ? tr("invoice-template-enabled")
                  : tr("invoice-review-mapping")}
              </Button>
            </div>
            {selectedCatalogueTemplate && (
              <div className="flex flex-wrap gap-1.5 text-xs">
                <Badge variant={isInvoiceTemplateEnabled(selectedCatalogueTemplate.templateName) ? "default" : "outline"}>
                  {isInvoiceTemplateEnabled(selectedCatalogueTemplate.templateName) ? tr("invoice-template-enabled") : tr("invoice-template-not-enabled")}
                </Badge>
                <Badge variant="outline">
                  {selectedCatalogueTemplate.compilerVersion || tr("invoice-compiler-unspecified")}
                </Badge>
                {selectedCatalogueTemplate.sourceSha256 && (
                  <Badge variant="outline">
                    {"SHA-256 "}
                    {selectedCatalogueTemplate.sourceSha256.slice(0, 12)}
                    …
                  </Badge>
                )}
                {selectedCatalogueTemplate.createdAt && (
                  <span className="self-center text-muted-foreground">
                    {formatTemporal(selectedCatalogueTemplate.createdAt)}
                  </span>
                )}
              </div>
            )}
            {selectedCatalogueTemplate && (
              <Disclosure className="rounded-md border bg-background p-2 text-xs">
                <DisclosureTrigger className="cursor-pointer font-medium">
                  {tr("invoice-current-published-source", { version: String(selectedCatalogueTemplate.version) })}
                </DisclosureTrigger><DisclosureContent>
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words">
                  <code>{selectedCatalogueTemplate.sourceCode}</code>
                </pre>
              </DisclosureContent></Disclosure>
            )}
            {templateCatalogueError && (
              <p className="text-xs text-destructive">{templateCatalogueError}</p>
            )}
          </section>
          ) : (<>

          {mode === "new" && detailsSection}

          <section className="space-y-3 rounded-lg border p-4">
            {mode === "import" && (
              <div>
                <h3 className="font-semibold">{tr("invoice-import-step-heading")}</h3>
                <p className={uiText.hint}>{documentFormat === "text" ? tr("invoice-import-text-step-description") : tr("invoice-import-step-description")}</p>
              </div>
            )}
            {mode === "import" && (
              <Button type="button" onClick={pickInvoiceTemplate} disabled={busy || !documentFormat}>
                {documentFormat === "text" ? tr("invoice-import-text-file") : tr("invoice-import-typst-file")}
              </Button>
            )}
            {documentFormat === "text" && (mode === "new" || templatePath) && (
              <TextTemplateEditor
                value={templateSource}
                profile={profile}
                listRows={listRows}
                positions={positions}
                values={values}
                onOutline={setTextOutline}
                tables={invoiceSourceTables}
                onChange={(source) => { setTemplateSource(source); clearTemplatePreview(); }}
                onFieldsChange={setImportedTemplateFields}
                onSampleChange={setTemplateSampleJson}
                disabled={busy}
              />
            )}
            {!documentFormat && (
              <p className="text-xs text-warning-text">{tr("invoice-document-module-required")}</p>
            )}
            {templatePath && (
              <div className="space-y-1">
                <Label>{tr("invoice-imported-file")}</Label>
                <Input value={templatePath} readOnly className="font-mono text-xs" />
              </div>
            )}
            {documentFormat !== "text" && importedTemplateFields.length > 0 && (
              <div className="space-y-2 rounded-md bg-muted p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>
                    {tr("invoice-import-read-success", { count: String(importedTemplateFields.length) })}
                  </Badge>
                  <span className={uiText.hint}>
                    {tr("invoice-detected-fields-description")}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {importedTemplateFields.map((field) => (
                    <code key={field} className="rounded bg-background px-2 py-1 text-xs">{field}</code>
                  ))}
                </div>
              </div>
            )}
          </section>

          {mode !== "new" && detailsSection}

          {documentFormat === "text" && (mode === "new" || templatePath) && (
            <TextTemplateTestData outline={textOutline} sampleJson={templateSampleJson} listRows={listRows} positions={positions} values={values} setListRows={setListRows} setPositions={setPositions} setValues={setValues} disabled={busy} />
          )}

          {documentFormat === "text" && (mode === "new" || templatePath) && (
            <Disclosure open={pdfLayoutOpen} onOpenChange={(open) => { setPdfLayoutOpen(open); if (open) setPdfLayoutOpened(true); }} className="rounded-lg border p-4">
              <DisclosureTrigger className="font-semibold">{tr("text-template-pdf-heading")}</DisclosureTrigger>
              <DisclosureContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Label className="space-y-1">{tr("text-template-pdf-size")}
                    <Input type="number" min={6} max={24} step={1} value={pdfLayout.font_size_pt} disabled={busy} onChange={(event) => setPdfLayout((layout) => ({ ...layout, font_size_pt: Number(event.target.value) }))} />
                  </Label>
                  <Label className="space-y-1">{tr("text-template-pdf-paper")}
                    <Select value={pdfLayout.paper} disabled={busy} onValueChange={(paper) => { if (paper === "a4" || paper === "letter") setPdfLayout((layout) => ({ ...layout, paper })); }}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="a4">A4</SelectItem><SelectItem value="letter">Letter</SelectItem></SelectContent>
                    </Select>
                  </Label>
                  <Label className="space-y-1">{tr("text-template-pdf-orientation")}
                    <Select value={pdfLayout.orientation} disabled={busy} onValueChange={(orientation) => { if (orientation === "portrait" || orientation === "landscape") setPdfLayout((layout) => ({ ...layout, orientation })); }}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="portrait">{tr("text-template-pdf-portrait")}</SelectItem><SelectItem value="landscape">{tr("text-template-pdf-landscape")}</SelectItem></SelectContent>
                    </Select>
                  </Label>
                </div>
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">{tr("text-template-pdf-margins")}</legend>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {([["top", tr("text-template-pdf-top")], ["right", tr("text-template-pdf-right")], ["bottom", tr("text-template-pdf-bottom")], ["left", tr("text-template-pdf-left")]] as const).map(([side, label]) => (
                      <Label key={side} className="space-y-1">{label}
                        <Input type="number" min={0} max={60} step={1} value={pdfLayout[`margin_${side}_mm`]} disabled={busy} onChange={(event) => setPdfLayout((layout) => ({ ...layout, [`margin_${side}_mm`]: Number(event.target.value) }))} />
                      </Label>
                    ))}
                  </div>
                </fieldset>
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setPdfLayout({ ...DEFAULT_TEXT_PDF_LAYOUT })}>{tr("text-template-pdf-reset")}</Button>
                {textPdfError && <ErrorAlert>{textPdfError}</ErrorAlert>}
                {textPdfUrl && <object data={textPdfUrl} type="application/pdf" className="h-[clamp(28rem,60vh,50rem)] w-full"><p>{tr("print-invoice-preview-unavailable")}</p></object>}
              </DisclosureContent>
            </Disclosure>
          )}

          {documentFormat === "text" ? (
          <section className="space-y-3 rounded-lg border p-4">
            <Button type="button" onClick={previewInvoiceTemplate} disabled={busy || !templateSource || !templateName.trim() || !templateTable.trim()}>
              {tr("text-template-next")}
            </Button>
          </section>
          ) : (
          <section className="space-y-3 rounded-lg border p-4">
            <div>
              <h3 className="font-semibold">{tr("invoice-preview-step-heading")}</h3>
              <p className={uiText.hint}>{tr("invoice-preview-step-description")}</p>
            </div>
            <div>
              <Label htmlFor="invoice-template-sample">{tr("invoice-template-sample-data")}</Label>
              <p className={uiText.hint}>
                {tr("invoice-template-sample-data-description")}
              </p>
            </div>
            <Textarea
              id="invoice-template-sample"
              value={templateSampleJson}
              onChange={(event) => {
                setTemplateSampleJson(event.target.value);
                clearTemplatePreview();
              }}
              spellCheck={false}
              className="min-h-40 resize-y whitespace-pre font-mono text-xs"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={busy || !templateSource || !templateName.trim() || !templateTable.trim()}
                onClick={previewInvoiceTemplate}
              >
                {busy ? tr("print-invoice-rendering-pdf") : tr("invoice-template-preview-pdf")}
              </Button>
              {templatePreviewCompiler && (
                <span className={uiText.hint}>{templatePreviewCompiler}</span>
              )}
            </div>
            {(!templateSource || !templateName.trim() || !templateTable.trim()) && (
              <p className="text-xs text-warning-text">
                {tr("invoice-preview-disabled-hint")}
              </p>
            )}
            {templatePreviewUrl && (
              <div className="overflow-hidden rounded-lg border bg-muted">
                <object
                  data={templatePreviewUrl}
                  type="application/pdf"
                  className="h-[clamp(28rem,60vh,50rem)] w-full"
                >
                  <p className="p-4 text-sm text-muted-foreground">
                    {tr("print-invoice-preview-unavailable")}
                  </p>
                </object>
              </div>
            )}
            {templatePreviewText && (
              <pre className="max-h-[clamp(28rem,60vh,50rem)] overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-muted p-3 font-mono text-xs">
                {templatePreviewText}
              </pre>
            )}
            {(templatePreviewUrl || templatePreviewText) && templateMapping?.candidate && (
              <FeedbackAlert tone="info" descriptionClassName="space-y-2">
                  <p className="font-medium">{tr("invoice-preview-next-heading")}</p>
                  <p>{tr("invoice-preview-next-description")}</p>
                </FeedbackAlert>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={templateCompilerVersion}
                readOnly
                placeholder={tr("invoice-typst-version-placeholder")}
                className="w-full sm:w-[200px]"
              />
              {typstStatus && (
                <p className={`text-xs ${typstStatus.available ? "text-success-text" : "text-warning-text"}`}>
                  {typstStatus.available
                    ? tr("invoice-typst-ready", { version: typstStatus.version })
                    : tr("invoice-typst-unavailable", { error: typstStatus.error })}
                </p>
              )}
            </div>
          </section>
          )}

          {documentFormat === "text" ? (
          <Disclosure className="rounded-lg border bg-muted p-3 text-xs">
            <DisclosureTrigger className="cursor-pointer font-medium">{tr("invoice-text-format-help")}</DisclosureTrigger><DisclosureContent>
            <p className="mt-2 text-muted-foreground">{tr("invoice-text-format-description")}</p>
            <pre className="mt-2 overflow-x-auto rounded-lg border bg-background p-3">
              <code>{"Faktúra {{ cislo:10 }}\nOdberateľ: {{ adresar.Nazov }}\n{{ #polozky }}{{ nazov:20 }}{{ mnozstvo:5 }}\n{{ /polozky }}"}</code>
            </pre>
          </DisclosureContent></Disclosure>
          ) : (
          <Disclosure className="rounded-lg border bg-muted p-3 text-xs">
            <DisclosureTrigger className="cursor-pointer font-medium">{tr("invoice-contract-format-help")}</DisclosureTrigger><DisclosureContent>
            <p className="mt-2 text-muted-foreground">{tr("invoice-contract-format-description")}</p>
            <pre className="mt-2 overflow-x-auto rounded-lg border bg-background p-3">
              <code>
                #let komp_ac_fields = (&#10;  &quot;invoice.number&quot;,&#10;  &quot;items[].description&quot;,&#10;)&#10;&#10;#let komp_ac_render(data) = [&#10;  = Invoice #data.number&#10;]
              </code>
            </pre>
          </DisclosureContent></Disclosure>
          )}
          </>)}
        </CardContent>
      </Card>
      {templateMapping && documentFormat === "text" && templateMapping.candidate && (
        <TextTemplateTables
          key={`${templateMapping.inputTableName}:${templateMapping.fieldPaths.join("|")}`}
          fieldPaths={templateMapping.fieldPaths}
          inputTableName={templateMapping.inputTableName}
          profileName={profile}
          sourceTables={invoiceSourceTables}
          moduleMapping={{ modules: modules.configuration?.modules.filter((module) => modules.configuration!.effective_modules.includes(module.id)) ?? [], columnTypes: columnTypeMeta }}
          busy={busy}
          onSubmit={applyReviewedTemplateMapping}
        />
      )}
      {templateMapping && !(documentFormat === "text" && templateMapping.candidate) && (
        <InvoiceTemplateMappingEditor
          key={`${templateMapping.templateName}:${templateMapping.inputTableName}:${templateMapping.versionLabel}:${templateMapping.fieldPaths.join("|")}`}
          profileName={profile}
          templateName={templateMapping.templateName}
          inputTableName={templateMapping.inputTableName}
          templateVersionLabel={templateMapping.versionLabel}
          heading={templateMapping.candidate ? tr("invoice-mapping-step-heading") : tr("invoice-mapping-heading")}
          fieldPaths={templateMapping.fieldPaths}
          columnTypes={visibleColumnTypes}
          moduleMapping={{ modules: modules.configuration?.modules.filter((module) => modules.configuration!.effective_modules.includes(module.id)) ?? [], columnTypes: columnTypeMeta }}
          columnTypeGroups={columnTypeGroups}
          linkTargets={linkTargets}
          sourceTables={invoiceSourceTables}
          busy={busy}
          submitLabel={templateMapping.candidate ? tr("invoice-publish-and-apply") : tr("invoice-apply-mapping")}
          onSubmit={applyReviewedTemplateMapping}
        />
      )}
      <MessageDialog
        open={templateSetupSuccess !== null}
        onOpenChange={(open) => { if (!open) setTemplateSetupSuccess(null); }}
        title={(
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success-text" />
            {tr("invoice-setup-success-title")}
          </span>
        )}
        description={tr("invoice-setup-success-description", { name: templateSetupSuccess?.name ?? "", table: templateSetupSuccess?.table ?? "" })}
      />
    </div>
  );
}
