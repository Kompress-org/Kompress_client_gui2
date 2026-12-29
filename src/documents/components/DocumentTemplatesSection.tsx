import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useState, type RefObject } from "react";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { confirmUnsavedChanges } from "@/shared/utils/unsaved";
import { allowMappingPreview, documentTemplateEdited, templateMappingKey } from "@/documents/lib/templateDraft";
import { documentsApi, DEFAULT_TEXT_PDF_LAYOUT, type TextPdfLayout, type InvoiceTemplateFormat, type TextTemplateOutline } from "@/documents/api";
import { tablesApi } from "@/tables/api";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError } from "@/i18n";
import { moduleAllowsFieldType, moduleScope } from "@/modules/shared/modules";
import { useModuleConfiguration, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { ManagedTableKind, parseManagedTableKind } from "@/shared/utils/protocolEnums";
import { linkTargetsFromCatalog } from "@/tables/lib/linkProjections";
import { open } from "@tauri-apps/plugin-dialog";
import { CheckCircle2 } from "lucide-react";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { TextPdfLayoutEditor } from "./TextPdfLayoutEditor";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { Label } from "@/shared/ui/label";
import { Hint } from "@/shared/ui/hint";
import { changedList, hasInvoiceRenderFunction, matchesSavedTables, matchTextTemplateTables, startTable, type ExistingTextTables, type TableMatch } from "@/documents/lib/invoiceHydration";
import { closingPostings, type PostingChoice, invoiceTemplatesFromResponse, publishedTextTables, textTemplateNotice, unboundFields, type InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { activateDocumentTemplate } from "@/documents/lib/templateActivation";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { TextTemplateTestData } from "@/documents/components/TextTemplateTestData";
import { TextTemplateEditor } from "@/documents/components/TextTemplateEditor";
import { ExistingTextTemplateTables, TextTemplateTables } from "@/documents/components/TextTemplateTables";
import { InvoiceTemplateMappingEditor } from "@/documents/components/InvoiceTemplateMappingEditor";
import type { InvoiceSourceTable } from "@/documents/components/InvoiceTemplateMappingEditor";
import type { ApplyInvoiceTemplateMapping } from "@/documents/lib/invoiceTemplateMapping";
import { invoiceTableRole, invoiceTables, type InvoiceTables } from "@/modules/einvoicing/printed/tables";
import { requestConfirm } from "@/shared/utils/confirmService";
import { toast } from "sonner";
import { uiText } from "@/shared/utils/uiText";
import { MessageDialog } from "@/shared/layout/MessageDialog";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { PdfViewer } from "@/shared/pdf/PdfViewer";

const TYPE_DISPLAY_ORDER = [
  "text", "boolean", "money", "account", "accounting",
  "int", "bigint", "numeric", "temporal", "duration", "period", "phone",
  "iban", "email_address", "credit_card", "gtin", "link", "from",
];
const ACCOUNTING_TYPES = ["account", "accounting", "account_group", "account_balance_side", "account_statement_class", "account_currency", "account_revaluation_adjustment", "account_revaluation_gain", "account_revaluation_loss", "account_revaluation_policy", "account_revaluation_source", "account_revaluation_period", "accounting_payment_method"];

// "published" enables templates already in the library; "new" writes a text
// template from scratch; "import" starts from a template file.
export type DocumentTemplatesMode = "published" | "new" | "import";
export type TemplateLeaveRef = RefObject<((leave: () => void) => void) | null>;

export function DocumentTemplatesSection({ mode: pageMode, beforeLeave, initialTemplate, onAttached }: {
  mode: DocumentTemplatesMode;
  beforeLeave: TemplateLeaveRef;
  initialTemplate: string;
  onAttached(name: string): void;
}) {
  const [editing, setEditing] = useState<InvoiceTemplateSummary>();
  const mode = editing ? (editing.format === "text" ? "new" : "import") : pageMode;
  const ws = useWorkspace();
  const profile = ws.selectedProfile;
  const session = useWorkspaceSession();
  const modules = useModuleConfiguration(moduleScope(profile));
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [postingTables, setPostingTables] = useState<Parameters<typeof closingPostings>[0]>([]);
  const [columnTypes, setColumnTypes] = useState<string[]>([]);
  const [columnTypeMeta, setColumnTypeMeta] = useState<Record<string, any>>({});
  const [columnTypeGroups, setColumnTypeGroups] = useState<Record<string, string[]>>({});
  const [linkTargets, setLinkTargets] = useState<string[]>([]);
  const [tableRevision, setTableRevision] = useState(0);
  const [invoiceLoadError, setInvoiceLoadError] = useState("");
  // Names also go on through the tables of modules. New tables are mapped to the profile's own.
  const [linkedTables, setLinkedTables] = useState<InvoiceSourceTable[]>([]);
  const invoiceSourceTables = useMemo(() => linkedTables.filter((table) => !table.linkOnly), [linkedTables]);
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
  const [pdfPreviewText, setPdfPreviewText] = useState("");
  function resetTestData() {
    setPdfLayout({ ...DEFAULT_TEXT_PDF_LAYOUT }); setPdfLayoutOpen(false); setPdfLayoutOpened(false);
    setListRows({}); setPositions({}); setValues({});
    if (documentFormat === "text") setTemplateSampleJson("{}");
    setTextOutline({ tags: [], fields: [], problem: null });
  }
  useEffect(() => {
    resetTestData();
    if (editing?.pdfLayout) {
      setPdfLayout(editing.pdfLayout);
      setPdfLayoutOpened(true);
    }
  }, [editing, profile]);
  useEffect(() => { setEditing(undefined); clearTemplatePreview(); }, [profile]);
  const [importedTemplateFields, setImportedTemplateFields] = useState<string[]>([]);
  const [createTables, setCreateTables] = useState(false);
  const [templateCompilerVersion, setTemplateCompilerVersion] = useState("");
  const [typstStatus, setTypstStatus] = useState<{ available: boolean; version: string; error: string } | null>(null);
  const [templateSampleJson, setTemplateSampleJson] = useState('{\n  "number": "INV-2026-001",\n  "issued_at": "2026-08-30",\n  "customer_name": "Example customer",\n  "items": []\n}');
  const [defaultSample] = useState(templateSampleJson);
  const [templatePreviewUrl, setTemplatePreviewUrl] = useState("");
  const [templatePreviewCompiler, setTemplatePreviewCompiler] = useState("");
  const [templatePreviewText, setTemplatePreviewText] = useState("");
  const [reviewedTemplateSignature, setReviewedTemplateSignature] = useState("");
  const [templateCatalogue, setTemplateCatalogue] = useState<InvoiceTemplateSummary[]>([]);
  const [templateCatalogueLoading, setTemplateCatalogueLoading] = useState(false);
  const [selectedCatalogueTemplateName, setSelectedCatalogueTemplateName] = useState(initialTemplate);
  const [enabledTemplates, setEnabledTemplates] = useState<InvoiceTemplateSummary[]>([]);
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
  const page = useMemo(() => ({ active: true }), [session, profile, pageMode]);
  useEffect(() => {
    page.active = true;
    return () => { page.active = false; };
  }, [page]);
  const activationBusy = busy || templateCatalogueLoading;
  const enabledTemplate = (name: string) => enabledTemplates.find((item) => item.templateName.toLocaleLowerCase() === name.trim().toLocaleLowerCase());
  const selectedEnabled = selectedCatalogueTemplate && enabledTemplate(selectedCatalogueTemplate.templateName);
  const catalogueMatch = useMemo(() => mode === "published" && !selectedEnabled
    ? publishedTextTables(selectedCatalogueTemplate, profile, linkedTables) : null,
    [mode, selectedEnabled, selectedCatalogueTemplate, profile, linkedTables]);
  const updating = templateMapping?.candidate && enabledTemplate(templateMapping.templateName);
  // The saved text keeps the columns it was attached to, also those renamed since.
  const editedText = !!editing?.existingTables && templateSource !== editing.sourceCode;
  const match = useMemo(() => documentFormat === "text" && (editing ? editedText : mode === "import" && templatePath) && !textOutline.problem && importedTemplateFields.length
    ? matchTextTemplateTables(importedTemplateFields, profile, linkedTables, textOutline.tags.filter((tag) => tag.kind === "open").map((tag) => tag.path)) : null,
    [documentFormat, mode, editing, editedText, templatePath, textOutline, importedTemplateFields, profile, linkedTables]);
  const matched = match?.kind === "existing" && (editing || !createTables) ? match : null;
  const sharedUnavailable = match?.kind === "shared" && !createTables && !editing;
  const existing = templatePath && !createTables ? matched : null;
  const active = enabledTemplate(templateName);
  const attached = active?.existingTables;
  const published = active ?? templateCatalogue.find((item) => item.templateName.toLocaleLowerCase() === templateName.trim().toLocaleLowerCase());
  const conflict = matched && (active ? !attached || !matchesSavedTables(matched, attached) : published && published.inputTableName !== matched.root);
  // A saved page setup stays with the template until somebody opens the PDF step and changes it.
  const chosenPdfLayout = !pdfLayoutOpened ? published?.pdfLayout ?? undefined : Object.keys(DEFAULT_TEXT_PDF_LAYOUT).some(
    (key) => pdfLayout[key as keyof TextPdfLayout] !== DEFAULT_TEXT_PDF_LAYOUT[key as keyof TextPdfLayout],
  ) ? pdfLayout : undefined;
  const guardActivation = useGuardedAction(
    session, profile, mode, documentFormat, editing, selectedCatalogueTemplate, enabledTemplates, templateMapping, linkedTables,
    templateCatalogueLoading, templateSource, templateName, templateTable, templateSampleJson, chosenPdfLayout, reviewedTemplateSignature,
    templatePath, createTables, importedTemplateFields, catalogueMatch, matched, published,
  );
  const versionLabel = (template: InvoiceTemplateSummary) => template.version ? `v${template.version}` : tr("documents-state-draft");

  const [mappingDirty, setMappingDirty] = useState(false);
  const [parentLinks, setParentLinks] = useState<Record<string, string>>({});
  const [closingDirty, setClosingDirty] = useState(false);
  const tablesDirty = mappingDirty || Object.keys(parentLinks).length > 0;
  const dirty = tablesDirty || closingDirty || (mode !== "published" && documentTemplateEdited({
    name: templateName, table: templateTable, path: templatePath, source: templateSource,
    layout: pdfLayout, listRows, positions, values,
    sampleEdited: documentFormat === "typst" && templateSampleJson !== defaultSample,
  }, editing, DEFAULT_TEXT_PDF_LAYOUT));
  const draftName = (mode === "published" ? selectedCatalogueTemplateName : templateName.trim()) || tr("nav-new-document-template");
  const discardDescription = dirty ? tr("template-draft-discard", { name: draftName, profile }) : undefined;
  const confirm = useConfirm();
  const guard = useActionGuard(session, profile, mode, documentFormat, editing, selectedCatalogueTemplate, templateName, templateTable,
    templateSource, templatePath, pdfLayout, listRows, positions, values, documentFormat === "typst" ? templateSampleJson : null,
    templateMapping, mappingDirty, parentLinks, createTables, closingDirty, selectedEnabled);

  function leaveDraft(leave: () => void) {
    void guard(async (isCurrent) => {
      if (await confirmUnsavedChanges(dirty, discardDescription) && isCurrent()) leave();
    });
  }
  useImperativeHandle(beforeLeave, () => leaveDraft);

  function onLinkChange(key: string, link: string) {
    setParentLinks(current => ({ ...current, [key]: link }));
  }

  function switchTableMode(create: boolean) {
    if (busy || create === createTables) return;
    void guard(async isCurrent => {
      if (tablesDirty && !await confirm({
        title: tr("gui-discard-unsaved-changes"),
        description: tr("template-table-switch", { name: draftName }),
        confirmLabel: tr(create ? "text-template-create-tables" : "text-template-existing"),
        destructive: true,
      })) return;
      if (!isCurrent()) return;
      clearTemplatePreview();
      setCreateTables(create);
    });
  }

  function clearTemplatePreview(keepEdits = false) {
    setTemplatePreviewUrl((current) => { if (current) URL.revokeObjectURL(current); return ""; });
    setTemplatePreviewCompiler("");
    setTemplatePreviewText("");
    setReviewedTemplateSignature("");
    if (!keepEdits) setParentLinks({});
    if (!keepEdits || !mappingDirty) {
      setTemplateMapping(null);
      setMappingDirty(false);
    }
  }

  useEffect(() => () => { if (templatePreviewUrl) URL.revokeObjectURL(templatePreviewUrl); }, [templatePreviewUrl]);

  useEffect(() => {
    let cancelled = false;
    if (!pdfLayoutOpen || documentFormat !== "text" || mode === "published") return;
    // A template that does not render yet shows its problem in the editor.
    // The editor fills the sample. Without it, each field shows its own name.
    const sample = existing ? documentsApi.textTemplateSample(templateSource, {}, {}) : Promise.resolve(templateSampleJson);
    sample.then((json) => documentsApi.renderTextInvoice(templateSource, json)).then((text) => { if (!cancelled) setPdfPreviewText(text); }, () => {});
    return () => { cancelled = true; };
  }, [pdfLayoutOpen, templateSource, templateSampleJson, documentFormat, mode, existing]);

  async function loadInvoiceCatalogue() {
    if (!profile || !documentFormat || !session) {
      setTemplateCatalogue([]);
      setEnabledTemplates([]);
      setTemplateCatalogueLoading(false);
      return;
    }
    const current = () => page.active && session.isCurrent() && useWorkspace.getState().selectedProfile === profile;
    setTemplateCatalogueLoading(true);
    setTemplateCatalogueError("");
    try {
      const [catalogue, enabled] = await Promise.all([
        documentsApi.listDocumentTemplates(documentFormat, ""),
        documentsApi.listEnabledDocumentTemplates(profile),
      ]);
      if (!current()) return;
      const available = invoiceTemplatesFromResponse(catalogue);
      const inProfile = invoiceTemplatesFromResponse(enabled);
      const names = new Set(available.map((item) => item.templateName));
      setTemplateCatalogue([...available, ...inProfile.filter((item) => !names.has(item.templateName))]);
      setEnabledTemplates(inProfile);
    } catch (cause: any) {
      if (current()) setTemplateCatalogueError(translateError(cause));
    } finally {
      if (current()) setTemplateCatalogueLoading(false);
    }
  }

  async function reviewPublishedTemplate(template: InvoiceTemplateSummary, isCurrent: () => boolean) {
    setBusy(true); setError(""); setOk("");
    try {
      const fieldPaths = await documentsApi.parseInvoiceTemplateContract(template.sourceCode, template.format);
      const next = { fieldPaths, templateVersionId: template.templateVersionId, versionLabel: versionLabel(template), templateName: template.templateName, inputTableName: template.inputTableName, candidate: false };
      if (await canReplaceMapping(next, isCurrent)) setTemplateMapping(next);
    } catch (cause: any) { setError(translateError(cause)); } finally { setBusy(false); }
  }

  async function pickInvoiceTemplate(isCurrent: () => boolean) {
    try {
      if (!documentFormat) throw new Error(tr("invoice-document-module-required"));
      const selected = await open({ filters: [documentFormat === "text" ? { name: "Text", extensions: ["txt"] } : { name: "Typst", extensions: ["typ"] }] });
      if (typeof selected !== "string" || !isCurrent()) return;
      if (dirty && !await confirm({
        title: tr("gui-discard-unsaved-changes"),
        description: tr("template-draft-replace", { name: draftName, replacement: selected.split(/[\\/]/).at(-1) || selected }),
        confirmLabel: tr("template-draft-replace-label"), destructive: true,
      })) return;
      if (!isCurrent() || !session?.isCurrent()) return;
      setBusy(true); setError(""); setOk("");
      const source = String(await documentsApi.renderTemplate(selected));
      const outline = documentFormat === "text" ? await documentsApi.textTemplateOutline(source, []) : null;
      const fieldPaths = outline?.fields ?? await documentsApi.parseInvoiceTemplateContract(source, documentFormat);
      if (!isCurrent() || !session.isCurrent()) return;
      const filename = selected.split(/[\\/]/).at(-1)?.replace(/\.(typ|txt)$/i, "") ?? "invoice";
      const suggestedName = filename.toLocaleLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "invoice";
      setTemplatePath(selected);
      setTemplateSource(source);
      setCreateTables(false);
      resetTestData();
      if (outline) setTextOutline(outline);
      if (editing?.pdfLayout) { setPdfLayout(editing.pdfLayout); setPdfLayoutOpened(true); }
      setImportedTemplateFields(fieldPaths);
      if (!editing) setSelectedCatalogueTemplateName("");
      setTemplateName(editing?.templateName ?? suggestedName);
      setTemplateTable(editing?.inputTableName ?? suggestedName);
      clearTemplatePreview();
      if (documentFormat !== "text") setOk(tr("invoice-import-read-success", { count: String(fieldPaths.length) }));
    } catch (cause: any) {
      if (isCurrent()) setError(translateError(cause));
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
      if (textOutline.problem) throw new Error(textOutline.problem.message);
      setTemplatePreviewText(await documentsApi.renderTextInvoice(templateSource, JSON.stringify(sample)));
    } else {
      const rendered = await documentsApi.renderInvoicePdf(templateSource, JSON.stringify(sample));
      const bytes = Uint8Array.from(rendered.pdf);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      setTemplatePreviewUrl((current) => { if (current) URL.revokeObjectURL(current); return url; });
      compilerVersion = String(rendered.compiler_version ?? "").replace(/^typst\s+/i, "").trim();
      if (!compilerVersion) throw new Error(tr("invoice-template-compiler-version-missing"));
      setTemplatePreviewCompiler(compilerVersion);
      setTemplateCompilerVersion(compilerVersion);
    }
    const fieldPaths = await documentsApi.parseInvoiceTemplateContract(templateSource, documentFormat);
    return { format: documentFormat, source: templateSource, compilerVersion, fieldPaths, signature: `${documentFormat}\n${templateName.trim().toLocaleLowerCase()}\n${templateTable.trim().toLocaleLowerCase()}\n${compilerVersion}\n${JSON.stringify(sample)}\n${templateSource}\n${JSON.stringify(chosenPdfLayout)}` };
  }

  function canReplaceMapping(next: NonNullable<typeof templateMapping>, isCurrent: () => boolean) {
    return allowMappingPreview(mappingDirty ? templateMapping : null, next, next.candidate && !!enabledTemplate(next.templateName),
      () => confirmUnsavedChanges(true, tr("template-mapping-replace", { name: templateMapping?.templateName ?? draftName })), isCurrent);
  }

  async function previewInvoiceTemplate(isCurrent: () => boolean) {
    setBusy(true); setError(""); setOk("");
    try {
      const candidate = await preflightInvoiceTemplate();
      const next = { fieldPaths: candidate.fieldPaths, templateVersionId: "", versionLabel: tr("invoice-mapping-new-version"), templateName: templateName.trim(), inputTableName: templateTable.trim(), candidate: true };
      if (!await canReplaceMapping(next, isCurrent)) return;
      if (enabledTemplate(next.templateName)) setMappingDirty(false);
      setReviewedTemplateSignature(candidate.signature);
      setTemplateMapping(next);
      if (documentFormat === "typst") setOk(tr("invoice-template-preflight-ready"));
    } catch (cause: any) {
      clearTemplatePreview(true);
      setError(translateError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function applyReviewedTemplateMapping(mapping: ApplyInvoiceTemplateMapping, layout?: InvoiceTemplateSummary) {
    await guardActivation(null, isCurrent => applyTemplate(mapping, layout, isCurrent));
  }

  async function applyTemplate(mapping: ApplyInvoiceTemplateMapping, layout: InvoiceTemplateSummary | undefined, isCurrent: () => boolean) {
    if (!profile) throw new Error(tr("error-profile-required"));
    const inputTableName = mapping.existingTables?.root_table ?? editing?.existingTables?.root_table;
    const fromLibrary = layout ?? (inputTableName ? catalogueMatch?.target : undefined);
    const target = fromLibrary ? { ...fromLibrary, candidate: false, versionLabel: versionLabel(fromLibrary) } : inputTableName ? {
      templateName: published?.templateName ?? templateName.trim(), inputTableName,
      templateVersionId: "", candidate: true, fieldPaths: importedTemplateFields, versionLabel: tr("invoice-mapping-new-version"),
    } : templateMapping;
    if (activationBusy || !target) return;
    const generation = currentGeneration();
    const sessionCurrent = () => session?.isCurrent() === true && isCurrentGeneration(generation);
    const profileCurrent = () => sessionCurrent() && !isSwitching() && useWorkspace.getState().selectedProfile === profile;
    const current = () => isCurrent() && profileCurrent();
    if (!current()) return;
    if (target.candidate) {
      if (mode === "published" || !target.templateName || !templateSource || (mapping.existingTables && conflict)) {
        throw new Error(tr("invoice-template-review-required"));
      }
    } else if (!selectedCatalogueTemplate || selectedCatalogueTemplate.templateVersionId !== target.templateVersionId
      || selectedCatalogueTemplate.templateName !== target.templateName || (!layout && selectedEnabled)) {
      throw new Error(tr("invoice-template-review-required"));
    }
    setBusy(true); setError(""); setOk("");
    try {
      let publish: (() => Promise<string>) | undefined;
      if (target.candidate) {
        if (updating && !updating.existingTables) {
          const unbound = unboundFields(target.fieldPaths, updating);
          if (unbound.length) throw new Error(tr("invoice-template-fields-unbound", { fields: unbound.join(", ") }));
        }
        const candidate = inputTableName
          ? { format: "text" as const, source: templateSource, compilerVersion: "" }
          : await preflightInvoiceTemplate();
        if ("signature" in candidate && candidate.signature !== reviewedTemplateSignature) throw new Error(tr("invoice-template-review-required"));
        publish = async () => {
          const registered = await documentsApi.registerInvoiceTemplate(target.templateName, target.inputTableName, candidate.source, candidate.compilerVersion, candidate.format, candidate.format === "text" ? chosenPdfLayout : undefined);
          const version = registered.template_version ?? registered.templateVersion;
          return String(version?.id ?? version?.template_version_id ?? version?.templateVersionId ?? "");
        };
      }
      const response = await activateDocumentTemplate(tr, {
        profile, name: target.templateName, versionId: target.templateVersionId,
        version: target.versionLabel,
        tables: mapping.tables.map(table => table.definition.table_name),
        attachment: mapping.existingTables ?? editing?.existingTables ?? (layout && selectedEnabled?.existingTables),
        replacing: !!(layout || updating || (inputTableName && active)),
        current, profileCurrent, sessionCurrent, publish,
        invalidate: () => {
          session?.invalidateAll();
          useWorkspace.getState().bumpSchemaRevision();
        },
        apply: id => documentsApi.applyInvoiceTemplateTable(profile, target.templateName, id, mapping.tables, mapping.fieldBindings,
          { existingTables: mapping.existingTables }),
      });
      if (response === null || !current()) return;
      if (!response.success) throw new Error(tr("msg-the-template-was-refused"));
      if (layout) {
        await loadInvoiceCatalogue();
        if (page.active && profileCurrent()) setOk(tr("invoice-template-updated"));
        return;
      }
      if (inputTableName) {
        toast.success(tr(textTemplateNotice(target, active), { name: target.templateName, table: target.inputTableName }));
        if (editing || mode === "published") {
          setEditing(undefined);
          clearTemplatePreview();
          await loadInvoiceCatalogue();
        } else {
          onAttached(target.templateName);
        }
        return;
      }
      if (updating) {
        setEditing(undefined);
        setTemplateSampleJson(defaultSample);
        if (!editing) {
          setTemplateName(""); setTemplateTable(""); setTemplatePath(""); setTemplateSource("");
          setImportedTemplateFields([]); resetTestData();
        }
        clearTemplatePreview();
        await loadInvoiceCatalogue();
        if (page.active && profileCurrent()) setOk(tr("invoice-template-updated"));
        return;
      }
      const root = (response.tables ?? []).find((generated: any) => !(generated.collection_path ?? generated.collectionPath));
      const rootTable = root?.table_name ?? root?.tableName ?? target.inputTableName;
      setTemplateSetupSuccess({ name: target.templateName, table: rootTable });
      setTemplateName("");
      setTemplateTable("");
      setTemplatePath("");
      setTemplateSource("");
      resetTestData();
      setImportedTemplateFields([]);
      setTemplateCompilerVersion("");
      setTemplateSampleJson(defaultSample);
      setSelectedCatalogueTemplateName(target.templateName);
      clearTemplatePreview();
      await loadInvoiceCatalogue();
      if (rootTable && page.active && profileCurrent()) ws.setSelectedTable(rootTable, profile);
    } catch (cause: any) {
      if (current()) throw new Error(translateError(cause));
    } finally {
      if (page.active) setBusy(false);
    }
  }

  async function detachTemplate(template: InvoiceTemplateSummary, isCurrent: () => boolean) {
    const title = tr("text-template-detach");
    const description = tr("text-template-detach-confirm", { name: template.templateName, table: template.inputTableName })
      + (template.issueClosure ? " " + tr("text-template-detach-closing") : "")
      + (closingDirty ? " " + discardDescription : "");
    if (!await requestConfirm({ title, description, confirmLabel: title }) || !isCurrent()) return;
    setBusy(true); setError(""); setOk("");
    try {
      await documentsApi.applyInvoiceTemplateTable(profile, template.templateName, template.templateVersionId, [], [], { detach: true });
      session?.invalidateAll();
      useWorkspace.getState().bumpSchemaRevision();
      await loadInvoiceCatalogue();
      setOk(tr("text-template-detached", { name: template.templateName, table: template.inputTableName }));
    } catch (cause) { setError(translateError(cause)); } finally { setBusy(false); }
  }

  useEffect(() => {
    if (!profile || !session) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && session.isCurrent();
    setBusy(true); setError(""); setInvoiceLoadError("");
    // Other tables stay available without the invoices.
    const invoices = session.profileTree.fetch({ force: tableRevision > 0 }).then(invoiceTables).catch((cause): InvoiceTables => {
      if (isCurrent()) setInvoiceLoadError(translateError(cause));
      return { profile: "", main: [], lists: [] };
    });
    void Promise.all([session.profileDetails(profile).fetch({ force: tableRevision > 0 }), tablesApi.listColumnTypes(), session.tableCatalog(profile).fetch(), invoices]).then(([details, types, catalog, issued]) => {
      if (!isCurrent()) return;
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
      setPostingTables((details.tables ?? []).map((candidate) => ({ ...candidate, columns: candidate.columns ?? [] })));
      setLinkedTables((details.tables ?? []).map((candidate: any) => ({
        name: String(candidate.name),
        profileName: candidate.profile_name || profile,
        linkOnly: parseManagedTableKind(candidate.table_kind ?? candidate.tableKind) !== ManagedTableKind.Dynamic,
        issued: invoiceTableRole(issued, candidate.profile_name, candidate.name),
        rowDisplay: candidate.row_display_columns ?? [],
        columns: (candidate.columns ?? []).filter((column: any) => !column.child_reference)
          .map((column: any) => ({ name: String(column.name), fieldType: String(column.field_type ?? column.fieldType ?? "text"), linkTarget: column.link_target ?? undefined, linkedValue: column.linked_value ?? undefined })),
      })));
    }).catch((cause: any) => {
      if (isCurrent()) setError(translateError(cause));
    }).finally(() => {
      if (isCurrent()) setBusy(false);
    });
    return () => { cancelled = true; };
  }, [session, profile, tableRevision]);

  useEffect(() => {
    void loadInvoiceCatalogue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, documentFormat, session, page]);

  useEffect(() => {
    documentsApi.getTypstStatus().then((status) => {
      setTypstStatus(status);
      if (status.available) setTemplateCompilerVersion((current) => current || status.version.replace(/^typst\s+/i, ""));
    }).catch(() => setTypstStatus(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  const pdfStep = (
    <Disclosure open={pdfLayoutOpen} onOpenChange={(open) => {
      if (open && templateCatalogueLoading) return;
      setPdfLayoutOpen(open);
      if (!open || pdfLayoutOpened) return;
      setPdfLayout(published?.pdfLayout ?? { ...DEFAULT_TEXT_PDF_LAYOUT });
      setPdfLayoutOpened(true);
    }} className="rounded-lg border p-4 max-sm:p-3">
      <DisclosureTrigger className="font-semibold">{tr("text-template-pdf-heading")}</DisclosureTrigger>
      <DisclosureContent>
        <TextPdfLayoutEditor text={pdfPreviewText} layout={pdfLayout} onChange={setPdfLayout} disabled={busy} />
      </DisclosureContent>
    </Disclosure>
  );

  const retryTables = (
    <Button type="button" className="ml-2" variant="outline" disabled={busy} onClick={() => setTableRevision(value => value + 1)}>
      {tr("common-retry")}
    </Button>
  );

  const tableStep = matched && (conflict && published
    ? <FeedbackAlert tone="warning">{templateConflict(published, matched)}</FeedbackAlert>
    : <ExistingTextTemplateTables key={JSON.stringify([templatePath, matched, attached])} match={matched} saved={attached}
        parentLinks={parentLinks} onLinkChange={onLinkChange}
        busy={busy || templateCatalogueLoading || !templateName.trim()} onSubmit={applyReviewedTemplateMapping} />);

  const detailsSection = (
    <section className="space-y-3 rounded-lg border p-4 max-sm:p-3">
      {!existing && <div>
        <h3 className="flex items-center gap-1.5 font-semibold">{mode === "new" ? tr("invoice-new-details-step-heading") : tr("invoice-details-step-heading")}<Hint id={mode === "new" ? "invoice-new-details-step-description" : "invoice-details-step-description"} /></h3>
      </div>}
      <div className="layout-fields grid gap-3">
        <div className="space-y-1">
          <Label htmlFor="invoice-template-name">{tr("invoice-template-name-placeholder")}</Label>
          <Input
            id="invoice-template-name"
            disabled={busy}
            readOnly={!!editing}
            value={templateName}
            onChange={(e) => {
              setTemplateName(e.target.value);
              clearTemplatePreview(true);
            }}
          />
        </div>
        {!existing && <div className="space-y-1">
          <Label htmlFor="invoice-input-table">{tr("invoice-input-table-placeholder")}</Label>
          <Input
            id="invoice-input-table"
            disabled={busy}
            readOnly={!!editing}
            value={templateTable}
            onChange={(e) => {
              setTemplateTable(e.target.value);
              clearTemplatePreview(true);
            }}
          />
        </div>}
      </div>
      {existing && <>
        {tableStep}
        <Disclosure>
          <DisclosureTrigger>{tr("text-template-advanced")}</DisclosureTrigger>
          <DisclosureContent>
            {!editing && <Button type="button" variant="outline" disabled={busy} onClick={() => switchTableMode(true)}>
              {tr("text-template-create-tables")}
            </Button>}
            <p className="mt-3 break-all text-xs text-muted-foreground">{templatePath}</p>
            <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded border p-3">{templateSource}</pre>
          </DisclosureContent>
        </Disclosure>
      </>}
    </section>
  );

  return (
    <div className="space-y-4" data-dirty={dirty || undefined} data-unsaved-description={discardDescription}>
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}
      {invoiceLoadError && documentFormat === "text" && (
        <ErrorAlert>
          {tr("invoice-tables-load-error")} {invoiceLoadError}
          {retryTables}
        </ErrorAlert>
      )}
      {ok && (
        <FeedbackAlert tone="success" descriptionClassName="whitespace-pre-wrap">{ok}</FeedbackAlert>
      )}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap gap-3 sm:items-start">
            <div className="min-w-0 flex-1">
              <CardTitle className="flex items-center gap-1.5">
                {documentFormat === "text" ? tr("text-template-title") : <>{tr("gui-table-from-invoice-template")}
                  <Hint id="gui-generates-a-table-family-from-a-typst-invoice-template-" /></>}
              </CardTitle>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {mode === "published" ? (
          <section className="space-y-3 rounded-lg border bg-muted p-4 max-sm:p-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex items-center gap-1.5 font-semibold">{tr("invoice-use-published-heading")}<Hint id="invoice-use-published-description" /></h3>
              <Badge variant="secondary">{templateCatalogue.length}</Badge>
              <RefreshButton className="ml-auto" loading={templateCatalogueLoading} disabled={busy || !profile} onRefresh={loadInvoiceCatalogue} />
            </div>
            {enabledTemplates.map((template) => template.lostFields && <FeedbackAlert key={template.templateName} tone="warning">
              {tr("text-template-lost-column", { name: template.templateName, fields: template.lostFields.join(", ").replaceAll("[]", "") })}
              {template.existingTables && <>{" "}{tr("text-template-attach-again")}</>}
            </FeedbackAlert>)}
            <div className="flex flex-wrap gap-2">
              <Select
                value={selectedCatalogueTemplateName}
                disabled={busy || templateCatalogueLoading}
                onValueChange={(name) => name !== selectedCatalogueTemplateName && leaveDraft(() => {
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
                })}
              >
                <SelectTrigger disabled={activationBusy} className="min-w-0 flex-1 max-sm:basis-full">
                  <SelectValue placeholder={tr("invoice-select-published-template")} />
                </SelectTrigger>
                <SelectContent>
                  {templateCatalogue.map((template) => (
                    <SelectItem key={template.templateName} value={template.templateName}>
                      {template.templateName}
                      {" · "}
                      {versionLabel(template)}
                      {" · "}
                      {template.inputTableName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedEnabled ? <>
                <Button disabled={busy} onClick={() => leaveDraft(() => {
                  clearTemplatePreview();
                  setEditing(selectedEnabled);
                  setTemplateName(selectedEnabled.templateName);
                  setTemplateTable(selectedEnabled.inputTableName);
                  setTemplatePath("");
                  setTemplateSource(selectedEnabled.format === "text" ? selectedEnabled.sourceCode : "");
                  setTemplateCompilerVersion(selectedEnabled.compilerVersion);
                })}>{selectedEnabled.format === "text" ? tr("gui-edit") : tr("invoice-update-layout")}</Button>
                {selectedEnabled.existingTables && (
                  <Button variant="outline" disabled={busy} onClick={() => void guard(isCurrent => detachTemplate(selectedEnabled, isCurrent))}>
                    {tr("text-template-detach")}
                  </Button>
                )}
                {selectedCatalogueTemplate && selectedEnabled.templateVersionId !== selectedCatalogueTemplate.templateVersionId && (
                  <Button variant="outline" disabled={activationBusy}
                    onClick={() => void applyReviewedTemplateMapping({ tables: [], fieldBindings: [] }, selectedCatalogueTemplate)
                      .catch((cause) => setError(translateError(cause)))}>{tr("invoice-use-layout")}</Button>
                )}
              </> : !catalogueMatch && (
                <Button variant="secondary" disabled={busy || !selectedCatalogueTemplate}
                  onClick={() => selectedCatalogueTemplate && guard((isCurrent) => reviewPublishedTemplate(selectedCatalogueTemplate, isCurrent))}>
                  {tr("invoice-review-mapping")}
                </Button>
              )}
            </div>
            {catalogueMatch && catalogueMatch.match.kind !== "existing" && <FeedbackAlert tone="info">{tableProblem(catalogueMatch.match)}</FeedbackAlert>}
            {catalogueMatch?.match.kind === "existing" && <ExistingTextTemplateTables key={catalogueMatch.target.templateVersionId}
              parentLinks={parentLinks} onLinkChange={onLinkChange}
              match={catalogueMatch.match} busy={busy || templateCatalogueLoading} onSubmit={applyReviewedTemplateMapping} />}
            {/* The page eFaktúra closes a shared invoice by itself. */}
            {selectedEnabled && !startTable(linkedTables, selectedEnabled.inputTableName, profile)?.issued && <ClosingRule key={JSON.stringify([profile, selectedEnabled.templateName, selectedEnabled.inputTableName, selectedEnabled.issueClosure, postingTables.length])}
              onDirtyChange={setClosingDirty}
              template={selectedEnabled} busy={busy} choices={closingPostings(postingTables, selectedEnabled.inputTableName)}
              save={async rule => {
                if (!profile) return;
                setBusy(true); setError(""); setOk("");
                try {
                  await documentsApi.applyInvoiceTemplateTable(profile, selectedEnabled.templateName, selectedEnabled.templateVersionId, [], [], { issueClosure: rule });
                  session?.invalidateAll();
                  useWorkspace.getState().bumpSchemaRevision();
                  await loadInvoiceCatalogue();
                  setOk(tr("documents-close-saved"));
                } catch (cause) { setError(translateError(cause)); } finally { setBusy(false); }
              }} />}
            {selectedCatalogueTemplate && (
              <div className="flex flex-wrap gap-1.5 text-xs">
                <Badge variant={selectedEnabled ? "default" : "outline"}>
                  {selectedEnabled ? tr("invoice-template-enabled") : tr("invoice-template-not-enabled")}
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
                    {formatLocalDateTime(selectedCatalogueTemplate.createdAt, "minute")}
                  </span>
                )}
              </div>
            )}
            {selectedCatalogueTemplate && (
              <Disclosure className="rounded-md border bg-background p-2 text-xs">
                <DisclosureTrigger className="cursor-pointer font-medium">
                  {tr("invoice-current-published-source", { version: versionLabel(selectedCatalogueTemplate) })}
                </DisclosureTrigger><DisclosureContent>
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words">
                  <code>{selectedCatalogueTemplate.sourceCode}</code>
                </pre>
              </DisclosureContent></Disclosure>
            )}
            {templateCatalogueError && (
              <p className="text-xs text-destructive-text">{templateCatalogueError}</p>
            )}
          </section>
          ) : (<>

          {editing && <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{editing.templateName}</span>
            <Button variant="outline" disabled={busy} onClick={() => leaveDraft(() => { setEditing(undefined); setTemplateSampleJson(defaultSample); clearTemplatePreview(); })}>{tr("common-cancel")}</Button>
          </div>}
          {mode === "new" && !editing && detailsSection}

          <section className="space-y-3 rounded-lg border p-4 max-sm:p-3">
            {mode === "import" && (
              <div>
                <h3 className="flex items-center gap-1.5 font-semibold">{documentFormat === "text" ? tr("text-template-import-heading") : <>{tr("invoice-import-step-heading")}<Hint id="invoice-import-step-description" /></>}</h3>
              </div>
            )}
            {(mode === "import" || editing?.existingTables) && (
              <Button type="button" onClick={() => void guard(pickInvoiceTemplate)} disabled={busy || !documentFormat}>
                {documentFormat === "text" ? tr("invoice-import-text-file") : tr("invoice-import-typst-file")}
              </Button>
            )}
            {(existing || sharedUnavailable) && <span className="ml-2 text-sm">{templatePath.split(/[\\/]/).at(-1)}</span>}
            {documentFormat === "text" && textOutline.problem && <ErrorAlert>{textOutline.problem.message}</ErrorAlert>}
            {match?.kind === "shared" && (editing || !createTables) && <>
              {!invoiceLoadError && <FeedbackAlert tone="warning">{tableProblem(match)}{retryTables}</FeedbackAlert>}
              {!editing && <Disclosure>
                <DisclosureTrigger>{tr("text-template-advanced")}</DisclosureTrigger>
                <DisclosureContent>
                  <Button type="button" variant="outline" disabled={busy} onClick={() => switchTableMode(true)}>
                    {tr("text-template-create-tables")}
                  </Button>
                </DisclosureContent>
              </Disclosure>}
            </>}
            {match && match.kind !== "existing" && match.kind !== "shared" && (
              <FeedbackAlert tone="info">
                {tableProblem(match)}
                {!editing && <>{" "}{tr("text-template-can-create")}</>}
              </FeedbackAlert>
            )}
            {!editing && createTables && (match?.kind === "existing" || match?.kind === "shared") && (
              <Button type="button" variant="outline" disabled={busy} onClick={() => switchTableMode(false)}>
                {tr("text-template-existing")}
              </Button>
            )}
            {!existing && !sharedUnavailable && documentFormat === "text" && (mode === "new" || templatePath) && (
              <TextTemplateEditor
                value={templateSource}
                profile={profile}
                listRows={listRows}
                positions={positions}
                values={values}
                onOutline={setTextOutline}
                tables={linkedTables}
                attachment={editing?.existingTables}
                onChange={(source) => { setTemplateSource(source); setCreateTables(true); setImportedTemplateFields([]); clearTemplatePreview(true); }}
                onFieldsChange={setImportedTemplateFields}
                onSampleChange={setTemplateSampleJson}
                disabled={busy}
              />
            )}
            {!documentFormat && (
              <p className="text-xs text-warning-text">{tr("invoice-document-module-required")}</p>
            )}
            {templatePath && !existing && (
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
                  <Hint id="invoice-detected-fields-description" />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {importedTemplateFields.map((field) => (
                    <code key={field} className="rounded bg-background px-2 py-1 text-xs">{field}</code>
                  ))}
                </div>
              </div>
            )}
          </section>

          {existing && pdfStep}
          {!sharedUnavailable && (mode !== "new" || existing) && (documentFormat !== "text" || templatePath) && detailsSection}

          {!existing && !sharedUnavailable && (mode === "new" || documentFormat !== "text" || templatePath) && <>
          {documentFormat === "text" && (mode === "new" || templatePath) && (
            <TextTemplateTestData outline={textOutline} sampleJson={templateSampleJson} listRows={listRows} positions={positions} values={values} setListRows={setListRows} setPositions={setPositions} setValues={setValues} disabled={busy} />
          )}

          {documentFormat === "text" && (mode === "new" || templatePath) && pdfStep}

          {documentFormat === "text" ? (
          <section className="space-y-3 rounded-lg border p-4 max-sm:p-3">
            {!editing && attached && <FeedbackAlert tone="warning">{tr("text-template-name-used", { name: templateName, table: attached.root_table })}</FeedbackAlert>}
            {editedText ? tableStep : editing?.existingTables ? (
              <Button type="button" disabled={activationBusy} onClick={() => void applyReviewedTemplateMapping({ tables: [], fieldBindings: [] })
                .catch((cause) => setError(translateError(cause)))}>{tr("invoice-update-layout")}</Button>
            ) : <Button type="button" onClick={() => void guard(previewInvoiceTemplate)} disabled={busy || templateCatalogueLoading || !!textOutline.problem || (!editing && !!attached) || !templateSource || !templateName.trim() || !templateTable.trim()}>
              {tr("text-template-next")}
            </Button>}
          </section>
          ) : (
          <section className="space-y-3 rounded-lg border p-4 max-sm:p-3">
            <div>
              <h3 className="flex items-center gap-1.5 font-semibold">{tr("invoice-preview-step-heading")}<Hint id="invoice-preview-step-description" /></h3>
            </div>
            <div>
              <Label htmlFor="invoice-template-sample">{tr("invoice-template-sample-data")}</Label>
              <p className={uiText.hint}>
                {tr("invoice-template-sample-data-description")}
              </p>
            </div>
            <Textarea
              id="invoice-template-sample"
              disabled={busy}
              value={templateSampleJson}
              onChange={(event) => {
                setTemplateSampleJson(event.target.value);
                clearTemplatePreview(true);
              }}
              spellCheck={false}
              className="min-h-40 resize-y whitespace-pre font-mono text-xs"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={busy || templateCatalogueLoading || !templateSource || !templateName.trim() || !templateTable.trim()}
                onClick={() => void guard(previewInvoiceTemplate)}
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
                <PdfViewer url={templatePreviewUrl} title={tr("invoice-template-preview-pdf")} allowOutput
                  className="h-[clamp(28rem,60vh,50rem)] w-full max-sm:h-[70dvh]" />
              </div>
            )}
            {templatePreviewText && (
              <pre className="max-h-[clamp(28rem,60vh,50rem)] overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-muted p-3 font-mono text-xs">
                {templatePreviewText}
              </pre>
            )}
            {(templatePreviewUrl || templatePreviewText) && templateMapping?.candidate && !updating && (
              <FeedbackAlert tone="info" descriptionClassName="space-y-2">
                  <p className="flex items-center gap-1.5 font-medium">{tr("invoice-preview-next-heading")}<Hint id="invoice-preview-next-description" /></p>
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
            <DisclosureTrigger className="cursor-pointer font-medium">{tr("invoice-text-format-help")}<Hint id="invoice-text-format-description" /></DisclosureTrigger><DisclosureContent>
            <pre className="mt-2 overflow-x-auto rounded-lg border bg-background p-3">
              <code>{"Faktúra {{ cislo:10 }}\nOdberateľ: {{ adresar.Nazov }}\n{{ #polozky }}{{ nazov:20 }}{{ mnozstvo:5 }}\n{{ /polozky }}"}</code>
            </pre>
          </DisclosureContent></Disclosure>
          ) : (
          <Disclosure className="rounded-lg border bg-muted p-3 text-xs">
            <DisclosureTrigger className="cursor-pointer font-medium">{tr("invoice-contract-format-help")}<Hint id="invoice-contract-format-description" /></DisclosureTrigger><DisclosureContent>
            <pre className="mt-2 overflow-x-auto rounded-lg border bg-background p-3">
              <code>
                #let kompress_fields = (&#10;  &quot;invoice.number&quot;,&#10;  &quot;items[].description&quot;,&#10;)&#10;&#10;#let kompress_render(data) = [&#10;  = Invoice #data.number&#10;]
              </code>
            </pre>
          </DisclosureContent></Disclosure>
          )}
          </>}
          </>)}
        </CardContent>
      </Card>
      {updating && <div className="space-y-3 rounded-lg border p-4">
        <p className="text-sm">{tr("invoice-update-description")}</p>
        <Button disabled={activationBusy} onClick={() => void applyReviewedTemplateMapping({ tables: [], fieldBindings: [] })
          .catch((cause) => setError(translateError(cause)))}>{tr("invoice-update-layout")}</Button>
      </div>}
      {templateMapping && !updating && !catalogueMatch && <fieldset className="min-w-0" disabled={busy} hidden={templateMapping.candidate && !reviewedTemplateSignature}>
      {documentFormat === "text" && templateMapping.candidate ? (
        <TextTemplateTables
          key={templateMappingKey(templateMapping)}
          onDirtyChange={setMappingDirty}
          fieldPaths={templateMapping.fieldPaths}
          inputTableName={templateMapping.inputTableName}
          profileName={profile}
          sourceTables={invoiceSourceTables}
          moduleMapping={{ modules: modules.configuration?.modules.filter((module) => modules.configuration!.effective_modules.includes(module.id)) ?? [], columnTypes: columnTypeMeta }}
          busy={activationBusy}
          onSubmit={applyReviewedTemplateMapping}
        />
      ) : (
        <InvoiceTemplateMappingEditor
          key={templateMappingKey(templateMapping)}
          onDirtyChange={setMappingDirty}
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
          busy={activationBusy}
          submitLabel={templateMapping.candidate ? tr("invoice-publish-and-apply") : tr("invoice-apply-mapping")}
          onSubmit={applyReviewedTemplateMapping}
        />
      )}
      </fieldset>}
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

function templateConflict({ templateName: name, inputTableName, existingTables: saved }: InvoiceTemplateSummary, match: ExistingTextTables) {
  if (!saved) return tr("text-template-name-used", { name, table: inputTableName });
  if (match.root !== saved.root_table) return tr("text-template-root-changed", { name, saved: saved.root_table, table: match.root });
  const list = changedList(match, saved);
  return list ? tr("text-template-list-changed", { name, list: list.scope.replaceAll("[]", ""), saved: list.saved, table: list.table })
    : tr("text-template-attach-again");
}

function tableProblem(match: Exclude<TableMatch, ExistingTextTables>) {
  return match.kind === "shared" ? tr("text-template-shared", { table: match.table, path: match.path })
    : match.kind === "unknown" ? tr("text-template-unknown", { path: match.path })
    : match.kind === "link" ? (match.use ? tr("text-template-link", { path: match.path, name: match.use }) : tr("text-template-link-unnamed", { path: match.path }))
    : match.kind === "mixed" ? tr("text-template-mixed", { path: match.path, table: match.table })
    : match.kind === "noParent" ? tr("text-template-no-parent", { list: match.scope.replaceAll("[]", "") })
    : tr("text-template-no-link", { list: match.scope.replaceAll("[]", ""), table: match.table, parent: match.parent });
}

function ClosingRule({ template, choices, busy, save, onDirtyChange }: {
  template: InvoiceTemplateSummary; choices: PostingChoice[]; busy: boolean;
  onDirtyChange: (dirty: boolean) => void;
  save: (rule: NonNullable<InvoiceTemplateSummary["issueClosure"]> | null) => Promise<void>;
}) {
  const saved = template.issueClosure;
  const initial = saved ? String(choices.findIndex(c =>
    c.state_column === saved.state_column && c.posting_table === saved.posting_table &&
    c.posting_column === saved.posting_column && c.link_column === saved.link_column)) : "";
  const [selected, setSelected] = useState(initial);
  const [when, setWhen] = useState(saved?.when_state ?? "");
  const [final, setFinal] = useState(saved?.final_state ?? "");
  const dirty = selected !== initial || when !== (saved?.when_state ?? "") || final !== (saved?.final_state ?? "");
  useLayoutEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const posting = selected === "" ? undefined : choices[Number(selected)];
  const valid = posting?.states.includes(when) && posting.finals.includes(final);
  return <fieldset disabled={busy} className="flex flex-wrap items-end gap-3 rounded-md border p-3 text-sm">
    <legend>{tr("documents-close-rule")}</legend>
    <label className="grid gap-1">{tr("documents-close-posting")}
      <select className="rounded border bg-background p-2" value={selected} onChange={event => {
        setSelected(event.target.value); setWhen(""); setFinal("");
      }}>
        <option value="">{tr("documents-close-none")}</option>
        {selected === "-1" && saved && <option value="-1" disabled>{saved.posting_table}.{saved.posting_column}</option>}
        {choices.map((choice, i) => <option key={i} value={String(i)}>
          {choice.posting_table}.{choice.posting_column} ({choice.link_column}) → {template.inputTableName}.{choice.state_column}
        </option>)}
      </select>
    </label>
    {posting && <>
      <label className="grid gap-1">{tr("documents-close-when")}
        <select className="rounded border bg-background p-2" value={when} onChange={event => setWhen(event.target.value)}>
          <option value="" disabled>…</option>
          {posting.states.map(value => <option key={value} value={value}>{posting.labels?.[value] ?? value}</option>)}
        </select>
      </label>
      <label className="grid gap-1">{tr("documents-close-final")}
        <select className="rounded border bg-background p-2" value={final} onChange={event => setFinal(event.target.value)}>
          <option value="" disabled>…</option>
          {posting.finals.map(value => <option key={value} value={value}>{posting.labels?.[value] ?? value}</option>)}
        </select>
      </label>
    </>}
    {choices.length === 0 && <p className="text-muted-foreground">{tr("documents-close-needs-posting", { table: template.inputTableName })}</p>}
    <Button size="sm" disabled={selected === "" ? !saved : !valid} onClick={() => void save(posting ? {
      posting_table: posting.posting_table, posting_column: posting.posting_column, link_column: posting.link_column,
      state_column: posting.state_column, when_state: when, final_state: final,
    } : null)}>{tr("common-save")}</Button>
  </fieldset>;
}
