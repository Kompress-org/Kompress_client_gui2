import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { useAuth } from "@/auth/store";
import type { ProfileTemplateAccess } from "@/auth/authz";
import { confirmUnsavedChanges } from "@/shared/utils/unsaved";
import { allowMappingPreview, copyTextDraft, documentTemplateEdited, importedName, templateDrafts, templateMappingKey, textDraft, type PrivateTemplateDraft } from "@/documents/lib/templateDraft";
import { documentsApi, DEFAULT_TEXT_PDF_LAYOUT, type InvoiceTemplateFormat } from "@/documents/api";
import { isRendererBusy } from "@/documents/lib/documentOutput";
import { PdfRetry } from "./PdfRetry";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { tablesApi } from "@/tables/api";
import { inActiveProfile } from "@/workspace/profile_switch/activeProfile";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, translateRefusal } from "@/i18n";
import { moduleAllowsFieldType, moduleScope } from "@/modules/shared/modules";
import { useEnabledModules, useModuleConfiguration, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { ManagedTableKind, parseManagedTableKind } from "@/shared/utils/protocolEnums";
import { linkTargetsFromCatalog } from "@/tables/lib/linkProjections";
import { open } from "@tauri-apps/plugin-dialog";
import { CheckCircle2, ChevronLeft } from "lucide-react";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Textarea } from "@/shared/ui/textarea";
import { Label } from "@/shared/ui/label";
import { Hint } from "@/shared/ui/hint";
import { hasInvoiceRenderFunction, matchesSavedTables, matchTextTemplateTables, profileTypstSample, startTable } from "@/documents/lib/invoiceHydration";
import { closingPostings, invoiceTemplatesFromResponse, mappingFields, namedTemplate, profileTemplateActions, profileTemplateSources, sameTemplateHeads, templateAccess, templateHandoff, templateHeads, templateSetup, templatesInScope, unboundFields, type InvoiceTemplateSummary, type PostingChoice } from "@/documents/lib/invoiceTemplates";
import { currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { activateDocumentTemplate } from "@/documents/lib/templateActivation";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { TemplateLibrary, versionLabel } from "./TemplateLibrary";
import { TemplateReview } from "./TemplateReview";
import { TemplateScopeSetting } from "./TemplateScopeSetting";
import { deleteAfterReview, profileOutside, templateDeletionReview } from "../lib/templateDeletion";
import { TemplateDeletionDetails } from "./TemplateDeletionReview";
import { pickTextSource, tableProblem, TextTemplateWorkspace } from "./TextTemplateWorkspace";
import { ExistingTemplateMapping, ExistingTextTemplateTables } from "./TextTemplateTables";
import { InvoiceTemplateMappingEditor } from "@/documents/components/InvoiceTemplateMappingEditor";
import type { InvoiceSourceTable } from "@/documents/components/InvoiceTemplateMappingEditor";
import type { ApplyInvoiceTemplateMapping } from "@/documents/lib/invoiceTemplateMapping";
import { invoiceTableRole, invoiceTables, type InvoiceTables } from "@/modules/einvoicing/printed/tables";
import { requestConfirm, requestInteractionDialog } from "@/shared/utils/confirmService";
import { uiText } from "@/shared/utils/uiText";
import { MessageDialog } from "@/shared/layout/MessageDialog";
import { PdfViewer } from "@/shared/pdf/PdfViewer";

const TYPE_DISPLAY_ORDER = [
  "text", "boolean", "money", "account", "accounting",
  "int", "bigint", "numeric", "temporal", "duration", "period", "phone",
  "iban", "email_address", "credit_card", "gtin", "link", "from",
];
const ACCOUNTING_TYPES = ["account", "accounting", "account_group", "account_balance_side", "account_statement_class", "account_currency", "account_revaluation_adjustment", "account_revaluation_gain", "account_revaluation_loss", "account_revaluation_policy", "account_revaluation_source", "account_revaluation_period", "accounting_payment_method"];

const DEFAULT_SAMPLE = '{\n  "number": "INV-2026-001",\n  "issued_at": "2026-08-30",\n  "customer_name": "Example customer",\n  "items": []\n}';

export type TemplateLeaveRef = RefObject<((leave: () => void) => void) | null>;

export function DocumentTemplatesSection({ beforeLeave, handoff, access }: {
  beforeLeave: TemplateLeaveRef;
  handoff?: URLSearchParams;
  access: ProfileTemplateAccess;
}) {
  const [mode, setMode] = useState<"library" | "published" | "import">("library");
  const [text, setText] = useState<{ draft: PrivateTemplateDraft; recordId?: string }>();
  const textLeave = useRef<TemplateLeaveRef["current"]>(null);
  const handoffUsed = useRef(false);
  const [tablesReady, setTablesReady] = useState(false);
  const [catalogueReady, setCatalogueReady] = useState(false);
  const [review, setReview] = useState<ApplyInvoiceTemplateMapping>();
  const [, refreshDrafts] = useState(0);
  const [editing, setEditing] = useState<InvoiceTemplateSummary>();
  const ws = useWorkspace();
  const profile = ws.selectedProfile;
  const permissions = useAuth(auth => auth.permissions);
  const creator = access === "creator";
  // Only a new template can choose. A saved one keeps its place.
  const canChooseScope = !creator && profile !== "global" && !editing;
  const [importLocal, setImportLocal] = useState(false);
  const profileLocal = creator || (mode === "import" && (editing ? !!editing.profileLocal : canChooseScope && importLocal));
  const profileAccess = templateAccess(access, profileLocal);
  const session = useWorkspaceSession();
  const modules = useModuleConfiguration(moduleScope(profile));
  const enabledModules = useEnabledModules(profile);
  // Not everyone who manages tables can read the module configuration.
  const documentsEnabled = (creator || !modules.canInspect ? enabledModules : modules.configuration?.effective_modules)?.includes("documents");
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
  const [libraryTables, setLibraryTables] = useState<InvoiceSourceTable[]>([]);
  const [profileTables, setProfileTables] = useState<InvoiceSourceTable[]>([]);
  const linkedTables = profileLocal ? profileTables : libraryTables;
  const invoiceSourceTables = useMemo(() => linkedTables.filter((table) => !table.linkOnly), [linkedTables]);
  const [setup, setSetup] = useState<"create" | "attach" | "map">("create");
  const [templateSetupSuccess, setTemplateSetupSuccess] = useState<{ name: string; table: string } | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [enteredTable, setEnteredTable] = useState("");
  const [templatePath, setTemplatePath] = useState("");
  const [templateSource, setTemplateSource] = useState("");
  const [importedTemplateFields, setImportedTemplateFields] = useState<string[]>([]);
  const [templateCompilerVersion, setTemplateCompilerVersion] = useState("");
  const [typstStatus, setTypstStatus] = useState<{ available: boolean; version: string; error: string } | null>(null);
  const [editedSample, setEditedSample] = useState<string | null>(null);
  const suggestedSample = useMemo(() => profileLocal && importedTemplateFields.length ? profileTypstSample(importedTemplateFields) : DEFAULT_SAMPLE,
    [profileLocal, importedTemplateFields]);
  const templateSampleJson = editedSample ?? suggestedSample;
  const [templatePreviewUrl, setTemplatePreviewUrl] = useState("");
  const [previewUnavailable, setPreviewUnavailable] = useState(false);
  const [templatePreviewCompiler, setTemplatePreviewCompiler] = useState("");
  const [reviewedTemplateSignature, setReviewedTemplateSignature] = useState("");
  const [templateCatalogue, setTemplateCatalogue] = useState<InvoiceTemplateSummary[]>([]);
  const [templateCatalogueLoading, setTemplateCatalogueLoading] = useState(false);
  const [selectedCatalogueTemplateId, setSelectedCatalogueTemplateId] = useState("");
  const [installed, setInstalled] = useState<InvoiceTemplateSummary[]>([]);
  const enabledTemplates = useMemo(() => templatesInScope(installed, profileLocal), [installed, profileLocal]);
  const otherScope = useMemo(() => templatesInScope(installed, !profileLocal), [installed, profileLocal]);
  const [templateCatalogueError, setTemplateCatalogueError] = useState("");
  const [templateMapping, setTemplateMapping] = useState<{ fieldPaths: string[]; templateVersionId: string; versionLabel: string; templateName: string; inputTableName: string; candidate: boolean } | null>(null);

  const visibleColumnTypes = useMemo(() => columnTypes.filter((type) => {
    const members = columnTypeGroups[type] ?? [];
    const allowed = (member: string) => moduleAllowsFieldType(modules.configuration, member);
    return members.length ? members.some(allowed) : allowed(type);
  }), [columnTypeGroups, columnTypes, modules.configuration]);
  const selectedCatalogueTemplate = selectedCatalogueTemplateId
    ? templateCatalogue.find(item => item.templateId === selectedCatalogueTemplateId) ?? enabledTemplates.find(item => item.templateId === selectedCatalogueTemplateId)
    : undefined;
  const documentFormat: InvoiceTemplateFormat | null = !documentsEnabled ? null
    : mode === "import" ? "typst" : selectedCatalogueTemplate?.format ?? "text";
  const page = useMemo(() => ({ active: true }), [session, profile, documentsEnabled]);
  useEffect(() => {
    page.active = true;
    return () => { page.active = false; };
  }, [page]);
  const activationBusy = busy || templateCatalogueLoading || !catalogueReady || !tablesReady;
  const deleteBusy = busy || templateCatalogueLoading || !catalogueReady || !session || !documentFormat;
  const enabledTemplate = (name: string) => enabledTemplates.find((item) => item.templateName.toLocaleLowerCase() === name.trim().toLocaleLowerCase());
  const selectedEnabled = selectedCatalogueTemplate && enabledTemplates.find(item => item.templateId === selectedCatalogueTemplate.templateId);
  const replacement = selectedEnabled && selectedCatalogueTemplate?.templateVersionId !== selectedEnabled.templateVersionId
    ? selectedCatalogueTemplate : undefined;
  const replacementMissing = selectedEnabled && replacement ? unboundFields(replacement.fieldPaths, selectedEnabled) : [];
  const catalogueMatch = useMemo(() => templateMapping
    ? matchTextTemplateTables(templateMapping.fieldPaths, profile, linkedTables) : null,
    [templateMapping, profile, linkedTables]);
  const updating = templateMapping?.candidate && enabledTemplate(templateMapping.templateName);
  const installation = updating || selectedEnabled;
  const mapping = mappingFields(templateMapping?.fieldPaths ?? [], installation);
  const needsBindings = updating && templateMapping && unboundFields(templateMapping.fieldPaths, updating).length > 0;
  // A template of the profile reads the tables that its file names.
  const importMatch = useMemo(() => profileLocal && templateSource
    ? matchTextTemplateTables(importedTemplateFields, profile, profileTables) : null,
    [profileLocal, templateSource, importedTemplateFields, profile, profileTables]);
  const profileMatch = templateMapping?.candidate ? importMatch : null;
  const templateTable = profileLocal && !editing ? (importMatch?.kind === "existing" ? importMatch.root : "") : enteredTable;
  const [mappingDirty, setMappingDirty] = useState(false);
  const [parentLinks, setParentLinks] = useState<Record<string, string>>({});
  const [closingDirty, setClosingDirty] = useState(false);
  const tablesDirty = mappingDirty || Object.keys(parentLinks).length > 0;
  const dirty = tablesDirty || closingDirty || (mode === "import" && documentTemplateEdited({
    name: templateName, table: enteredTable, path: templatePath, source: templateSource,
    layout: DEFAULT_TEXT_PDF_LAYOUT, listRows: {}, positions: {}, values: {},
    sampleEdited: documentFormat === "typst" && editedSample !== null,
  }, editing, DEFAULT_TEXT_PDF_LAYOUT));
  const draftName = (mode === "published" ? selectedCatalogueTemplate?.templateName : templateName.trim()) || tr("nav-new-document-template");
  const discardDescription = dirty ? tr("template-draft-discard", { name: draftName, profile }) : undefined;
  const guard = useActionGuard(session, profile, mode, documentFormat, editing, selectedCatalogueTemplate, templateName, templateTable,
    templateSource, templatePath, templateSampleJson, templateMapping, mappingDirty, parentLinks, closingDirty, selectedEnabled, profileLocal);
  const guardRemoval = useGuardedAction(session, profile, access, ws.schemaRevision, mode, text, documentFormat, templateCatalogue, installed, templateCatalogueLoading);
  const guardActivation = useGuardedAction(
    session, profile, mode, documentFormat, editing, selectedCatalogueTemplate, enabledTemplates, templateMapping, linkedTables,
    templateCatalogueLoading, templateSource, templateName, templateTable, templateSampleJson, reviewedTemplateSignature,
    templatePath, setup, catalogueMatch, parentLinks, review, closingDirty, profileAccess,
  );

  function leaveDraft(leave: () => void) {
    if (text) return textLeave.current?.(leave);
    if (busy) return;
    void guard(async (isCurrent) => {
      if (await confirmUnsavedChanges(dirty, discardDescription) && isCurrent()) leave();
    });
  }
  useImperativeHandle(beforeLeave, () => leaveDraft);

  function backToLibrary() {
    setText(undefined); setMode("library"); setEditing(undefined); setSelectedCatalogueTemplateId("");
    setTemplateName(""); setEnteredTable(""); setTemplatePath(""); setTemplateSource("");
    setEditedSample(null); setImportedTemplateFields([]); setReview(undefined); setImportLocal(false);
    setTemplateCompilerVersion(typstStatus?.version ?? "");
    setError(""); setOk(""); clearTemplatePreview();
  }

  function openTemplate(template: InvoiceTemplateSummary, action: "edit" | "copy" | "manage", recordId?: string) {
    const local = !!template.profileLocal;
    const own = templateAccess(access, local);
    if (own) {
      if (action === "manage" || (action === "copy" && template.format !== "text")) return;
      if (action === "edit" && !profileTemplateActions(own, template).canEdit) return;
    }
    setError(""); setOk("");
    const enabled = templatesInScope(installed, local);
    const active = namedTemplate(enabled, template.templateName);
    const conflict = namedTemplate(templatesInScope(installed, !local), template.templateName) ?? (active?.templateId !== template.templateId ? active : undefined);
    if (action !== "copy" && conflict) {
      setError(tr("text-template-name-used", { name: template.templateName, table: conflict.inputTableName }));
      return;
    }
    if (action === "manage") {
      setSelectedCatalogueTemplateId(template.templateId);
      if (!active || unboundFields(template.fieldPaths, active).length) {
        setTemplateMapping({ fieldPaths: template.fieldPaths, templateVersionId: template.templateVersionId, versionLabel: versionLabel(template),
          templateName: template.templateName, inputTableName: template.inputTableName, candidate: false });
        setSetup(active ? "map" : templateSetup(template.fieldPaths, template.inputTableName, profile, linkedTables).kind);
      }
      setMode("published");
    } else if (template.format === "text") {
      const draft = textDraft(DEFAULT_TEXT_PDF_LAYOUT, template, templateHeads(template.templateName, local ? [] : templateCatalogue, enabled, template.format));
      setText({ draft: action === "copy" ? copyTextDraft(draft, [...templateCatalogue, ...installed], template.existingTables) : draft, recordId });
    } else {
      setEditing(template);
      setTemplateName(template.templateName);
      setEnteredTable(template.inputTableName);
      setTemplateCompilerVersion(template.compilerVersion);
      setMode("import");
    }
  }

  useEffect(() => {
    if (handoffUsed.current || !handoff?.has("editTemplate") || !tablesReady || !catalogueReady || !session?.isCurrent()) return;
    handoffUsed.current = true;
    const target = templateHandoff(handoff, profile, enabledTemplates, linkedTables);
    if (target) openTemplate(target.template, "edit", normalizeRecordId(target.invoice) ?? undefined);
    else setError(tr("template-workspace-handoff-error"));
  }, [handoff, tablesReady, catalogueReady, session, profile, enabledTemplates, linkedTables]);

  async function importTemplate(format: InvoiceTemplateFormat, current: () => boolean) {
    if (format === "typst") {
      setMode("import");
      return;
    }
    setBusy(true); setError(""); setOk("");
    try {
      const file = await pickTextSource(current);
      if (file && current() && session?.isCurrent()) {
        setText({ draft: { ...textDraft(DEFAULT_TEXT_PDF_LAYOUT), ...file, name: importedName(file.filename) } });
      }
    } catch (cause) {
      if (current()) setError(translateError(cause));
    } finally { setBusy(false); }
  }

  function onLinkChange(key: string, link: string) {
    setParentLinks(current => ({ ...current, [key]: link }));
  }

  function clearTemplatePreview(keepEdits = false) {
    setPreviewUnavailable(false);
    setTemplatePreviewUrl((current) => { if (current) URL.revokeObjectURL(current); return ""; });
    setTemplatePreviewCompiler("");
    setReviewedTemplateSignature("");
    if (!keepEdits) setParentLinks({});
    if (!keepEdits || !mappingDirty) {
      setTemplateMapping(null);
      setMappingDirty(false);
    }
  }

  useEffect(() => () => { if (templatePreviewUrl) URL.revokeObjectURL(templatePreviewUrl); }, [templatePreviewUrl]);

  async function loadInvoiceCatalogue() {
    setCatalogueReady(false);
    if (!profile || !documentsEnabled || !session) {
      setTemplateCatalogue([]);
      setInstalled([]);
      setTemplateCatalogueLoading(false);
      return;
    }
    const current = () => page.active && session.isCurrent() && useWorkspace.getState().selectedProfile === profile;
    setTemplateCatalogueLoading(true);
    setTemplateCatalogueError("");
    try {
      const [catalogue, enabled] = await Promise.all([
        creator ? [] : Promise.all([documentsApi.listDocumentTemplates("typst"), documentsApi.listDocumentTemplates("text")]),
        documentsApi.listEnabledDocumentTemplates(profile),
      ]);
      if (!current()) return;
      const available = catalogue.flatMap(invoiceTemplatesFromResponse);
      const inProfile = invoiceTemplatesFromResponse(enabled);
      setTemplateCatalogue(available);
      setCatalogueReady(true);
      setInstalled(inProfile);
    } catch (cause: any) {
      if (current()) setTemplateCatalogueError(translateError(cause));
    } finally {
      if (current()) setTemplateCatalogueLoading(false);
    }
  }

  async function switchSetup(next: typeof setup, current: () => boolean) {
    if (next === setup || !await confirmUnsavedChanges(tablesDirty, discardDescription) || !current()) return;
    setParentLinks({}); setMappingDirty(false); setReview(undefined); setSetup(next);
  }

  // Everything both places need is already loaded, so the picked file stays and is only matched again.
  async function switchScope(local: boolean, current: () => boolean) {
    if (!canChooseScope || local === profileLocal || !await confirmUnsavedChanges(tablesDirty, discardDescription) || !current()) return;
    setError(""); setOk(""); setReview(undefined); clearTemplatePreview();
    setImportLocal(local);
  }

  async function pickInvoiceTemplate(isCurrent: () => boolean) {
    try {
      if (documentFormat !== "typst") throw new Error(tr("invoice-document-module-required"));
      const selected = await open({ filters: [{ name: "Typst", extensions: ["typ"] }] });
      if (typeof selected !== "string" || !isCurrent()) return;
      if (dirty && !await requestConfirm({
        title: tr("gui-discard-unsaved-changes"),
        description: tr("template-draft-replace", { name: draftName, replacement: selected.split(/[\\/]/).at(-1) || selected }),
        confirmLabel: tr("template-draft-replace-label"), destructive: true,
      })) return;
      if (!isCurrent() || !session?.isCurrent()) return;
      setBusy(true); setError(""); setOk("");
      const source = String(await documentsApi.renderTemplate(selected));
      const fieldPaths = await documentsApi.parseInvoiceTemplateContract(source, documentFormat);
      if (!isCurrent() || !session.isCurrent()) return;
      const match = profileLocal ? matchTextTemplateTables(fieldPaths, profile, linkedTables) : undefined;
      const problem = match && match.kind !== "existing" ? tableProblem(match) : "";
      // A new file stays open when it can still go to the shared library.
      if (problem && !canChooseScope) throw new Error(problem);
      if (match?.kind === "existing" && editing?.existingTables && !matchesSavedTables(match, editing.existingTables)) {
        throw new Error(tr("profile-templates-keep-links"));
      }
      const suggestedName = importedName(selected.split(/[\\/]/).at(-1) ?? "invoice");
      setTemplatePath(selected);
      setTemplateSource(source);
      setImportedTemplateFields(fieldPaths);
      if (!editing) setSelectedCatalogueTemplateId("");
      setTemplateName(editing?.templateName ?? suggestedName);
      setEnteredTable(editing?.inputTableName ?? suggestedName);
      if (profileLocal) setEditedSample(null);
      setReview(undefined); clearTemplatePreview();
      if (!problem) setOk(tr("invoice-import-read-success", { count: String(fieldPaths.length) }));
    } catch (cause: any) {
      if (isCurrent()) setError(translateError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function preflightInvoiceTemplate() {
    if (!templateSource) throw new Error(tr("invoice-import-required"));
    if (!templateName.trim() || !templateTable.trim()) throw new Error(tr("invoice-template-fields-required"));
    if (documentFormat !== "typst") throw new Error(tr("invoice-document-module-required"));
    if (!hasInvoiceRenderFunction(templateSource)) throw new Error(tr("invoice-template-render-function-required"));
    let sample: unknown;
    try {
      sample = JSON.parse(templateSampleJson);
      if (!sample || typeof sample !== "object" || Array.isArray(sample)) throw new Error();
    } catch {
      throw new Error(tr("invoice-template-sample-json-invalid"));
    }
    const rendered = await documentsApi.renderInvoicePdf(profile, templateSource, JSON.stringify(sample));
    const bytes = rendered.pdf;
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    setTemplatePreviewUrl((current) => { if (current) URL.revokeObjectURL(current); return url; });
    const compilerVersion = rendered.compiler_version.trim();
    if (!compilerVersion) throw new Error(tr("invoice-template-compiler-version-missing"));
    setTemplatePreviewCompiler(compilerVersion);
    setTemplateCompilerVersion(compilerVersion);
    const fieldPaths = await documentsApi.parseInvoiceTemplateContract(templateSource, documentFormat);
    return { format: documentFormat, source: templateSource, compilerVersion, fieldPaths, signature: `${documentFormat}\n${templateName.trim().toLocaleLowerCase()}\n${templateTable.trim().toLocaleLowerCase()}\n${compilerVersion}\n${JSON.stringify(sample)}\n${templateSource}` };
  }

  function canReplaceMapping(next: NonNullable<typeof templateMapping>, isCurrent: () => boolean) {
    return allowMappingPreview(mappingDirty ? templateMapping : null, next, next.candidate && !!enabledTemplate(next.templateName),
      () => confirmUnsavedChanges(true, tr("template-mapping-replace", { name: templateMapping?.templateName ?? draftName })), isCurrent);
  }

  async function previewInvoiceTemplate(isCurrent: () => boolean) {
    setPreviewUnavailable(false);
    setBusy(true); setError(""); setOk("");
    try {
      const installed = enabledTemplate(templateName);
      const conflict = namedTemplate(otherScope, templateName) ?? (installed && (installed.format !== "typst" || profileLocal && !editing) ? installed : undefined);
      if (conflict) throw new Error(tr("text-template-name-used", { name: templateName, table: conflict.inputTableName }));
      const candidate = await preflightInvoiceTemplate();
      const next = { fieldPaths: candidate.fieldPaths, templateVersionId: "", versionLabel: tr("invoice-mapping-new-version"), templateName: templateName.trim(), inputTableName: templateTable.trim(), candidate: true };
      if (!await canReplaceMapping(next, isCurrent)) return;
      if (!mappingDirty || installed || !templateMapping || templateMappingKey(next) !== templateMappingKey(templateMapping)) {
        setMappingDirty(false);
        setSetup(installed ? "map" : templateSetup(next.fieldPaths, next.inputTableName, profile, linkedTables).kind);
      }
      setReviewedTemplateSignature(candidate.signature);
      setTemplateMapping(next);
      if (documentFormat === "typst" && !profileLocal) setOk(tr("invoice-template-preflight-ready"));
    } catch (cause: any) {
      if (isRendererBusy(cause)) {
        setPreviewUnavailable(true);
        return;
      }
      clearTemplatePreview(true);
      setError(translateError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function saveProfileTypst(isCurrent: () => boolean) {
    if (!profileAccess || !session || activationBusy || !review?.existingTables || !templateMapping?.candidate
      || !reviewedTemplateSignature || !templatePreviewCompiler || documentFormat !== "typst") return;
    if (editing && !profileTemplateActions(profileAccess, editing).canEdit) return;
    const current = () => isCurrent() && session.isCurrent() && useWorkspace.getState().selectedProfile === profile;
    if (!current()) return;
    setBusy(true); setError(""); setOk("");
    try {
      await documentsApi.saveProfileDocumentTemplate({
        profileName: profile, templateName: templateMapping.templateName, templateSource, format: "typst",
        rendererVersion: templatePreviewCompiler, existingTables: review.existingTables,
        expectedTemplateVersionId: profileAccess === "admin" ? editing?.templateVersionId : undefined,
      });
      if (session.isCurrent()) session.invalidateCounts();
      if (current()) await published(templateMapping.templateName, templateMapping.inputTableName, false, true);
    } catch (cause) {
      if (current()) setError(translateError(cause));
    } finally { if (page.active) setBusy(false); }
  }

  async function applyReviewedTemplateMapping(mapping: ApplyInvoiceTemplateMapping) {
    if (mode === "published") {
      setReview(mapping);
      return;
    }
    await guardActivation(null, current => applyTemplate(mapping, current));
  }

  async function applyTemplate(mapping: ApplyInvoiceTemplateMapping, isCurrent: () => boolean) {
    if (profileLocal) return;
    if (!profile || !documentFormat || !session?.isCurrent()) throw new Error(tr("error-profile-required"));
    const target = templateMapping ?? (selectedCatalogueTemplate && {
      ...selectedCatalogueTemplate, candidate: false, versionLabel: versionLabel(selectedCatalogueTemplate),
    });
    if (activationBusy || !target) return;
    const generation = currentGeneration();
    const sessionCurrent = () => session?.isCurrent() === true && isCurrentGeneration(generation);
    const profileCurrent = () => sessionCurrent() && !isSwitching() && useWorkspace.getState().selectedProfile === profile;
    const current = () => isCurrent() && profileCurrent();
    if (!current()) return;
    if (target.candidate) {
      if (mode !== "import" || documentFormat !== "typst" || !target.templateName || !templateSource || !reviewedTemplateSignature) {
        throw new Error(tr("invoice-template-review-required"));
      }
    } else if (selectedCatalogueTemplate?.templateVersionId !== target.templateVersionId || selectedCatalogueTemplate.templateName !== target.templateName) {
      throw new Error(tr("invoice-template-review-required"));
    }
    if (target.candidate && updating && target.inputTableName !== updating.inputTableName) {
      throw new Error(tr("text-template-name-used", { name: target.templateName, table: updating.inputTableName }));
    }
    const base = templateHeads(target.templateName, templateCatalogue, enabledTemplates, documentFormat);
    setPreviewUnavailable(false);
    setBusy(true); setError(""); setOk("");
    try {
      let publish: (() => Promise<string>) | undefined;
      if (target.candidate) {
        const candidate = await preflightInvoiceTemplate();
        if (candidate.signature !== reviewedTemplateSignature) throw new Error(tr("invoice-template-review-required"));
        publish = async () => {
          const registered = await documentsApi.registerInvoiceTemplate(target.templateName, mapping.existingTables?.root_table ?? target.inputTableName, candidate.source, candidate.compilerVersion, candidate.format);
          const version = registered.template_version ?? registered.templateVersion;
          return String(version?.id ?? version?.template_version_id ?? version?.templateVersionId ?? "");
        };
      }
      const response = await activateDocumentTemplate(tr, {
        profile, name: target.templateName, versionId: target.templateVersionId,
        version: target.versionLabel,
        tables: mapping.tables.map(table => table.definition.table_name),
        attachment: mapping.existingTables ?? selectedEnabled?.existingTables,
        replacing: !!(selectedEnabled || updating),
        current, profileCurrent, sessionCurrent, publish,
        verify: async () => {
          const [library, inProfile] = await Promise.all([
            documentsApi.listDocumentTemplates(documentFormat, target.templateName),
            documentsApi.listEnabledDocumentTemplates(profile),
          ]);
          const latest = templateHeads(target.templateName, invoiceTemplatesFromResponse(library), invoiceTemplatesFromResponse(inProfile));
          if (!sameTemplateHeads(base, latest)) throw new Error(tr("template-workspace-stale"));
        },
        invalidate: () => {
          session?.invalidateAll();
          useWorkspace.getState().bumpSchemaRevision();
        },
        apply: id => documentsApi.applyInvoiceTemplateTable(profile, target.templateName, id, mapping.tables, mapping.fieldBindings,
          { existingTables: mapping.existingTables }),
      });
      if (response === null || !current()) return;
      if (!response.success) throw new Error(tr("msg-the-template-was-refused"));
      const root = (response.tables ?? []).find((generated: any) => !(generated.collection_path ?? generated.collectionPath));
      const rootTable = root?.table_name ?? root?.tableName ?? mapping.existingTables?.root_table ?? target.inputTableName;
      await published(target.templateName, rootTable, mapping.tables.length > 0);
    } catch (cause: any) {
      if (current() && isRendererBusy(cause)) {
        setPreviewUnavailable(true);
        return;
      }
      if (current()) throw new Error(translateError(cause));
    } finally {
      if (page.active) setBusy(false);
    }
  }

  async function published(name: string, root: string, created: boolean, local = false) {
    backToLibrary();
    if (created) {
      setTemplateSetupSuccess({ name, table: root });
      setTableRevision(value => value + 1);
      ws.setSelectedTable(root, profile);
    } else {
      setOk(tr(local ? "profile-templates-saved" : "template-workspace-published", { name, profile }));
    }
    await loadInvoiceCatalogue();
  }

  function deleteTemplate(template: InvoiceTemplateSummary) {
    if (deleteBusy || !session) return;
    const name = template.templateName;
    const local = !!template.profileLocal;
    const own = templateAccess(access, local);
    const active = templatesInScope(installed, local).find(item => item.templateId === template.templateId);
    if (own ? active !== template || !profileTemplateActions(own, template).canDelete
      : !templateCatalogue.includes(template) && active !== template) return;
    const reviewProfile = local ? profile : undefined;
    void guardRemoval(null, async isCurrent => {
      const current = () => isCurrent() && session.isCurrent() && useWorkspace.getState().selectedProfile === profile;
      if (!current()) return;
      setBusy(true); setError(""); setOk("");
      try {
        const approved = await deleteAfterReview(current,
          async () => {
            const plan = templateDeletionReview(await documentsApi.reviewDocumentTemplateDeletion(template.templateVersionId, reviewProfile), reviewProfile);
            const active = useWorkspace.getState().selectedProfile;
            const outside = profileOutside(plan, name => inActiveProfile(name, active));
            if (outside) throw { i18n_key: active ? "profile-scope-outside" : "profile-scope-none", args: { profile: outside, active } };
            return plan;
          },
          (plan, changed) => {
            const label = tr(plan.deleting.length ? "template-workspace-delete-tables" : "template-workspace-delete");
            return requestConfirm({
              title: label + " · " + versionLabel(template),
              description: local ? tr("profile-templates-delete-confirm", { name, profile })
                : tr(plan.deleting.length ? "template-workspace-delete-tables-confirm" : "template-workspace-delete-confirm", { name }),
              children: <>
                {changed && <FeedbackAlert tone="warning">{tr("template-workspace-delete-changed")}</FeedbackAlert>}
                <TemplateDeletionDetails plan={plan} />
              </>,
              cancelLabel: tr("template-workspace-keep"), confirmLabel: label, destructive: true,
            });
          },
          plan => local ? documentsApi.deleteProfileDocumentTemplate(profile, template.templateVersionId, plan.retained, plan.previewSnapshotIds)
            : documentsApi.deleteDocumentTemplate(template.templateVersionId, plan.deleting, plan.retained),
        );
        if (!approved) return;
        const changedTables = approved.deleting.length > 0 || approved.retained.length > 0;
        const refreshPage = current();
        if (session.isCurrent()) {
          if (changedTables) {
            session.invalidateAll();
            const workspace = useWorkspace.getState();
            workspace.bumpSchemaRevision();
            if (approved.deleting.some(table => table.profile_name === workspace.selectedProfileForTable && table.table_name === workspace.selectedTable)) {
              workspace.setSelectedTable("", "");
            }
          } else session.invalidateCounts();
        }
        if (!refreshPage) return;
        if (changedTables) setTableRevision(value => value + 1);
        if (active) setInstalled(items => items.filter(item => item !== active));
        if (!local) setTemplateCatalogue(items => items.filter(item => item.templateVersionId !== template.templateVersionId));
        setOk(local ? tr("profile-templates-deleted", { name, profile }) : tr("template-workspace-deleted", { name }));
      } catch (cause) {
        if (!current()) return;
        await requestInteractionDialog({
          title: tr("template-workspace-delete-blocked", { name }), body: translateRefusal(cause), tone: "warning",
          buttons: [{ id: "close", label: tr("import-progress-done-close") }],
        });
        if (!current()) return;
      } finally {
        if (page.active) setBusy(false);
      }
      await loadInvoiceCatalogue();
    });
  }

  async function detachTemplate(template: InvoiceTemplateSummary, isCurrent: () => boolean) {
    const local = !!template.profileLocal;
    const own = templateAccess(access, local);
    if (own && (deleteBusy || !installed.includes(template) || !profileTemplateActions(own, template).canDetach)) return;
    const title = tr("text-template-detach");
    const description = local ? tr("profile-templates-detach-confirm", { name: template.templateName, profile })
      : tr("text-template-detach-confirm", { name: template.templateName, table: template.inputTableName })
        + (template.issueClosure ? " " + tr("text-template-detach-closing") : "")
        + (closingDirty ? " " + discardDescription : "");
    if (!await requestConfirm({ title, description, confirmLabel: title, cancelLabel: local ? tr("template-workspace-keep") : undefined })
      || !isCurrent() || !session?.isCurrent() || isSwitching() || useWorkspace.getState().selectedProfile !== profile) return;
    setBusy(true); setError(""); setOk("");
    try {
      const result = await documentsApi.applyInvoiceTemplateTable(profile, template.templateName, template.templateVersionId, [], [], { detach: true });
      if (!session.isCurrent() || !isCurrent()) return;
      if (!result.success) throw new Error(tr("msg-the-template-was-refused"));
      session?.invalidateAll();
      useWorkspace.getState().bumpSchemaRevision();
      if (!local) backToLibrary();
      else {
        setInstalled(items => items.filter(item => item !== template));
        setTableRevision(value => value + 1);
      }
      await loadInvoiceCatalogue();
      if (page.active) setOk(tr("text-template-detached", { name: template.templateName, table: template.inputTableName }));
    } catch (cause) {
      if (session.isCurrent() && isCurrent()) setError(translateRefusal(cause));
    } finally { if (page.active) setBusy(false); }
  }

  useEffect(() => {
    if (!profile || !session) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && session.isCurrent();
    setTablesReady(false); setBusy(true); setError(""); setInvoiceLoadError("");
    // Other tables stay available without the invoices.
    const invoices = creator ? undefined : session.profileTree.fetch({ force: tableRevision > 0 }).then(invoiceTables).catch((cause): InvoiceTables => {
      if (isCurrent()) setInvoiceLoadError(translateError(cause));
      return { profile: "", main: [], lists: [] };
    });
    void Promise.all([session.profileDetails(profile).fetch({ force: tableRevision > 0 }), creator ? [] : tablesApi.listColumnTypes(),
      session.tableCatalog(profile).fetch(), invoices]).then(([details, types, catalog, issued]) => {
      if (!isCurrent()) return;
      const tables = (details.tables ?? []).map((candidate: any) => ({
        name: String(candidate.name),
        profileName: candidate.profile_name || (candidate.global ? "global" : profile),
        linkOnly: parseManagedTableKind(candidate.table_kind ?? candidate.tableKind) !== ManagedTableKind.Dynamic,
        issued: issued && invoiceTableRole(issued, candidate.profile_name, candidate.name),
        rowDisplay: candidate.row_display_columns ?? [],
        columns: (candidate.columns ?? []).filter((column: any) => !column.child_reference)
          .map((column: any) => ({ name: String(column.name), fieldType: String(column.field_type ?? column.fieldType ?? "text"), linkTarget: column.link_target ?? undefined, linkedValue: column.linked_value ?? undefined })),
      }));
      // Templates of the profile start only from its own tables, never from a shared invoice.
      setProfileTables(profileTemplateSources(profile, permissions, tables.map(table => ({ ...table, issued: undefined })), catalog));
      if (creator) {
        setTablesReady(true);
        return;
      }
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
      setLibraryTables(tables);
      setTablesReady(true);
    }).catch((cause: any) => {
      if (isCurrent()) setError(translateError(cause));
    }).finally(() => {
      if (isCurrent()) setBusy(false);
    });
    return () => { cancelled = true; };
  }, [session, profile, tableRevision, permissions, creator]);

  useEffect(() => {
    void loadInvoiceCatalogue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, documentsEnabled, session, page]);

  useEffect(() => {
    if (documentFormat !== "typst") return;
    documentsApi.getTypstStatus().then((status) => {
      setTypstStatus(status);
      if (status.available) setTemplateCompilerVersion((current) => current || status.version);
    }).catch(() => setTypstStatus(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, documentFormat]);

  const retryTables = (
    <Button type="button" className="ml-2" variant="outline" disabled={busy} onClick={() => setTableRevision(value => value + 1)}>
      {tr("common-retry")}
    </Button>
  );

  const moduleMapping = { modules: modules.configuration?.modules.filter(module => modules.configuration!.effective_modules.includes(module.id)) ?? [], columnTypes: columnTypeMeta };
  if (text && session) return <TextTemplateWorkspace initial={text.draft} initialRecordId={text.recordId} beforeLeave={textLeave} access={access}
    session={session} profile={profile} libraryTables={libraryTables} profileTables={profileTables} library={templateCatalogue} installed={installed}
    moduleMapping={moduleMapping} columnTypes={visibleColumnTypes} columnTypeGroups={columnTypeGroups} linkTargets={linkTargets}
    canPublish={!!documentsEnabled && !activationBusy} onClose={backToLibrary} onPublished={published} />;

  return (
    <div className="space-y-4" data-dirty={dirty || undefined} data-unsaved-description={discardDescription}>
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}
      {invoiceLoadError && (
        <ErrorAlert>
          {tr("invoice-tables-load-error")} {invoiceLoadError}
          {retryTables}
        </ErrorAlert>
      )}
      {ok && (
        <FeedbackAlert tone="success" descriptionClassName="whitespace-pre-wrap">{ok}</FeedbackAlert>
      )}
      {templateCatalogueError && <ErrorAlert>{templateCatalogueError}</ErrorAlert>}
      {!documentFormat && !modules.loading && <FeedbackAlert tone="warning">{modules.error || tr("invoice-document-module-required")}</FeedbackAlert>}
      {!tablesReady && !busy && retryTables}
      {mode === "library" ? <TemplateLibrary profile={profile} catalogue={templateCatalogue} installed={installed} access={access}
        drafts={session && documentsEnabled ? templateDrafts(session, profile, access).list() : []}
        busy={activationBusy || !session || !documentFormat} loading={templateCatalogueLoading || modules.loading}
        canRefresh={!busy && !!session && !!documentFormat} onRefresh={loadInvoiceCatalogue} onOpen={openTemplate}
        onDelete={deleteTemplate} deleteBusy={deleteBusy}
        onDetach={template => void guardRemoval(null, current => detachTemplate(template, current))}
        onNew={() => setText({ draft: textDraft(DEFAULT_TEXT_PDF_LAYOUT) })}
        onImport={format => void guard(current => importTemplate(format, current))}
        onResume={draft => setText({ draft })}
        onDiscard={draft => void guard(async current => {
          if (!await requestConfirm({ title: tr("template-workspace-discard"), description: draft.name || tr("nav-new-document-template"),
            confirmLabel: tr("common-discard"), destructive: true }) || !current() || !session?.isCurrent()) return;
          templateDrafts(session, profile, access).discard(draft.id);
          refreshDrafts(value => value + 1);
        })} /> : <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{mode === "published" ? selectedCatalogueTemplate?.templateName : editing?.templateName || tr("nav-import-document-template")}</CardTitle>
            <Button variant="outline" disabled={busy} onClick={() => leaveDraft(backToLibrary)}><ChevronLeft />{tr("nav-document-templates")}</Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {mode === "published" ? (
          <section className="space-y-3 rounded-lg border bg-muted p-4 max-sm:p-3">
            <div className="flex flex-wrap items-center gap-2">
              {selectedEnabled && <>
                <Button variant="outline" disabled={busy} onClick={() => void guard(isCurrent => detachTemplate(selectedEnabled, isCurrent))}>
                  {tr("text-template-detach")}
                </Button>
                {replacement && !replacementMissing.length && <Button variant="outline" disabled={activationBusy || closingDirty}
                  onClick={() => setReview({ tables: [], fieldBindings: [] })}>{tr("invoice-use-layout")}</Button>}
              </>}
            </div>
            {/* The page eFaktúra closes a shared invoice by itself. */}
            {selectedEnabled && !startTable(linkedTables, selectedEnabled.inputTableName, profile)?.issued && <ClosingRule key={JSON.stringify([profile, selectedEnabled.templateName, selectedEnabled.inputTableName, selectedEnabled.issueClosure, postingTables.length])}
              onDirtyChange={setClosingDirty}
              template={selectedEnabled} busy={busy} choices={closingPostings(postingTables, selectedEnabled.inputTableName)}
              save={async rule => {
                if (!profile || !session?.isCurrent() || isSwitching()) return;
                setBusy(true); setError(""); setOk("");
                try {
                  const result = await documentsApi.applyInvoiceTemplateTable(profile, selectedEnabled.templateName, selectedEnabled.templateVersionId, [], [], { issueClosure: rule });
                  if (!session.isCurrent() || !page.active) return;
                  if (!result.success) throw new Error(tr("msg-the-template-was-refused"));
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
            {replacement && selectedEnabled && <Disclosure className="rounded-md border bg-background p-2 text-xs">
              <DisclosureTrigger>{tr("template-workspace-active")} · {versionLabel(selectedEnabled)}</DisclosureTrigger>
              <DisclosureContent>
                <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words"><code>{selectedEnabled.sourceCode}</code></pre>
              </DisclosureContent>
            </Disclosure>}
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
          </section>
          ) : (<>
          {canChooseScope && <TemplateScopeSetting profile={profile} profileLocal={profileLocal} disabled={busy}
            onChange={local => void guard(current => switchScope(local, current))} />}
          {profileLocal && <FeedbackAlert tone="info">
            {!canChooseScope && <>{tr("profile-templates-scope", { profile })}{" "}</>}{tr("profile-templates-typst")}
          </FeedbackAlert>}
          <section className="space-y-3 rounded-lg border p-4 max-sm:p-3">
            <h3 className="flex items-center gap-1.5 font-semibold">{tr("invoice-import-step-heading")}{!profileLocal && <Hint id="invoice-import-step-description" />}</h3>
            <Button type="button" onClick={() => void guard(pickInvoiceTemplate)} disabled={busy || !documentFormat}>{tr("invoice-import-typst-file")}</Button>
            {templatePath && (
              <div className="space-y-1">
                <Label>{tr("invoice-imported-file")}</Label>
                <Input value={templatePath} readOnly className="font-mono text-xs" />
              </div>
            )}
            {importedTemplateFields.length > 0 && (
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
            {importMatch && importMatch.kind !== "existing" && !profileMatch && <ErrorAlert>{tableProblem(importMatch)}</ErrorAlert>}
          </section>
          <section className="space-y-3 rounded-lg border p-4 max-sm:p-3">
            <h3 className="flex items-center gap-1.5 font-semibold">{tr("invoice-details-step-heading")}{!profileLocal && <Hint id="invoice-details-step-description" />}</h3>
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
              <div className="space-y-1">
                <Label htmlFor="invoice-input-table">{tr(profileLocal ? "blueprint-detail-source-table" : "invoice-input-table-placeholder")}</Label>
                <Input
                  id="invoice-input-table"
                  disabled={busy}
                  readOnly={profileLocal || !!editing}
                  value={templateTable}
                  onChange={(e) => {
                    setEnteredTable(e.target.value);
                    clearTemplatePreview(true);
                  }}
                />
              </div>
            </div>
          </section>
          <section className="space-y-3 rounded-lg border p-4 max-sm:p-3">
            <div>
              <h3 className="flex items-center gap-1.5 font-semibold">{tr("invoice-preview-step-heading")}{!profileLocal && <Hint id="invoice-preview-step-description" />}</h3>
            </div>
            <div>
              <Label htmlFor="invoice-template-sample">{tr("invoice-template-sample-data")}</Label>
              <p className={uiText.hint}>
                {tr(profileLocal ? "profile-templates-sample" : "invoice-template-sample-data-description")}
              </p>
            </div>
            <Textarea
              id="invoice-template-sample"
              disabled={busy}
              value={templateSampleJson}
              onChange={(event) => {
                setEditedSample(event.target.value === suggestedSample ? null : event.target.value);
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
            {previewUnavailable && <PdfRetry onRetry={() => void guard(previewInvoiceTemplate)} />}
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
            {!profileLocal && templatePreviewUrl && templateMapping?.candidate && !updating && (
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
          {!profileLocal && <Disclosure className="rounded-lg border bg-muted p-3 text-xs">
            <DisclosureTrigger className="cursor-pointer font-medium">{tr("invoice-contract-format-help")}<Hint id="invoice-contract-format-description" /></DisclosureTrigger><DisclosureContent>
            <pre className="mt-2 overflow-x-auto rounded-lg border bg-background p-3">
              <code>
                #let kompress_fields = (&#10;  &quot;invoice.number&quot;,&#10;  &quot;items[].description&quot;,&#10;)&#10;&#10;#let kompress_render(data) = [&#10;  = Invoice #data.number&#10;]
              </code>
            </pre>
          </DisclosureContent></Disclosure>}
          </>)}
        </CardContent>
      </Card>}
      {profileMatch && (profileMatch.kind === "existing"
        ? <ExistingTextTemplateTables match={profileMatch} saved={editing?.existingTables} busy={activationBusy}
            parentLinks={parentLinks} onLinkChange={onLinkChange} onSubmit={async mapping => { setError(""); setReview(mapping); }} />
        : <ErrorAlert>{tableProblem(profileMatch)}</ErrorAlert>)}
      {profileLocal && review && templateMapping && <TemplateReview name={templateMapping.templateName} profile={profile}
        table={templateMapping.inputTableName} fields={templateMapping.fieldPaths} attachment={review.existingTables}
        activeVersion={editing && versionLabel(editing)} version={templateMapping.versionLabel}
        profileLocal publish={false} busy={busy} error={error} onCancel={() => setReview(undefined)}>
        <Button disabled={activationBusy} onClick={() => void guardActivation(null, saveProfileTypst)}>{tr("text-template-save")}</Button>
      </TemplateReview>}
      {!profileLocal && updating && !needsBindings && <div className="space-y-3 rounded-lg border p-4">
        <p className="text-sm">{tr("invoice-update-description")}</p>
        <Button disabled={activationBusy} onClick={() => void applyReviewedTemplateMapping({ tables: [], fieldBindings: [] })
          .catch((cause) => setError(translateError(cause)))}>{tr("invoice-update-layout")}</Button>
      </div>}
      {!profileLocal && templateMapping && (!updating || needsBindings) && <fieldset className="min-w-0 space-y-3" disabled={busy || closingDirty} hidden={templateMapping.candidate && !reviewedTemplateSignature}>
        {!updating && !selectedEnabled && <div className="flex flex-wrap gap-2">
          <Button variant={setup === "create" ? "default" : "outline"} onClick={() => void guard(current => switchSetup("create", current))}>
            {tr("text-template-create-tables")}
          </Button>
          {catalogueMatch?.kind === "existing" && <Button variant={setup === "attach" ? "default" : "outline"}
            onClick={() => void guard(current => switchSetup("attach", current))}>{tr("text-template-existing")}</Button>}
          <Button variant={setup === "map" ? "default" : "outline"} onClick={() => void guard(current => switchSetup("map", current))}>
            {tr(catalogueMatch?.kind === "existing" ? "documents-map-fields" : "text-template-existing")}
          </Button>
        </div>}
        {mapping.unsupported.length ? <FeedbackAlert tone="warning">
          {tr("invoice-template-fields-unbound", { fields: mapping.unsupported.join(", ") })}
        </FeedbackAlert> : setup === "attach" && catalogueMatch?.kind === "existing" ? <ExistingTextTemplateTables
          parentLinks={parentLinks} onLinkChange={onLinkChange}
          match={catalogueMatch} busy={activationBusy} onSubmit={applyReviewedTemplateMapping} />
        : setup !== "create" ? <ExistingTemplateMapping key={templateMappingKey(templateMapping)}
          fields={mapping.fields} tables={linkedTables} profile={profile} suggestedRoot={templateMapping.inputTableName}
          saved={installation?.existingTables ?? installation?.generatedTables} savedFields={installation?.customFields}
          onDirtyChange={setMappingDirty} busy={activationBusy || closingDirty}
          submitLabel={tr("template-workspace-review")} onSubmit={applyReviewedTemplateMapping} />
        : <InvoiceTemplateMappingEditor
          key={templateMappingKey(templateMapping)}
          onDirtyChange={setMappingDirty}
          allowRootChange={!templateMapping.candidate}
          profileName={profile}
          templateName={templateMapping.templateName}
          inputTableName={templateMapping.inputTableName}
          templateVersionLabel={templateMapping.versionLabel}
          heading={templateMapping.candidate ? tr("invoice-mapping-step-heading") : tr("invoice-mapping-heading")}
          fieldPaths={templateMapping.fieldPaths}
          columnTypes={visibleColumnTypes}
          moduleMapping={moduleMapping}
          columnTypeGroups={columnTypeGroups}
          linkTargets={linkTargets}
          sourceTables={invoiceSourceTables}
          busy={activationBusy}
          submitLabel={tr(templateMapping.candidate ? "invoice-publish-and-apply" : "template-workspace-review")}
          onSubmit={applyReviewedTemplateMapping}
        />}
      </fieldset>}
      {review && selectedCatalogueTemplate && <TemplateReview name={selectedCatalogueTemplate.templateName} profile={profile}
        table={review.existingTables?.root_table ?? review.tables[0]?.definition.table_name ?? selectedEnabled?.inputTableName ?? selectedCatalogueTemplate.inputTableName} fields={selectedCatalogueTemplate.fieldPaths}
        layout={selectedCatalogueTemplate.format === "text" ? selectedCatalogueTemplate.pdfLayout ?? DEFAULT_TEXT_PDF_LAYOUT : undefined}
        attachment={review.existingTables ?? selectedEnabled?.existingTables} version={versionLabel(selectedCatalogueTemplate)}
        publish={false} busy={busy} error={error} onCancel={() => setReview(undefined)}>
        <Button disabled={activationBusy} onClick={() => void guardActivation(null, current => applyTemplate(review, current))
          .catch(cause => setError(translateError(cause)))}>{tr("invoice-enable-for-profile")}</Button>
      </TemplateReview>}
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
