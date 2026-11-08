import { canSourceColumn, sourcedSourceTablesFromDetails } from "@/lib/sourcedDefinition";
import { SourcedDefinitionEditor } from "@/components/forms/SourcedDefinitionEditor";
import { MoneyConversionFields } from "@/components/design/MoneyConversionFields";
import type { ConversionDefinition, InvoiceTemplateFormat } from "@/api/tauri";
import { actionIn } from "@/lib/keybindings";
import { PageLayout } from "@/components/layout/PageLayout";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/components/layout/Disclosure";
import { formatTemporal } from "@/lib/temporal";
import { normalizeDeleteConfirmation } from "@/lib/deleteConfirmation";
import { CatalogFeature, supportsCatalogFeature, ManagedTableKind, parseManagedTableKind } from "@/lib/protocolEnums";
import { translate as tr, translateError, translateSystemMessage } from "@/i18n";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { CarryEditor } from "@/components/forms/CarryEditor";
import { BlueprintContents } from "@/components/forms/BlueprintContents";
import { BlueprintImportPlan } from "@/components/forms/BlueprintImportPlan";
import { SingleEntryWorkflowEditor } from "@/components/modules/SingleEntryWorkflowEditor";
import { ModuleSettings } from "@/components/modules/ModuleSettings";
import { EXCHANGE_RATES_MODULE, moduleAllowsFieldType, moduleScope } from "@/lib/modules";
import { invalidateModuleConfiguration, useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { canManage, STRUCT_TABLE } from "@/lib/authz";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TabsContent } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ArrowUp, ArrowDown, GripVertical, CheckCircle2, ShieldAlert, Wrench, History, Columns3, Copy, Download, FileText, Plus, Save, Trash2, Upload } from "lucide-react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { hasInvoiceRenderFunction } from "@/lib/invoiceHydration";
import { invoiceTemplatesFromResponse, type InvoiceTemplateSummary } from "@/lib/invoiceTemplates";
import { TextTemplateEditor } from "@/components/invoices/TextTemplateEditor";
import { InvoiceTemplateMappingEditor } from "@/components/invoices/InvoiceTemplateMappingEditor";
import type { InvoiceSourceTable } from "@/components/invoices/InvoiceTemplateMappingEditor";
import type { ApplyInvoiceTemplateMapping } from "@/lib/invoiceTemplateMapping";
import { hasValidColumnDisplayNameBoundary } from "@/lib/columnDisplayNames";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { currencySourceTablesFromDetails, linkTargetsFromCatalog, projectionLinkFromColumn, projectionLinksForTableFromCatalog, projectionLinksFromColumns, projectionSourceTablesFromDetails, type ProjectionLink, type ProjectionSourceTable } from "@/lib/linkProjections";

import { PhysicalDefinitionEditor } from "@/components/forms/PhysicalDefinitionEditor";
import { CashRoundingSettings } from "@/components/forms/CashRoundingSettings";
import { initialPhysicalEntries, physicalRoot, physicalReplacement, type PhysicalEntry } from "@/lib/physicalDefinition";

import { expandedRemovalIds } from "@/lib/columnRemoval";
import { parseBlueprintDraft, type BlueprintCreatedTable, type BlueprintSource } from "@/lib/blueprintDraft";
import { useLocation, useNavigate } from "react-router-dom";
import { uiText } from "@/lib/uiText";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionSwitcher } from "@/components/layout/SectionSwitcher";
import { Placeholder } from "@/components/layout/Placeholder";
import { MessageDialog } from "@/components/layout/MessageDialog";
import { useConfirm } from "@/components/layout/ConfirmDialogProvider";
import { RefreshButton } from "@/components/layout/RefreshButton";
import { emptyPerRowCurrency, PER_ROW_CURRENCY, PerRowCurrencyFields, rowCurrencyDefinition, type PerRowCurrency } from "@/components/design/PerRowCurrencyFields";

type DetailColumn = {
  column_id: string;
  name: string;
  field_type: string;
  sql_type: string;
  currency: string;
  per_row_currency: boolean;
  quantity_ledger: boolean;
  rounded: boolean;
  generated: boolean;
  read_only: boolean;
  generated_from: string;
  sourced_value?: import("@/api/tauri").SourcedValueDefinition | null;
  linked_value?: { link_column: string; source_column: string };
  renameable: boolean;
  required: boolean;
  position: number;
  removable: boolean;
  selected_for_removal: boolean;
  system: boolean;
  hidden_from_forms: boolean;
  row_display: boolean;
  option_value_aliases: Array<{ value: string; alias: string }>;
};

const TYPE_DISPLAY_ORDER = [
  "text", "boolean", "money", "account", "accounting",
  "int", "bigint", "numeric", "temporal", "duration", "period", "phone",
  "iban", "email_address", "credit_card", "gtin", "link", "from",
];
const PROFILE_ONLY_TYPES = ["account", "accounting"];
const ACCOUNTING_TYPES = ["account", "accounting", "account_group", "account_balance_side", "account_statement_class", "account_currency", "account_revaluation_adjustment", "account_revaluation_gain", "account_revaluation_loss", "account_revaluation_policy", "account_revaluation_source", "account_revaluation_period", "accounting_payment_method"];
const NEW_COPY_PROFILE = "__create_new_profile__";

function expandCopyTableSelection(seed: string[], available: string[], dependencies: Record<string, string[]>, existingTargetTables: string[] = []): string[] {
  const selected = new Set(seed);
  const copyable = new Set(available);
  const existing = new Set(existingTargetTables);
  const pending = [...seed];
  while (pending.length > 0) {
    const source = pending.pop();
    if (!source) continue;
    for (const dependency of dependencies[source] ?? []) {
      if (!copyable.has(dependency) || existing.has(dependency) || selected.has(dependency)) continue;
      selected.add(dependency);
      pending.push(dependency);
    }
  }
  return available.filter((candidate) => selected.has(candidate));
}

function blueprintErrorMessage(error: unknown): string {
  const message = translateError(error);
  const detailSeparator = message.indexOf("\n\n");
  return detailSeparator === -1 ? message : message.slice(detailSeparator + 2);
}

function isAutomaticallyIndexedFieldType(fieldType: unknown): boolean {
  const normalized = String(fieldType ?? "").trim().toLowerCase();
  return normalized === "account" || normalized === "link" || normalized.startsWith("link(");
}

function isAutomaticallyIndexedColumn(column: DetailColumn): boolean {
  const fieldType = column.field_type.trim().toLowerCase();
  return column.system || fieldType === "account" || fieldType === "link" || fieldType.startsWith("link(");
}

function flagsFor(col: DetailColumn): string[] {
  const flags: string[] = [];
  if (col.currency) flags.push(col.currency);
  else if (col.per_row_currency) flags.push(tr("column-flag-currency-per-row"));
  if (col.rounded) flags.push(tr("column-flag-half-up"));
  if (col.quantity_ledger) flags.push(tr("column-flag-quantity-ledger"));
  if (col.read_only) flags.push(tr("column-flag-read-only"));
  if (col.linked_value) flags.push(tr("column-flag-generated-from", { source: `${col.linked_value.link_column} → ${col.linked_value.source_column}` }));
  else if (col.generated_from) flags.push(tr("column-flag-generated-from", { source: col.generated_from }));
  else if (col.generated) flags.push(tr("column-flag-generated"));
  if (col.system) flags.push(tr("column-flag-system"));
  if (col.hidden_from_forms) flags.push(tr("column-flag-hidden-from-forms"));
  return flags;
}

export default function DesignPage({ scope = "table", initialTab = "general" }: { scope?: "table" | "profile"; initialTab?: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const confirm = useConfirm();
  const profileSettings = scope === "profile";
  const auth = useAuth();
  const endpoint = useConnection((state) => state.endpoint);
  const canManageTables = canManage(auth.permissions, STRUCT_TABLE);
  const ws = useWorkspace();
  const profile = profileSettings ? ws.selectedProfile : ws.selectedProfileForTable || ws.selectedProfile;
  const table = profileSettings ? "" : ws.selectedTable;
  const loadRequest = useRef(0);

  const [tab, setTab] = useState(location.state?.blueprintSource ? "profile" : location.state?.tab === "modules" && profileSettings ? "modules" : initialTab);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [columns, setColumns] = useState<DetailColumn[]>([]);
  const [columnTypes, setColumnTypes] = useState<string[]>([]);
  const [columnTypeMeta, setColumnTypeMeta] = useState<Record<string, any>>({});
  const [columnTypeGroups, setColumnTypeGroups] = useState<Record<string, string[]>>({});
  const [currencyCodes, setCurrencyCodes] = useState<string[]>([]);
  const [linkTargets, setLinkTargets] = useState<string[]>([]);
  const [existingProjectionLinks, setExistingProjectionLinks] = useState<ProjectionLink[]>([]);
  const [sourcedSourceTables, setSourcedSourceTables] = useState<ProjectionSourceTable[]>([]);
  const [projectionSourceTables, setProjectionSourceTables] = useState<ProjectionSourceTable[]>([]);
  const [currencySourceTables, setCurrencySourceTables] = useState<ProjectionSourceTable[]>([]);
  const [invoiceSourceTables, setInvoiceSourceTables] = useState<InvoiceSourceTable[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [hasData, setHasData] = useState(false);
  const [isSystemTable, setIsSystemTable] = useState(false);
  const [featureTable, setFeatureTable] = useState<{ key: string; catalog_features?: number[] } | null>(null);
  const [isGlobalTable, setIsGlobalTable] = useState(false);
  const modules = useModuleConfiguration(moduleScope(!profileSettings && isGlobalTable ? "global" : profile));
  // A profile uses one document provider; its templates are in that format.
  const documentFormat: InvoiceTemplateFormat | null = modules.configuration?.effective_modules.includes("documents_text")
    ? "text"
    : modules.configuration?.effective_modules.includes("documents_typst") ? "typst" : null;
  const [singleEntryTable, setSingleEntryTable] = useState<{ profile: string; table: string; id: string } | null>(null);
  const [rowVersion, setRowVersion] = useState(0);
  const [staged, setStaged] = useState<any[]>([]);
  const [physicalRows, setPhysicalRows] = useState<PhysicalEntry[]>([]);
  const [physicalDirty, setPhysicalDirty] = useState(false);
  const [newTableName, setNewTableName] = useState("");

  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState("text");
  const [newGroupType, setNewGroupType] = useState("");
  const [newCurrency, setNewCurrency] = useState("");
  const [newRequired, setNewRequired] = useState(false);
  const [newIndexed, setNewIndexed] = useState(false);
  const [newQuantityLedger, setNewQuantityLedger] = useState(false);
  const [newRounded, setNewRounded] = useState(false);
  const [newLinkTarget, setNewLinkTarget] = useState("");
  const [newFromLink, setNewFromLink] = useState("");
  const [newConversion, setNewConversion] = useState<ConversionDefinition | null>(null);
  const [newPerRow, setNewPerRow] = useState<PerRowCurrency | null>(null);
  const [newFromSource, setNewFromSource] = useState("");

  const [copyDestination, setCopyDestination] = useState("");
  const [copyNewTarget, setCopyNewTarget] = useState("");
  const [copyAvailableTables, setCopyAvailableTables] = useState<string[]>([]);
  const [copyDependencies, setCopyDependencies] = useState<Record<string, string[]>>({});
  const [copySelectedTables, setCopySelectedTables] = useState<string[]>([]);
  const [copyTargetTables, setCopyTargetTables] = useState<string[]>([]);
  const [copyTargetLoading, setCopyTargetLoading] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [copySuccess, setCopySuccess] = useState<{ source: string; target: string; count: number; scripts: number; warnings: string } | null>(null);
  const [blueprintSource, setBlueprintSource] = useState<BlueprintSource | null>(location.state?.blueprintSource ?? null);
  const [blueprintTarget, setBlueprintTarget] = useState(blueprintSource?.target ?? profile);
  const [blueprintCatalog, setBlueprintCatalog] = useState<{ target: string; tables: BlueprintCreatedTable[] } | null>(null);
  const [blueprintCatalogLoading, setBlueprintCatalogLoading] = useState(false);
  const [blueprintExportError, setBlueprintExportError] = useState("");
  const [blueprintExportSuccess, setBlueprintExportSuccess] = useState("");
  const [blueprintImportError, setBlueprintImportError] = useState("");
  const [blueprintImportSuccess, setBlueprintImportSuccess] = useState(false);
  const [blueprintImportSuccessOpen, setBlueprintImportSuccessOpen] = useState(false);
  const [blueprintImporting, setBlueprintImporting] = useState(false);
  const [blueprintPlan, setBlueprintPlan] = useState<{ target: string; json: string; hash: string; canImport: boolean; actions: Array<{ action: string; resource: string; detail: string }> } | null>(null);
  const blueprintImportDisabledReason = blueprintImportSuccess ? "blueprint-import-success"
    : blueprintImporting ? "blueprint-import-working"
    : busy ? "blueprint-review-busy"
    : !blueprintTarget.trim() ? "blueprint-review-target-required"
    : blueprintCatalogLoading ? "blueprint-review-loading" : null;
  const [templateSetupSuccess, setTemplateSetupSuccess] = useState<{ name: string; table: string } | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [templateTable, setTemplateTable] = useState("");
  const [templatePath, setTemplatePath] = useState("");
  const [templateSource, setTemplateSource] = useState("");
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
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleteProfileConfirmation, setDeleteProfileConfirmation] = useState("");
  const [deletedProfileSuccess, setDeletedProfileSuccess] = useState<string | null>(null);
  const [stagedAliases, setStagedAliases] = useState<Record<string, string>>({});
  const [stagedColumnOrder, setStagedColumnOrder] = useState<string[]>([]);
  const [draggedColumn, setDraggedColumn] = useState<string | null>(null);
  const columnDragCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => columnDragCleanup.current?.(), [profile, table, tab]);
  const [columnDropTarget, setColumnDropTarget] = useState<{ id: string; after: boolean } | null>(null);
  const [rowDisplayColumns, setRowDisplayColumns] = useState<string[]>([]);
  const [stagedRowDisplayColumns, setStagedRowDisplayColumns] = useState<string[]>([]);
  const [tableIndexes, setTableIndexes] = useState<string[]>([]);
  const [stagedTableIndexes, setStagedTableIndexes] = useState<string[]>([]);
  const [stagedRequired, setStagedRequired] = useState<Record<string, boolean>>({});
  const [stagedOptionAliases, setStagedOptionAliases] = useState<Record<string, Record<string, string>>>({});
  const [templateMapping, setTemplateMapping] = useState<{ fieldPaths: string[]; templateVersionId: string; versionLabel: string; templateName: string; inputTableName: string; candidate: boolean } | null>(null);
  const normalizedDeleteConfirmation = normalizeDeleteConfirmation(deleteConfirmation);
  const normalizedDeleteTarget = normalizeDeleteConfirmation(table);
  const normalizedDeleteProfileConfirmation = normalizeDeleteConfirmation(deleteProfileConfirmation);
  const normalizedDeleteProfileTarget = normalizeDeleteConfirmation(profile);

  const featuresLoaded = featureTable?.key === JSON.stringify([profile, table]);
  const supports = (feature: CatalogFeature) => featuresLoaded && supportsCatalogFeature(featureTable!, feature);
  const canAddColumns = supports(CatalogFeature.AddColumns);
  const canReplaceDefinition = supports(CatalogFeature.ReplaceDefinition);
  const canAdjustDefinition = canReplaceDefinition && !hasData;
  const canPresentColumns = supports(CatalogFeature.ColumnPresentation);
  const canRequireColumns = supports(CatalogFeature.ColumnRequired);
  const canSetFormVisibility = supports(CatalogFeature.ColumnFormVisibility);
  const canAliasOptions = supports(CatalogFeature.ColumnOptionAliases);
  const canSetRowDisplay = supports(CatalogFeature.RowDisplayColumns);
  const canSetIndexes = supports(CatalogFeature.Indexes);
  const canDeleteTable = supports(CatalogFeature.DeleteTable);
  const canSetDataEntry = supports(CatalogFeature.WriteRows);
  const hasColumnSettings = canAddColumns || canReplaceDefinition || canRequireColumns;
  const hasPresentationSettings = canPresentColumns || canSetFormVisibility || canAliasOptions || canSetRowDisplay;
  const hasSettings = hasColumnSettings || hasPresentationSettings || canSetIndexes || canDeleteTable || canSetDataEntry
    || supports(CatalogFeature.Validation) || supports(CatalogFeature.Scripts);
  const canConfigureSingleEntry = !!singleEntryTable && singleEntryTable.profile === profile && singleEntryTable.table === table && !isSystemTable && !isGlobalTable;
  const visibleTab = profileSettings || tab === "general" || tab === "history"
    || (tab === "columns" && hasColumnSettings)
    || (tab === "physical" && (canReplaceDefinition || canAddColumns))
    || (tab === "presentation" && hasPresentationSettings)
    || (tab === "single-entry" && canConfigureSingleEntry)
    || (tab === "indexes" && canSetIndexes)
    || (tab === "danger" && canDeleteTable)
    || (tab === "data-entry" && canSetDataEntry) ? tab : "general";
  const editingPhysicalDefinition = visibleTab === "physical" && canReplaceDefinition && !hasData;
  const physicalOriginal = useMemo(() => initialPhysicalEntries(columns), [columns]);
  const physicalRetainedIds = new Set(physicalRows.filter((row) => row.kind === "existing").map((row) => row.column.column_id));
  const formExistingColumns = editingPhysicalDefinition
    ? columns.filter((column) => physicalRetainedIds.has(physicalRoot(column, columns).column_id)) : columns;
  const formPendingColumns = editingPhysicalDefinition
    ? physicalRows.filter((row) => row.kind === "new").map((row) => row.column) : staged;
  const presentationColumns = useMemo(() => {
    const columnsById = new Map(columns.map((column) => [column.column_id, column]));
    return stagedColumnOrder.map((columnId) => columnsById.get(columnId)).filter((column): column is DetailColumn => !!column);
  }, [columns, stagedColumnOrder]);
  const presentationDirty = useMemo(() => {
    if (presentationColumns.length !== columns.length) return false;
    return presentationColumns.some((column, index) => column.column_id !== columns[index]?.column_id)
      || columns.some((column) => column.renameable && (stagedAliases[column.column_id] ?? column.name) !== column.name);
  }, [columns, presentationColumns, stagedAliases]);
  const rowDisplayCandidates = useMemo(
    () => columns.filter((column) => !column.system && !column.hidden_from_forms),
    [columns],
  );
  const rowDisplayDirty = useMemo(
    () => stagedRowDisplayColumns.length !== rowDisplayColumns.length
      || stagedRowDisplayColumns.some((column, index) => column !== rowDisplayColumns[index]),
    [rowDisplayColumns, stagedRowDisplayColumns],
  );
  const indexesDirty = useMemo(
    () => stagedTableIndexes.length !== tableIndexes.length
      || stagedTableIndexes.some((index, position) => index !== tableIndexes[position]),
    [stagedTableIndexes, tableIndexes],
  );
  const requiredDirty = useMemo(
    () => columns.some((column) => (stagedRequired[column.column_id] ?? column.required) !== column.required),
    [columns, stagedRequired],
  );
  const structuralDirty = useMemo(() => staged.length > 0
    || columns.some((column) => column.selected_for_removal)
    || (!!newTableName.trim() && newTableName.trim() !== table),
  [columns, newTableName, staged, table]);
  const visibleColumnTypes = useMemo(() => columnTypes.filter((type) => {
    const members = columnTypeGroups[type] ?? [];
    const allowed = (member: string) => (!isGlobalTable || !PROFILE_ONLY_TYPES.includes(member)) && moduleAllowsFieldType(modules.configuration, member);
    return members.length ? members.some(allowed) : allowed(type);
  }), [columnTypeGroups, columnTypes, isGlobalTable, modules.configuration]);
  const newGroupMembers = useMemo(() => (columnTypeGroups[newType] ?? []).filter((member) => (!isGlobalTable || !PROFILE_ONLY_TYPES.includes(member)) && moduleAllowsFieldType(modules.configuration, member)), [columnTypeGroups, isGlobalTable, newType, modules.configuration]);
  const newConcreteType = newGroupMembers.length ? newGroupType : newType;
  const newTypeMeta = columnTypeMeta[newConcreteType] ?? {};
  const availableFromLinks = [
    ...existingProjectionLinks.filter((link) => formExistingColumns.some((column) => column.name === link.name)
      && (visibleTab === "physical" || !columns.some((column) => column.name === link.name && column.selected_for_removal))),
    ...projectionLinksFromColumns(formPendingColumns),
  ];
  const newFromLinkColumn = availableFromLinks.find((column) => column.name === newFromLink);
  const newFromSourceColumns = projectionSourceTables.find((sourceTable) => sourceTable.name === newFromLinkColumn?.target)?.columns ?? [];
  const newAutomaticallyIndexed = isAutomaticallyIndexedFieldType(newConcreteType);
  const newTypeRequiresCurrency = newTypeMeta.requires_currency || newTypeMeta.requiresCurrency;
  const canAddColumn = !busy && !!table && canManageTables && canAddColumns;

  let newProjectionSummary = tr("builder-from-hint");
  if (availableFromLinks.length > 0 && newFromLink) {
    if (newFromSource) {
      newProjectionSummary = tr("builder-from-preview", { link: newFromLink, source: newFromSource });
    } else if (newFromSourceColumns.length === 0) {
      newProjectionSummary = tr("builder-from-no-source-columns");
    }
  }

  const newGroupLabel = newType === "gtin" ? tr("td-gtin-type") : newType === "accounting" ? tr("td-accounting-type") : tr("td-temporal-type");
  const newGroupPlaceholder = newType === "gtin" ? tr("td-choose-gtin-length") : newType === "accounting" ? tr("td-choose-accounting-type") : tr("td-choose-temporal-type");
  const availableProfiles = useMemo(
    () => Array.from(new Set([profile, ...ws.profiles].filter((candidate) => candidate && (!profileSettings || candidate !== "global")))).sort(),
    [profile, profileSettings, ws.profiles],
  );
  const copyExistingDestinations = useMemo(
    () => availableProfiles.filter((candidate) => candidate !== profile),
    [availableProfiles, profile],
  );
  const copyTarget = copyDestination === NEW_COPY_PROFILE ? copyNewTarget.trim() : copyDestination;
  const copyConflicts = useMemo(
    () => copySelectedTables.filter((candidate) => copyTargetTables.includes(candidate)),
    [copySelectedTables, copyTargetTables],
  );
  const copyMissingDependencies = useMemo(() => Array.from(new Set(copySelectedTables.flatMap((candidate) =>
    (copyDependencies[candidate] ?? []).filter((dependency) => copyAvailableTables.includes(dependency)
      && !copySelectedTables.includes(dependency) && !copyTargetTables.includes(dependency)),
  ))).sort(), [copyAvailableTables, copyDependencies, copySelectedTables, copyTargetTables]);
  const canCopyTables = !busy
    && !copyTargetLoading
    && !!copyTarget
    && copyTarget !== profile
    && copySelectedTables.length > 0
    && copyConflicts.length === 0
    && copyMissingDependencies.length === 0;

  const designSelectionDirty = useMemo(() => presentationDirty
    || physicalDirty
    || rowDisplayDirty
    || indexesDirty
    || requiredDirty
    || staged.length > 0
    || columns.some((column) => column.selected_for_removal)
    || (!!newTableName && newTableName.trim() !== table)
    || columns.some((column) => column.option_value_aliases.some((option) => (stagedOptionAliases[column.column_id]?.[option.value] ?? option.alias) !== option.alias)),
  [columns, indexesDirty, newTableName, physicalDirty, presentationDirty, requiredDirty, rowDisplayDirty, staged, stagedOptionAliases, table]);
  const columnCountsLabel = useMemo(() => {
    const user = columns.filter((c) => !c.system).length;
    const system = columns.filter((c) => c.system).length;
    return tr("ui-user-user-system-system", { user: user, system: system });
  }, [columns]);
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
  useEffect(() => { if (!blueprintSource) setBlueprintTarget(profile); }, [profile, blueprintSource]);
  useEffect(() => { if (blueprintSource) void api.logBlueprintImportStage("preview-rendered"); }, [blueprintSource]);
  useEffect(() => {
    if (!blueprintSource) return;
    let cancelled = false;
    setBlueprintCatalog(null);
    setBlueprintCatalogLoading(true);
    void api.getProfileTree().then((tree: any) => {
      if (cancelled) return null;
      const exists = (tree.profiles ?? []).some((candidate: any) => candidate.name === blueprintTarget);
      return api.getTableCatalog(exists ? blueprintTarget : undefined);
    }).then((catalog: any) => {
      if (cancelled || !catalog) return;
      setBlueprintCatalog({ target: blueprintTarget, tables: (catalog.tables ?? []).map((table: any) => ({
        name: String(table.name), global: !!table.global, profile: String(table.profile_name ?? table.profileName ?? ""),
      })) });
    }).catch((error) => {
      if (!cancelled) setBlueprintImportError(translateError(error));
    }).finally(() => {
      if (!cancelled) setBlueprintCatalogLoading(false);
    });
    return () => { cancelled = true; };
  }, [blueprintSource, blueprintTarget]);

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
      setImportedTemplateFields(fieldPaths);
      setSelectedCatalogueTemplateName("");
      setTemplateName(suggestedName);
      setTemplateTable(suggestedName);
      clearTemplatePreview();
      if (documentFormat !== "text") setOk(tr("invoice-import-read-success", { count: String(fieldPaths.length) }));
    } catch (cause: any) {
      setTemplatePath("");
      setTemplateSource("");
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
    return { format: documentFormat, source: templateSource, compilerVersion, fieldPaths, signature: `${documentFormat}\n${templateName.trim().toLocaleLowerCase()}\n${templateTable.trim().toLocaleLowerCase()}\n${compilerVersion}\n${JSON.stringify(sample)}\n${templateSource}` };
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
        const registered: any = await api.registerInvoiceTemplate(templateName.trim(), templateTable.trim(), candidate.source, candidate.compilerVersion, candidate.format);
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

  async function load() {
    const request = ++loadRequest.current;
    setFeatureTable(null);
    if (!profile) {
      setExistingProjectionLinks([]);
      setProjectionSourceTables([]);
      setCurrencySourceTables([]);
      setCopyAvailableTables([]);
      setCopyDependencies({});
      return;
    }
    setBusy(true);
    setError("");
    try {
      const [details, types, catalog] = await Promise.all([
        api.getProfileDetails(profile),
        api.listColumnTypes(),
        api.getTableCatalog(profile),
      ]);
      if (request !== loadRequest.current) return;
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
      setCurrencyCodes((types.currency_codes ?? types.currencyCodes ?? []).map(String));
      const copyableTables = Array.from(new Set<string>((details.tables ?? [])
        .filter((candidate: any) => parseManagedTableKind(candidate.table_kind ?? candidate.tableKind) === ManagedTableKind.Dynamic && !candidate.global && (candidate.profile_name ?? candidate.profileName ?? profile) === profile)
        .map((candidate: any) => String(candidate.name)))).sort();
      const copyableNames = new Set(copyableTables);
      setCopyAvailableTables(copyableTables);
      setCopyDependencies(Object.fromEntries((catalog.tables ?? [])
        .filter((candidate: any) => copyableNames.has(String(candidate.name)))
        .map((candidate: any) => [String(candidate.name), Array.from(new Set<string>((candidate.depends_on ?? candidate.dependsOn ?? [])
          .map((dependency: any) => String(typeof dependency === "string" ? dependency : dependency.table_name ?? dependency.tableName ?? ""))
          .filter(Boolean)))])));
      const detail = table ? (details.tables ?? []).find((t: any) => t.name === table) : null;
      const targets = linkTargetsFromCatalog(catalog, table, !!detail?.global);
      setLinkTargets(targets);
      setExistingProjectionLinks(table ? projectionLinksForTableFromCatalog(catalog, table) : []);
      setProjectionSourceTables(projectionSourceTablesFromDetails(details, targets));
      setSourcedSourceTables(sourcedSourceTablesFromDetails(details, [...targets, table]));
      setCurrencySourceTables(currencySourceTablesFromDetails(details, targets));
      setInvoiceSourceTables((details.tables ?? []).filter((candidate: any) => parseManagedTableKind(candidate.table_kind ?? candidate.tableKind) === ManagedTableKind.Dynamic).map((candidate: any) => ({
        name: String(candidate.name),
        columns: (candidate.columns ?? []).map((column: any) => ({ name: String(column.name), fieldType: String(column.field_type ?? column.fieldType ?? "text") })),
      })));
      if (!table) {
        setColumns([]);
        setStagedAliases({});
        setStagedColumnOrder([]);
        setRowDisplayColumns([]);
        setStagedRowDisplayColumns([]);
        setTableIndexes([]);
        setStagedTableIndexes([]);
        setStagedRequired({});
        setHasData(false);
        setIsSystemTable(false);
        setFeatureTable(null);
        setIsGlobalTable(false);
        setNewTableName("");
        return;
      }
      if (!detail) {
        setError(tr("dynamic-table-table-was-not-found-in-profile", { table: table, profile: profile }));
        return;
      }
      setSingleEntryTable((catalog.tables ?? []).some((candidate: { name: string; global: boolean }) => candidate.name === "se_periods" && !candidate.global)
        ? { profile, table, id: String(detail.id) } : null);
      setRowVersion(detail.row_version ?? detail.rowVersion ?? detail.row_version ?? detail.rowVersion ?? 0);
      setHasData(!!(detail.has_data ?? detail.hasData));
      setIsSystemTable(parseManagedTableKind(detail.table_kind ?? detail.tableKind) !== ManagedTableKind.Dynamic);
      setIsGlobalTable(!!detail.global);
      setNewTableName(detail.name ?? table);
      const behaviors: Record<string, any> = detail.column_behaviors ?? detail.columnBehaviors ?? {};
      const loadedRowDisplayColumns: string[] = detail.row_display_columns ?? detail.rowDisplayColumns ?? [];
      const loadedIndexes: string[] = detail.indexes ?? [];
      const rowDisplayColumnNames = new Set<string>(loadedRowDisplayColumns);
      const rawCols: any[] = detail.columns ?? [];
      const structure: any = await api.getTableStructure(profile, table).catch(() => null);
      const cols: DetailColumn[] = rawCols.map((col: any, idx: number) => {
        const b = behaviors[col.name] ?? {};
        const structureColumn = (structure?.columns ?? []).find((candidate: any) => candidate.name === col.name);
        const optionValueAliases: any[] = b.option_value_aliases ?? b.optionValueAliases ?? [];
        return {
          column_id: String(b.column_id ?? b.columnId ?? col.column_id ?? col.columnId ?? idx + 1),
          name: col.name,
          field_type: col.field_type ?? col.fieldType ?? col.type ?? "text",
          sql_type: col.sql_type ?? col.sqlType ?? "",
          currency: structureColumn ? structureColumn.currency ?? "" : col.currency ?? "",
          per_row_currency: !!structureColumn?.currency_column,
          quantity_ledger: !!(col.quantity_ledger ?? col.quantityLedger ?? b.quantity_ledger),
          rounded: !!(col.rounded ?? b.rounded),
          generated: !!(col.generated ?? b.generated),
          read_only: !!(structureColumn?.read_only ?? col.read_only ?? col.readOnly ?? b.read_only ?? b.readOnly),
          generated_from: String(b.generated_from ?? b.generatedFrom ?? col.generated_from ?? ""),
          sourced_value: col.sourced_value ?? undefined,
          linked_value: col.linked_value ?? undefined,
          system: !!b.system,
          renameable: !!b.renameable,
          required: !!col.required,
          position: idx,
          removable: !b.system && (!!col.linked_value || (!b.read_only && !b.readOnly && !b.generated)),
          selected_for_removal: false,
          hidden_from_forms: !!(b.hidden_from_forms ?? b.hiddenFromForms),
          row_display: rowDisplayColumnNames.has(col.name),
          option_value_aliases: optionValueAliases.map((option: any) => ({
            value: String(option.value),
            alias: String(option.alias),
          })),
        };
      });
      setColumns(cols);
      setPhysicalRows(initialPhysicalEntries(cols));
      setPhysicalDirty(false);
      setStagedAliases(Object.fromEntries(cols.map((column) => [column.column_id, column.name])));
      setStagedColumnOrder(cols.map((column) => column.column_id));
      setRowDisplayColumns(loadedRowDisplayColumns);
      setStagedRowDisplayColumns(loadedRowDisplayColumns);
      setTableIndexes(loadedIndexes);
      setStagedTableIndexes(loadedIndexes);
      setStagedRequired(Object.fromEntries(cols.map((column) => [column.column_id, column.required])));
      setStagedOptionAliases(Object.fromEntries(cols.map((col) => [
        col.column_id,
        Object.fromEntries(col.option_value_aliases.map((option) => [option.value, option.alias])),
      ])));
      setFeatureTable({ key: JSON.stringify([profile, table]), catalog_features: detail.catalog_features });
    } catch (e: any) {
      if (request !== loadRequest.current) return;
      setError(translateError(e));
    } finally {
      if (request === loadRequest.current) setBusy(false);
    }
  }

  useEffect(() => {
    if (ws.profiles.length === 0) {
      void api.listProfiles().then((profiles) => ws.setProfiles(profiles)).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!profile && availableProfiles[0]) ws.setSelectedProfile(availableProfiles[0]);
  }, [availableProfiles, profile, ws]);

  useEffect(() => {
    setCopySelectedTables(profileSettings ? copyAvailableTables : table && copyAvailableTables.includes(table) ? expandCopyTableSelection([table], copyAvailableTables, copyDependencies) : []);
  }, [copyAvailableTables, copyDependencies, profile, profileSettings, table]);

  useEffect(() => {
    setDeleteConfirmation("");
  }, [profile, table]);

  useEffect(() => {
    if (copyDestination === profile) setCopyDestination("");
  }, [copyDestination, profile]);

  useEffect(() => {
    let cancelled = false;
    setCopyTargetTables([]);
    if (!copyDestination || copyDestination === NEW_COPY_PROFILE) {
      setCopyTargetLoading(false);
      return;
    }
    setCopyTargetLoading(true);
    void api.getProfileDetails(copyDestination).then((details: any) => {
      if (!cancelled) setCopyTargetTables((details.tables ?? []).map((candidate: any) => String(candidate.name)));
    }).catch((cause: any) => {
      if (!cancelled) setCopyError(translateError(cause));
    }).finally(() => {
      if (!cancelled) setCopyTargetLoading(false);
    });
    return () => { cancelled = true; };
  }, [copyDestination]);

  useEffect(() => {
    if (!isGlobalTable) return;
    if (PROFILE_ONLY_TYPES.includes(newGroupType)) setNewGroupType("");
    else if (!(columnTypeGroups[newType]?.length) && PROFILE_ONLY_TYPES.includes(newType)) setNewType("text");
    else return;
    setNewCurrency("");
  }, [columnTypeGroups, isGlobalTable, newGroupType, newType]);

  useEffect(() => {
    void loadInvoiceCatalogue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, documentFormat]);

  useEffect(() => {
    load();
    api.getTypstStatus().then((status) => {
      setTypstStatus(status);
      if (status.available) setTemplateCompilerVersion((current) => current || status.version.replace(/^typst\s+/i, ""));
    }).catch(() => setTypstStatus(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, table]);

  function stageColumn() {
    if (!canAddColumn) return;
    setOk("");
    const selectedType = newConcreteType.trim().toLowerCase();
    if (!moduleAllowsFieldType(modules.configuration, selectedType)) { setError(tr("modules-type-unavailable")); return; }
    if (!selectedType) {
      setError(tr("schema-err-both-name-type"));
      return;
    }
    const meta = columnTypeMeta[selectedType] ?? {};
    const isProjection = selectedType === "from";
    const compound = !!meta.compound;
    const name = compound ? selectedType : newName.trim();
    if (!hasValidColumnDisplayNameBoundary(name)) {
      setError(tr("msg-the-alias-is-empty-too-long-or-contains-unsupported-cha"));
      return;
    }
    const currency = newCurrency.trim().toUpperCase();
    const fieldType = selectedType === "link" ? (newLinkTarget ? `link(${newLinkTarget})` : "") : isProjection ? "" : selectedType;
    if (selectedType === "link" && !newLinkTarget) {
      setError(tr("msg-a-link-needs-the-name-of-the-table-it-points-at"));
      return;
    }
    if (isProjection && (!availableFromLinks.some((column) => column.name === newFromLink) || !newFromSourceColumns.some((column) => column.name === newFromSource))) {
      setError(tr("builder-from-needs-link-source"));
      return;
    }
    const requiresCurrency = !!(meta.requires_currency || meta.requiresCurrency);
    if (requiresCurrency && currency && (currency.length !== 3 || !/^[A-Z]{3}$/.test(currency))) {
      setError(tr("msg-money-and-accounting-columns-require-a-three-letter-cur"));
      return;
    }
    if (newPerRow?.link && !newPerRow.source) {
      setError(tr("builder-currency-source-required"));
      return;
    }
    if (!requiresCurrency && currency) {
      setError(tr("msg-only-money-and-accounting-columns-take-a-currency"));
      return;
    }
    const allowsQuantityLedger = meta.allows_quantity_ledger ?? meta.allowsQuantityLedger ?? true;
    if (!isProjection && newQuantityLedger && !allowsQuantityLedger) {
      setError(tr("dynamic-value1-columns-cannot-post-to-the-quantity-ledger", { value1: selectedType.toUpperCase() }));
      return;
    }
    if (formPendingColumns.some((c) => c.name === name) || formExistingColumns.some((c) => c.name === name)) {
      setError(tr("dynamic-column-name-already-exists-or-is-already-staged", { name: name }));
      return;
    }
    const added = {
        name,
        field_type: fieldType,
        linked_value: isProjection ? { link_column: newFromLink, source_column: newFromSource } : null,
        indexed: !compound && !newAutomaticallyIndexed && newIndexed,
        quantity_ledger: !isProjection && newQuantityLedger,
        required: !compound && newRequired,
        rounded: !isProjection && requiresCurrency && newRounded,
        currency: isProjection ? "" : currency,
        conversion: selectedType === "money" && newConversion ? { ...newConversion, target_currency: newConversion.target_currency || (modules.configuration?.accounting_currency ?? "") } : null,
        row_currency: requiresCurrency && !isProjection && newPerRow ? rowCurrencyDefinition(newPerRow) : null,
    };
    if (editingPhysicalDefinition) {
      if (!canReplaceDefinition || hasData || busy) return;
      setPhysicalRows((current) => [...current, { kind: "new", key: crypto.randomUUID(), column: added }]);
      setPhysicalDirty(true);
    } else {
      setStaged((prev) => [...prev, added]);
    }
    setNewName("");
    setNewCurrency("");
    setNewPerRow(null); setNewConversion(null);
    setNewIndexed(false);
    setNewQuantityLedger(false);
    setNewRequired(false);
    setNewRounded(false);
    setError("");
    setOk(tr("msg-column-staged"));
  }

  function changeNewGroupType(value: string) {
    setNewGroupType(value);
    setNewCurrency("");
    setNewIndexed(false);
  }

  function changeNewFromLink(value: string) {
    setNewFromLink(value);
    setNewFromSource("");
  }

  function columnTypeLabel(type: string): string {
    if (type === "link") return tr("td-fk-link");
    if (type === "from") return tr("builder-from-type");
    return type;
  }

  function changeNewType(value: string) {
    setNewType(value);
    setNewGroupType("");
    if (value !== "link") setNewLinkTarget("");
    if (value !== "from") {
      setNewFromLink("");
      setNewFromSource("");
    }
    setNewCurrency("");
    setNewIndexed(false);
    setNewQuantityLedger(false);
    setNewRequired(false);
    setNewRounded(false);
  }

  async function changeTab(value: string) {
    if (!profileSettings && value !== "data-entry" && !canManageTables) return;
    if (["data-entry", "modules", "profile", "single-entry"].includes(tab) && !await confirmDiscardUnsavedChanges()) return;
    if (tab === "physical" && value !== tab) {
      if (!await confirmDiscardUnsavedChanges(physicalDirty)) return;
      resetPhysicalDefinition();
      setNewName("");
    }
    setTab(value);
    if (value === "history") loadHistory();
  }

  function moveStagedColumn(index: number, direction: -1 | 1) {
    setStaged((current) => {
      const reordered = [...current];
      const targetIndex = index + direction;
      [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];
      return reordered;
    });
  }

  function removeStagedColumn(index: number) {
    const removed = staged[index];
    if (removed?.name === newFromLink) { setNewFromLink(""); setNewFromSource(""); }
    setStaged((current) => {
      return current.filter((column, columnIndex) => columnIndex !== index && projectionLinkFromColumn(column) !== removed?.name);
    });
  }

  async function applyDefinition(operation: "add" | "remove" | "rename") {
    if (operation === "add" && (modules.loading || modules.error || staged.some((column) => !moduleAllowsFieldType(modules.configuration, String(column.field_type ?? ""))))) {
      setError(modules.error || tr("modules-type-unavailable")); return;
    }
    const rawRemovals = operation === "remove" ? columns.filter((c) => c.selected_for_removal).map((c) => Number(c.column_id)).filter((n) => !isNaN(n)) : [];
    const expanded = rawRemovals.length ? expandedRemovalIds(columns, rawRemovals) : [];
    if (rawRemovals.length && expanded === null) {
      setError(tr("msg-selected-column-for-removal-no-longer-exists-reload-and"));
      return;
    }
    const removals = expanded ?? [];
    const effectiveNewName = newTableName.trim();
    const isRename = operation === "rename" && !!effectiveNewName && effectiveNewName !== table;
    const stagedColumns = operation === "add" ? staged : [];
    if (stagedColumns.length === 0 && removals.length === 0 && !isRename) {
      setError(tr("msg-stage-an-addition-removal-or-table-rename-first"));
      return;
    }
    if (operation === "add" ? !canAddColumns : !canAdjustDefinition) {
      setError(tr("msg-system-tables-cannot-be-modified"));
      return;
    }
    if (hasData && (removals.length > 0 || isRename)) {
      setError(tr("msg-a-table-containing-rows-is-append-only-removals-and-ren"));
      return;
    }
    setBusy(true);
    try {
      const indexes = stagedColumns.filter((c) => c.indexed).map((c) => c.name);
      const addColumns = stagedColumns.map((c) => c.linked_value ? { name: c.name, linked_value: c.linked_value, required: c.required } : { name: c.name, field_type: c.field_type, sourced_value: c.sourced_value ?? undefined, quantity_ledger: c.quantity_ledger, currency: c.currency, row_currency: c.row_currency ?? undefined, conversion: c.conversion ?? undefined, required: c.required, rounding: c.rounded ? 1 : 0 });
      if (removals.length > 0 || isRename) {
        const res: any = await api.putTableDefinition({ profile_name: profile, table_name: table, remove_column_ids: removals, add_columns: addColumns, add_indexes: indexes, generated_aliases: [], expected_row_version: rowVersion, new_table_name: isRename ? effectiveNewName : table });
        if (res.success) {
          if (operation === "add") setStaged([]);
          setOk(res.sql || tr("ui-structural-changes-applied"));
          if (isRename && effectiveNewName) ws.setSelectedTable(effectiveNewName, profile);
          load();
        } else setError(res.sql || (res.message ? translateError(res.message) : tr("ui-the-structural-change-was-refused")));
      } else {
        const res: any = await api.addTableColumns({ profile_name: profile, table_name: table, columns: addColumns, indexes, generated_aliases: [] });
        if (res.success) {
          setStaged([]);
          setOk(res.sql || tr("ui-columns-added"));
          load();
        } else setError((res.message ? translateError(res.message) : "") || res.sql || tr("ui-add-columns-refused"));
      }
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  function resetPhysicalDefinition() {
    setPhysicalRows(physicalOriginal);
    setPhysicalDirty(false);
  }

  function changePhysicalDefinition(rows: PhysicalEntry[]) {
    setPhysicalRows(rows);
    setPhysicalDirty(rows.length !== physicalOriginal.length || rows.some((row, index) => row.key !== physicalOriginal[index]?.key));
  }

  async function savePhysicalDefinition() {
    if (busy || !canManageTables || !canReplaceDefinition || hasData || !physicalDirty) return;
    const additions = physicalRows.filter((row) => row.kind === "new");
    if (additions.length > 0 && (!canAddColumns || modules.loading || modules.error
      || additions.some((row) => !moduleAllowsFieldType(modules.configuration, row.column.linked_value ? "from" : row.column.field_type)))) {
      setError(modules.error || tr("modules-type-unavailable"));
      return;
    }
    setBusy(true);
    setError("");
    setOk("");
    try {
      const response = await api.putTableDefinition({
        profile_name: profile, table_name: table, new_table_name: table,
        expected_row_version: rowVersion, remove_column_ids: [], add_columns: [],
        add_indexes: additions.filter((row) => row.column.indexed).map((row) => row.column.name),
        generated_aliases: [], replacement: physicalReplacement(physicalRows),
      });
      if (!response.success) {
        setError(response.message ? translateError(response.message) : tr("ui-the-structural-change-was-refused"));
        return;
      }
      setPhysicalDirty(false);
      setOk(tr("physical-saved"));
      await load();
    } catch (error) {
      setError(error instanceof Error && error.message === "physical-invalid-identity"
        ? tr("physical-invalid-identity") : translateError(error));
    } finally {
      setBusy(false);
    }
  }

  function moveColumn(id: string, delta: number) {
    setStagedColumnOrder((current) => {
      const idx = current.indexOf(id);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= current.length) return current;
      const ordered = [...current];
      [ordered[idx], ordered[target]] = [ordered[target], ordered[idx]];
      return ordered;
    });
  }

  function resetPresentation() {
    setStagedAliases(Object.fromEntries(columns.map((column) => [column.column_id, column.name])));
    setStagedColumnOrder(columns.map((column) => column.column_id));
    setError("");
  }

  async function savePresentation() {
    if (!canPresentColumns) return;
    if (presentationColumns.length !== columns.length) return;
    const invalidAlias = columns.some((column) => column.renameable && !hasValidColumnDisplayNameBoundary(stagedAliases[column.column_id] ?? column.name));
    if (invalidAlias) {
      setError(tr("msg-the-alias-is-empty-too-long-or-contains-unsupported-cha"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res: any = await api.setColumnPresentation({
        profile_name: profile,
        table_name: table,
        columns: presentationColumns.map((column) => ({
          column_id: Number(column.column_id),
          alias: column.renameable ? stagedAliases[column.column_id] ?? column.name : column.name,
        })),
        expected_row_version: rowVersion,
      });
      if (res.success) {
        setOk(tr("msg-saved"));
        await load();
      } else setError(res.message ? translateError(res.message) : tr("gui-presentation-save-refused"));
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  function toggleRowDisplayColumn(name: string) {
    if (name === "id") {
      setStagedRowDisplayColumns([]);
      return;
    }
    setStagedRowDisplayColumns((current) => current.includes(name)
      ? current.filter((column) => column !== name)
      : [...current, name]);
  }

  async function saveRowDisplayColumns() {
    if (!canSetRowDisplay) return;
    setBusy(true);
    setError("");
    try {
      const res: any = await api.setRowDisplayColumns({
        profile_name: profile,
        table_name: table,
        row_display_columns: stagedRowDisplayColumns,
        expected_row_version: rowVersion,
      });
      if (res.success) {
        const savedColumns: string[] = res.row_display_columns ?? res.rowDisplayColumns ?? stagedRowDisplayColumns;
        setRowDisplayColumns(savedColumns);
        setStagedRowDisplayColumns(savedColumns);
        setRowVersion(res.row_version ?? res.rowVersion ?? rowVersion);
        setColumns((current) => current.map((column) => ({ ...column, row_display: savedColumns.includes(column.name) })));
        setOk(tr("gui-row-display-saved"));
      } else setError(tr("gui-row-display-save-refused"));
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  function toggleTableIndex(name: string) {
    setStagedTableIndexes((current) => current.includes(name)
      ? current.filter((index) => index !== name)
      : [...current, name]);
  }

  async function saveTableIndexes() {
    if (!canSetIndexes) return;
    setBusy(true);
    setError("");
    try {
      const res: any = await api.setTableIndexes({
        profile_name: profile,
        table_name: table,
        indexes: stagedTableIndexes,
        expected_row_version: rowVersion,
      });
      if (res.success) {
        const savedIndexes: string[] = res.indexes ?? stagedTableIndexes;
        setTableIndexes(savedIndexes);
        setStagedTableIndexes(savedIndexes);
        setRowVersion(res.row_version ?? res.rowVersion ?? rowVersion);
        setOk(tr("gui-table-indexes-saved"));
      } else setError(tr("gui-table-indexes-save-refused"));
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveColumnRequired(column: DetailColumn) {
    if (!canRequireColumns) return;
    const required = stagedRequired[column.column_id] ?? column.required;
    if (required === column.required) return;
    setBusy(true);
    setError("");
    try {
      const res: any = await api.setColumnRequired({
        profile_name: profile,
        table_name: table,
        column_id: Number(column.column_id),
        required,
        expected_row_version: rowVersion,
      });
      if (res.success) {
        const savedRequired = !!res.required;
        setColumns((current) => current.map((candidate) => candidate.column_id === column.column_id
          ? { ...candidate, required: savedRequired }
          : candidate));
        setStagedRequired((current) => ({ ...current, [column.column_id]: savedRequired }));
        setRowVersion(res.row_version ?? res.rowVersion ?? rowVersion);
        setOk(tr("gui-column-required-saved", { column: column.name }));
      } else setError(tr("gui-column-required-save-refused"));
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  function optionAliasesChanged(column: DetailColumn) {
    return column.option_value_aliases.some((option) => {
      const draftAlias = stagedOptionAliases[column.column_id]?.[option.value] ?? option.alias;
      return draftAlias.trim() !== option.alias;
    });
  }

  function changeOptionAlias(columnId: string, value: string, alias: string) {
    setStagedOptionAliases((current) => ({
      ...current,
      [columnId]: { ...current[columnId], [value]: alias },
    }));
  }

  function beginColumnDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
    columnId: string,
    updateOrder: (reorder: (current: string[]) => string[]) => void = setStagedColumnOrder,
  ) {
    if (event.button !== 0 || busy) return;
    event.preventDefault();
    columnDragCleanup.current?.();
    const handle = event.currentTarget;
    const row = handle.parentElement!;
    const bounds = row.getBoundingClientRect();
    const preview = row.cloneNode(true) as HTMLElement;
    preview.removeAttribute("data-reorder-column");
    preview.setAttribute("aria-hidden", "true");
    preview.inert = true;
    preview.classList.add("bg-background", "shadow-xl", "ring-2", "ring-primary");
    Object.assign(preview.style, {
      position: "fixed",
      left: "0",
      top: "0",
      margin: "0",
      width: `${bounds.width}px`,
      pointerEvents: "none",
      zIndex: "9999",
      transform: `translate(${bounds.left}px, ${bounds.top}px)`,
    });
    document.body.appendChild(preview);
    handle.setPointerCapture(event.pointerId);
    setDraggedColumn(columnId);
    let target: { id: string; after: boolean } | null = null;
    const move = (pointer: PointerEvent) => {
      if (pointer.pointerId !== event.pointerId) return;
      preview.style.transform = `translate(${pointer.clientX - event.clientX + bounds.left}px, ${pointer.clientY - event.clientY + bounds.top}px)`;
      const hovered = document.elementFromPoint(pointer.clientX, pointer.clientY)?.closest<HTMLElement>("[data-reorder-column]");
      const id = hovered?.dataset.reorderColumn;
      const rect = hovered?.getBoundingClientRect();
      target = id && rect && id !== columnId ? { id, after: pointer.clientY > rect.top + rect.height / 2 } : null;
      setColumnDropTarget(target);
    };
    const cleanup = () => {
      preview.remove();
      if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("blur", cleanup);
      setDraggedColumn(null);
      setColumnDropTarget(null);
      columnDragCleanup.current = null;
    };
    const finish = (pointer: PointerEvent) => {
      if (pointer.pointerId !== event.pointerId) return;
      move(pointer);
      const destination = target;
      if (destination) updateOrder((current) => {
        if (!current.includes(columnId) || !current.includes(destination.id)) return current;
        const ordered = current.filter((id) => id !== columnId);
        ordered.splice(ordered.indexOf(destination.id) + (destination.after ? 1 : 0), 0, columnId);
        return ordered;
      });
      cleanup();
    };
    const cancel = (pointer: PointerEvent) => {
      if (pointer.pointerId === event.pointerId) cleanup();
    };
    const keydown = (key: KeyboardEvent) => {
      if (actionIn(key, "general") === "exit") cleanup();
    };
    columnDragCleanup.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", keydown);
    window.addEventListener("blur", cleanup);
  }

  async function saveOptionAliases(col: DetailColumn) {
    if (!canAliasOptions) return;
    const aliases = col.option_value_aliases.map((option) => ({
      value: option.value,
      alias: (stagedOptionAliases[col.column_id]?.[option.value] ?? option.alias).trim(),
    }));
    if (aliases.some((option) => !option.alias)) {
      setError(tr("option-alias-empty"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res: any = await api.setColumnOptionAliases({
        profile_name: profile,
        table_name: table,
        column_id: Number(col.column_id),
        aliases,
        expected_row_version: rowVersion,
      });
      if (res.success) {
        setOk(tr("option-aliases-saved"));
        await load();
      } else {
        setError(res.message ? translateError(res.message) : tr("option-aliases-refused"));
      }
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  async function setColumnFormVisibility(col: DetailColumn) {
    if (!canSetFormVisibility) return;
    const hiddenFromForms = !col.hidden_from_forms;
    if (hiddenFromForms && (col.required || col.row_display)) {
      setError(col.required
        ? tr("msg-required-columns-cannot-be-hidden-from-forms")
        : tr("msg-row-display-columns-cannot-be-hidden-from-forms"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res: any = await api.setColumnFormVisibility({
        profile_name: profile,
        table_name: table,
        column_id: Number(col.column_id),
        hidden_from_forms: hiddenFromForms,
        expected_row_version: rowVersion,
      });
      if (res.success) {
        setOk(tr("msg-saved"));
        await load();
      } else {
        setError(res.message ? translateError(res.message) : tr("ui-the-visibility-change-was-refused"));
      }
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  async function doDelete() {
    if (!normalizedDeleteTarget || normalizedDeleteConfirmation !== normalizedDeleteTarget) {
      setError(tr("dynamic-type-table-to-confirm-deletion", { table: normalizedDeleteTarget }));
      return;
    }
    if (!canDeleteTable) {
      setError(tr("msg-system-tables-cannot-be-deleted"));
      return;
    }
    setBusy(true);
    try {
      const res: any = await api.deleteTable(profile, table);
      if (res.success) {
        setOk(tr("dynamic-table-table-deleted", { table: table }));
        ws.setSelectedTable("", "");
      } else setError(res.message ? translateError(res.message) : tr("ui-the-delete-was-refused"));
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  async function doDeleteProfile() {
    if (profile === "global") return;
    if (!normalizedDeleteProfileTarget || normalizedDeleteProfileConfirmation !== normalizedDeleteProfileTarget) {
      setError(tr("dynamic-type-profile-to-confirm-deletion", { profile: normalizedDeleteProfileTarget }));
      return;
    }
    setBusy(true);
    setError("");
    setOk("");
    try {
      const res: any = await api.deleteProfile(profile);
      if (res.success) {
        const deletedProfile = profile;
        loadRequest.current += 1;
        const remainingProfiles = ws.profiles.filter((candidate) => candidate !== deletedProfile);
        const nextProfile = remainingProfiles[0] ?? "";
        ws.setSelectedProfile(nextProfile);
        ws.setSelectedTable("", "");
        ws.setProfiles(remainingProfiles);
        setDeleteProfileConfirmation("");
        setError("");
        setOk("");
        setDeletedProfileSuccess(deletedProfile);
        void api.listProfiles().then((profiles) => {
          ws.setProfiles(profiles);
          const selectedProfile = useWorkspace.getState().selectedProfile;
          if (!selectedProfile || !profiles.includes(selectedProfile)) {
            ws.setSelectedProfile(profiles[0] ?? "");
            ws.setSelectedTable("", "");
          }
        }).catch(() => undefined);
      } else {
        setError(res.message ? translateError(res.message) : tr("ui-the-profile-delete-was-refused"));
      }
    } catch (e: any) {
      setError(translateError(e) || tr("ui-the-profile-delete-was-refused"));
    } finally {
      setBusy(false);
    }
  }

  async function doCopyTables() {
    if (!copyDestination) {
      setCopyError(tr("copy-select-destination-error"));
      return;
    }
    if (!copyTarget || copyTarget === "global" || !/^[a-z][a-z0-9_]*$/.test(copyTarget)) {
      setCopyError(tr("msg-profile-names-follow-the-same-lowercase-rules"));
      return;
    }
    if (copyTarget === profile) {
      setCopyError(tr("copy-same-profile-error"));
      return;
    }
    if (copySelectedTables.length === 0) {
      setCopyError(tr("copy-select-table-error"));
      return;
    }
    if (copyConflicts.length > 0) {
      return;
    }
    if (copyMissingDependencies.length > 0) {
      return;
    }
    setBusy(true);
    setError("");
    setOk("");
    setCopyError("");
    try {
      const res: any = await api.copyProfile({ source_profile_name: profile, target_profile_name: copyTarget, table_names: copySelectedTables });
      if (res.success) {
        const copiedCount = Number(res.tables_copied ?? res.tablesCopied ?? copySelectedTables.length);
        const copiedScripts = Number(res.scripts_copied ?? res.scriptsCopied ?? 0);
        const responseMessage = String(res.message ?? "");
        const warnings = responseMessage.match(/\. Warnings:\s*(.+)$/s)?.[1]?.trim() ?? "";
        const success = { source: profile, target: copyTarget, count: copiedCount, scripts: copiedScripts, warnings };
        setCopySuccess(success);
        setCopyDestination("");
        setCopyNewTarget("");
        setCopySelectedTables([]);
        setCopyTargetTables([]);
        setCopyTargetLoading(false);
        setCopyError("");
        void api.listProfiles().then((profiles) => ws.setProfiles(profiles)).catch(() => undefined);
      } else {
        setCopyError(res.message ? translateError(res.message) : tr("ui-the-copy-was-refused"));
      }
    } catch (e: any) {
      setCopyError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  async function exportBlueprint(tableNames: string[]) {
    setBusy(true);
    setBlueprintExportError("");
    setBlueprintExportSuccess("");
    try {
      const response: any = await api.exportProfileBlueprint({ profile_name: profile, table_names: tableNames });
      const json = String(response.blueprint_json ?? response.blueprintJson ?? "");
      if (!json) throw new Error(tr("blueprint-empty-response"));
      const path = await save({
        defaultPath: `${profile}${tableNames.length > 0 ? `-${tableNames[0]}` : ""}.komp-ac-profile.json`,
        filters: [{ name: tr("blueprint-file-filter"), extensions: ["json"] }],
      });
      if (!path) return;
      await writeTextFile(path, json);
      setBlueprintExportSuccess(tr("blueprint-export-success", {
        tables: Number(response.tables ?? 0),
        globals: Number(response.required_global_tables ?? response.requiredGlobalTables ?? 0),
        templates: Number(response.templates ?? 0),
      }));
    } catch (error: any) {
      setBlueprintExportError(blueprintErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function importAllBlueprint() {
    if (!blueprintSource || busy || blueprintImportSuccess) return;
    const target = blueprintTarget.trim();
    if (!/^[a-z][a-z0-9_]*$/.test(target)) {
      setBlueprintImportError(tr("blueprint-target-error"));
      return;
    }
    setBusy(true);
    setBlueprintImporting(true);
    setBlueprintImportError("");
    try {
      const renamed = Object.entries(blueprintSource.created ?? {}).find(([index, table]) =>
        (table.global || table.profile === target)
        && (table.name !== blueprintSource.blueprint.tables[Number(index)]?.name
          || table.global !== blueprintSource.blueprint.tables[Number(index)]?.global));
      if (renamed) throw new Error(tr("blueprint-import-renamed", { table: renamed[1].name }));
      const payload = { target_profile_name: target, blueprint_json: JSON.stringify(blueprintSource.blueprint) };
      const reviewed = blueprintPlan?.canImport && blueprintPlan.target === target && blueprintPlan.json === payload.blueprint_json;
      if (!blueprintPlan || !reviewed) {
        setBlueprintPlan(null);
        const plan = await api.planProfileBlueprintImport(payload);
        const actions = plan.actions ?? [];
        setBlueprintPlan({ target, json: payload.blueprint_json, hash: plan.plan_sha256,
          canImport: !!plan.can_import && !actions.some((item: any) => item.action === "conflict"), actions });
        return;
      }
      const response = await api.importProfileBlueprint({ ...payload, expected_plan_sha256: blueprintPlan.hash });
      if (!response.success) throw new Error(response.message || tr("blueprint-conflicts"));
      invalidateModuleConfiguration();
      setBlueprintImportSuccess(true);
      setBlueprintImportSuccessOpen(true);
      setBlueprintSource({ ...blueprintSource, target });
      void api.listProfiles().then((profiles) => ws.setProfiles(profiles)).catch(() => undefined);
    } catch (error: any) {
      setBlueprintPlan(null);
      setBlueprintImportError(blueprintErrorMessage(error));
    } finally {
      setBlueprintImporting(false);
      setBusy(false);
    }
  }

  async function chooseBlueprint() {
    if (busy) return;
    setBusy(true);
    try {
      await api.logBlueprintImportStage("opening-picker");
      const selected = await open({ multiple: false, filters: [{ name: tr("blueprint-file-filter"), extensions: ["json"] }] });
      if (!selected || Array.isArray(selected)) {
        await api.logBlueprintImportStage("cancelled");
        return;
      }
      await api.logBlueprintImportStage("reading-file");
      const json = await readTextFile(selected);
      await api.logBlueprintImportStage("parsing-json");
      const draft = parseBlueprintDraft(json);
      await api.logBlueprintImportStage("rendering-preview");
      setBlueprintSource({ blueprint: draft, filePath: selected, target: blueprintTarget, returnTo: location.pathname + location.search });
      setBlueprintImportError("");
      setBlueprintImportSuccess(false);
    } catch (error: any) {
      await api.logBlueprintImportStage("failed");
      setBlueprintImportError(error instanceof Error && error.message === "blueprint-unsupported-version"
        ? tr("blueprint-unsupported-version", { version: String((error.cause as { version: unknown }).version ?? "?"), supported: 4 })
        : error instanceof Error && error.message === "blueprint-obsolete-field" ? tr("blueprint-obsolete-field", { field: String(error.cause) })
        : error instanceof Error && error.message === "blueprint-invalid-draft" ? tr("blueprint-invalid-draft") : blueprintErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const addColumnEditor = (
              <Card hidden={!canAddColumns}>
                <CardHeader>
                  <CardTitle>{tr("builder-add-column-heading")}</CardTitle>
                  <CardDescription>{tr("design-add-column-description", { table })}</CardDescription>
                </CardHeader>
                <CardContent>
                  <form className="space-y-4" onSubmit={(event) => {
                    event.preventDefault();
                    stageColumn();
                  }}>
                    <div className="layout-cards grid gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="new-column-name">{tr("td-column-name")}</Label>
                        <Input
                          id="new-column-name"
                          value={newName}
                          onChange={(event) => setNewName(event.target.value)}
                          placeholder={tr("gui-column-name")}
                          disabled={!!newTypeMeta.compound}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>{tr("td-column-type")}</Label>
                        <Select value={newType} onValueChange={changeNewType}>
                          <SelectTrigger className="h-10 w-full">
                            <SelectValue placeholder={tr("td-choose-type")} />
                          </SelectTrigger>
                          <SelectContent>
                            {visibleColumnTypes.map((type) => (
                              <SelectItem key={type} value={type}>{columnTypeLabel(type)}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {newGroupMembers.length > 0 && (
                        <div className="space-y-1.5">
                          <Label>{newGroupLabel}</Label>
                          <Select value={newGroupType} onValueChange={changeNewGroupType}>
                            <SelectTrigger className="h-10 w-full">
                              <SelectValue placeholder={newGroupPlaceholder} />
                            </SelectTrigger>
                            <SelectContent>
                              {newGroupMembers.map((member) => (
                                <SelectItem key={member} value={member}>
                                  {newType === "gtin" ? `GTIN-${member.replace(/^gtin_/, "")}` : member === "accounting_payment_method" ? tr("cash-rounding-payment-method-type") : member}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      {newType === "link" && (
                        <div className="space-y-1.5">
                          <Label>{tr("td-referenced-table")}</Label>
                          <Select value={newLinkTarget} onValueChange={setNewLinkTarget}>
                            <SelectTrigger>
                              <SelectValue placeholder={tr("td-choose-table")} />
                            </SelectTrigger>
                            <SelectContent>
                              {linkTargets.map((target) => (
                                <SelectItem key={target} value={target}>{target}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      {newType === "from" && (
                        <div className="space-y-1.5">
                          <Label>{tr("builder-from-link-column")}</Label>
                          <Select
                            value={newFromLink}
                            onValueChange={changeNewFromLink}
                            disabled={availableFromLinks.length === 0}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder={tr("builder-from-choose-link")} />
                            </SelectTrigger>
                            <SelectContent>
                              {availableFromLinks.map((column) => (
                                <SelectItem key={column.name} value={column.name}>
                                  {column.name}
                                  {" → "}
                                  {column.target}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      {newType === "from" && (
                        <div className="space-y-1.5">
                          <Label>{tr("builder-from-source-column")}</Label>
                          <Select
                            value={newFromSource}
                            onValueChange={setNewFromSource}
                            disabled={!newFromLink || newFromSourceColumns.length === 0}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder={tr("builder-from-choose-source")} />
                            </SelectTrigger>
                            <SelectContent>
                              {newFromSourceColumns.map((column) => (
                                <SelectItem key={column.name} value={column.name}>
                                  {column.name}
                                  {" · "}
                                  {column.fieldType}
                                  {column.currency ? ` · ${column.currency}` : ""}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      {newTypeRequiresCurrency && (
                        <div className="space-y-1.5">
                          <Label>{tr("td-currency")}</Label>
                          {currencyCodes.length > 0 ? (
                            <Select value={newPerRow ? PER_ROW_CURRENCY : newCurrency || "inherit"} onValueChange={(value) => { setNewPerRow(value === PER_ROW_CURRENCY ? emptyPerRowCurrency : null); setNewCurrency(value === "inherit" || value === PER_ROW_CURRENCY ? "" : value); }}>
                              <SelectTrigger className="h-10 w-full">
                                <SelectValue placeholder={tr("td-currency")} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="inherit">{tr("builder-inherit-table-currency")}</SelectItem>
                                <SelectItem value={PER_ROW_CURRENCY}>{tr("builder-currency-per-row")}</SelectItem>
                                {currencyCodes.map((currency) => (
                                  <SelectItem key={currency} value={currency}>{currency}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input
                              value={newCurrency}
                              onChange={(event) => setNewCurrency(event.target.value.toUpperCase())}
                              placeholder="EUR"
                              maxLength={3}
                            />
                          )}
                        </div>
                      )}
                    </div>
                    {newType === "from" && (
                      <div className="rounded-lg border border-primary/30 bg-primary-surface text-primary-surface-foreground px-4 py-3">
                        <p className="text-sm font-medium">{tr("builder-from-summary")}</p>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {newProjectionSummary}
                        </p>
                      </div>
                    )}
                    {newType === "money" && <MoneyConversionFields value={newConversion} onChange={setNewConversion}
                      currency={modules.configuration?.accounting_currency ?? ""} dates={[...formExistingColumns, ...formPendingColumns].filter((column) => column.field_type === "date" && column.required).map((column) => column.name)} enabled={!!modules.configuration?.effective_modules.includes(EXCHANGE_RATES_MODULE) && !isGlobalTable} />}
                    {newPerRow && newTypeRequiresCurrency && (
                      <PerRowCurrencyFields value={newPerRow} onChange={setNewPerRow} links={availableFromLinks}
                        sourceColumnsOf={(target) => currencySourceTables.find((sourceTable) => sourceTable.name === target)?.columns ?? []} />
                    )}
                    <Label className="flex items-start gap-2 text-sm">
                      <Checkbox
                        checked={newRequired}
                        disabled={!!newTypeMeta.compound}
                        onCheckedChange={(checked) => setNewRequired(!!checked)}
                      />
                      <span>
                        <span className="block font-medium">{tr("td-required")}</span>
                        <span className="text-xs font-normal text-muted-foreground">
                          {tr("td-required-hint")}
                        </span>
                      </span>
                    </Label>
                    <Disclosure className="rounded-md border px-3 py-2">
                      <DisclosureTrigger className="cursor-pointer text-sm font-medium">
                        {tr("design-advanced-column-options")}
                      </DisclosureTrigger><DisclosureContent>
                      <div className="mt-3 flex flex-wrap gap-4 border-t pt-3">
                        {newAutomaticallyIndexed ? (
                          <Badge variant="secondary" className="font-normal text-muted-foreground">
                            {tr("td-indexed-automatically-tag")}
                          </Badge>
                        ) : (
                          <Label className="flex items-center gap-2 text-sm">
                            <Checkbox
                              checked={newIndexed}
                              disabled={!!newTypeMeta.compound}
                              onCheckedChange={(checked) => setNewIndexed(!!checked)}
                            />
                            {tr("td-col-indexed")}
                          </Label>
                        )}
                        {newType === "from" ? (
                          <Badge variant="secondary" className="font-normal">
                            {tr("column-flag-read-only")}
                          </Badge>
                        ) : (
                          <Label className="flex items-center gap-2 text-sm">
                            <Checkbox
                              checked={newQuantityLedger}
                              disabled={(newTypeMeta.allows_quantity_ledger ?? newTypeMeta.allowsQuantityLedger) === false}
                              onCheckedChange={(checked) => setNewQuantityLedger(!!checked)}
                            />
                            {tr("td-quantity-ledger")}
                          </Label>
                        )}
                        {newTypeRequiresCurrency && (
                          <Label className="flex items-center gap-2 text-sm">
                            <Checkbox
                              checked={newRounded}
                              onCheckedChange={(checked) => setNewRounded(!!checked)}
                            />
                            {tr("gui-half-up-rounding")}
                          </Label>
                        )}
                      </div>
                    </DisclosureContent></Disclosure>
                    <Button type="submit" disabled={!canAddColumn}>
                      <Plus />
                      {tr("design-add-column-to-list")}
                    </Button>
                  </form>
                </CardContent>
              </Card>
  );

  return (
    <PageLayout data-dirty={designSelectionDirty ? "true" : undefined}>
      <PageHeader
        title={tr(profileSettings ? "nav-profile-settings" : "nav-design")}
        descriptionClassName={profileSettings || !table ? uiText.help : "flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm text-muted-foreground"}
        description={
          profileSettings ? (
            tr("profile-settings-description")
          ) : table ? (
            <>
              <span>{tr("msg-designing")}</span>
              <span className="break-all font-medium text-foreground">{table}</span>
              <span>{tr("gui-in")}</span>
              <span className="break-all font-medium text-foreground">{profile}</span>
              <span aria-hidden="true">·</span>
              <span>{columnCountsLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{hasData ? tr("msg-contains-rows-append-only") : tr("msg-empty-table")}</span>
              {isSystemTable && (
                <span>{tr("design-system-structure")}</span>
              )}
            </>
          ) : (
            tr("design-documents-without-table")
          )
        }
      />
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}
      {ok && (
        <FeedbackAlert tone="success" descriptionClassName="whitespace-pre-wrap">{ok}</FeedbackAlert>
      )}
      {!profileSettings && table && featuresLoaded && !hasSettings && (<FeedbackAlert tone="info">{tr("design-no-catalog-settings")}</FeedbackAlert>
      )}
      {table && isSystemTable && (
        <FeedbackAlert tone="info" icon={false} descriptionClassName="flex gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            {tr("gui-system-table-structural-writes-are-refused-by-the-serve")}
          </FeedbackAlert>
      )}

      <SectionSwitcher
        value={visibleTab}
        onSwitch={changeTab}
        label={profileSettings ? tr("nav-profile-settings") : tr("nav-design")}
        sections={[
          {
            value: "general",
            label: tr("settings-general"),
            disabled: !profileSettings && !canManageTables,
          },
          {
            value: "columns",
            label: tr("admin-columns"),
            icon: <Columns3 />,
            hidden: profileSettings || !hasColumnSettings,
            disabled: !canManageTables,
          },
          {
            value: "physical",
            label: tr("physical-title"),
            icon: <Columns3 />,
            hidden: profileSettings || !(canReplaceDefinition || canAddColumns),
            disabled: !canManageTables,
          },
          {
            value: "presentation",
            label: tr("td-tab-presentation"),
            icon: <Wrench />,
            hidden: profileSettings || !hasPresentationSettings,
            disabled: !canManageTables,
          },
          {
            value: "data-entry",
            label: tr("settings-data-entry"),
            hidden: profileSettings || !canSetDataEntry,
          },
          {
            value: "single-entry",
            label: tr("single-entry-workflow-title"),
            hidden: profileSettings || !canConfigureSingleEntry,
            disabled: !canManageTables,
          },
          {
            value: "indexes",
            label: tr("settings-indexes"),
            hidden: profileSettings || !canSetIndexes,
            disabled: !canManageTables,
          },
          {
            value: "history",
            label: tr("nav-history"),
            icon: <History />,
            hidden: profileSettings,
            disabled: !profileSettings && !canManageTables,
          },
          {
            value: "modules",
            label: tr("modules-title"),
            hidden: !profileSettings,
          },
          {
            value: "profile",
            label: tr("settings-blueprints"),
            hidden: !profileSettings,
          },
          {
            value: "documents",
            label: tr("nav-documents"),
            icon: <FileText />,
            hidden: !profileSettings,
          },
          {
            value: "danger",
            label: tr("gui-danger-zone"),
            icon: <Trash2 />,
            hidden: !profileSettings && !canDeleteTable,
            disabled: !profileSettings && !canManageTables,
            className: "px-2.5 text-destructive data-[state=active]:text-primary-foreground",
          },
        ]}
      >

        {!profileSettings && canConfigureSingleEntry && <TabsContent value="single-entry">
          {!busy && singleEntryTable && <SingleEntryWorkflowEditor key={`${profile}/${table}/${singleEntryTable.id}`} profile={profile} tableId={singleEntryTable.id} columns={columns} />}
        </TabsContent>}

        {profileSettings && <TabsContent value="modules">
          <ModuleSettings scope={moduleScope(profile)} onSaved={() => void load()} />
        </TabsContent>}

        {!profileSettings && (
        <TabsContent value="data-entry" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {tr("settings-carry-rules")}
                <Badge variant="secondary">{tr("settings-on-this-device")}</Badge>
              </CardTitle>
              <CardDescription>{tr("settings-data-entry-description")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {profile && table ? (
                <CarryEditor
                  key={`${profile}/${table}`}
                  profile={profile}
                  table={table}
                  onSaved={() => setOk(tr("msg-saved"))}
                  onCancel={() => setOk("")}
                />
              ) : <p className={uiText.help}>{tr("design-select-table-for-section")}</p>}
            </CardContent>
          </Card>
        </TabsContent>
        )}

        {!profileSettings && (
        <TabsContent value="general" className="space-y-4">
          {table ? (
              <Card hidden={!canReplaceDefinition}>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Wrench className="h-4 w-4 text-primary-text" />
                    {tr("design-rename-table-title")}
                  </CardTitle>
                  <CardDescription>
                    {hasData ? tr("design-rename-table-populated-hint") : tr("design-rename-table-description")}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="new-table-name">{tr("design-new-table-name")}</Label>
                    <Input
                      id="new-table-name"
                      value={newTableName}
                      onChange={(e) => setNewTableName(e.target.value)}
                      disabled={busy || !canAdjustDefinition}
                    />
                  </div>
                  <div className="flex justify-end border-t pt-3">
                    <Button
                      variant="outline"
                      disabled={busy || !canAdjustDefinition || !newTableName.trim() || newTableName.trim() === table}
                      onClick={() => applyDefinition("rename")}
                    >
                      <Save />
                      {busy ? tr("msg-applying") : tr("design-rename-table-button")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
          ) : (
            <Card className="border-dashed">
              <Placeholder className="px-6">
                {tr("design-select-table-for-section")}
              </Placeholder>
            </Card>
          )}
          {table && (
            <Card>
              <CardHeader>
                <CardTitle>{tr("blueprint-export-table", { table })}</CardTitle>
                <CardDescription>{tr("blueprint-no-data-hint")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Button
                  variant="outline"
                  disabled={busy || !table}
                  onClick={() => void exportBlueprint([table])}
                >
                  <Download />
                  {tr("blueprint-export-table", { table: table || tr("design-table-placeholder") })}
                </Button>
                {blueprintExportError && <ErrorAlert>{blueprintExportError}</ErrorAlert>}
              </CardContent>
            </Card>
          )}
        </TabsContent>
        )}
        <TabsContent value="indexes" className="space-y-4">
          {table ? (
              <Card>
                <CardHeader className="pb-5">
                  <CardTitle>{tr("gui-table-indexes-title")}</CardTitle>
                  <CardDescription>{tr("gui-table-indexes-hint")}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="layout-cards grid gap-3">
                    {columns.filter((column) => !column.system).map((column) => {
                      const automatic = isAutomaticallyIndexedColumn(column);
                      return (
                        <Label
                          key={column.column_id}
                          className="flex min-h-12 items-center gap-3 rounded-lg border bg-muted px-4 py-3 text-sm"
                        >
                          <Checkbox
                            checked={automatic || stagedTableIndexes.includes(column.name)}
                            disabled={busy || !canSetIndexes || automatic}
                            onCheckedChange={() => toggleTableIndex(column.name)}
                          />
                          <code
                            className="min-w-0 flex-1 truncate font-mono font-semibold"
                            title={column.name}
                          >
                            {column.name}
                          </code>
                          {automatic && (
                            <Badge variant="secondary" className="font-normal text-muted-foreground">
                              {tr("td-indexed-automatically-tag")}
                            </Badge>
                          )}
                        </Label>
                      );
                    })}
                  </div>
                  {canSetIndexes && (
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                      {indexesDirty && (
                        <span className="mr-auto text-xs text-muted-foreground">
                          {tr("gui-table-indexes-unsaved")}
                        </span>
                      )}
                      <Button
                        variant="outline"
                        disabled={busy || !indexesDirty}
                        onClick={() => setStagedTableIndexes(tableIndexes)}
                      >
                        {tr("td-order-reset")}
                      </Button>
                      <Button disabled={busy || !indexesDirty} onClick={saveTableIndexes}>
                        {tr("common-save")}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
          ) : (
            <Card className="border-dashed">
              <Placeholder className="px-6">
                {tr("design-select-table-for-section")}
              </Placeholder>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="columns" className="space-y-4">
          {!table ? (
            <Card className="border-dashed">
              <Placeholder className="px-6">
                {tr("design-select-table-for-section")}
              </Placeholder>
            </Card>
          ) : (
            <>
              <Card hidden={!canReplaceDefinition}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{tr("gui-existing-columns")}</CardTitle>
                  <CardDescription>{columnCountsLabel}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {columns.map((col) => {
                    const flags = flagsFor(col);
                    return (
                      <div
                        key={col.column_id}
                        className="flex flex-wrap items-start gap-3 rounded-lg border p-2 md:items-center"
                      >
                        <span className="min-w-0 w-full break-words font-semibold text-sm md:w-[200px]">
                          {col.name}
                        </span>
                        <span className="min-w-0 w-full break-words text-xs text-muted-foreground md:flex-1">
                          {col.field_type}
                          {col.sql_type ? tr("dynamic-sql-type", { sql_type: col.sql_type }) : ""}
                        </span>
                        <span className="flex max-w-full flex-wrap gap-1 md:max-w-[260px]">
                          {flags.map((f) => (
                            <Badge key={f} variant="secondary" className="text-xs">{f}</Badge>
                          ))}
                          {col.required && (
                            <Badge variant="secondary">{tr("column-flag-required")}</Badge>
                          )}
                        </span>
                        <Label className="flex items-center gap-2 text-xs shrink-0">
                          <Checkbox
                            checked={col.selected_for_removal}
                            disabled={!col.removable || hasData || !canAdjustDefinition}
                            onCheckedChange={() => {
                              setColumns((prev) => prev.map((c) => c.column_id === col.column_id
                                ? { ...c, selected_for_removal: !c.selected_for_removal }
                                : c));
                            }}
                          />
                          {" "}
                          {tr("common-remove")}
                        </Label>
                      </div>
                    );
                  })}
                  {columns.length === 0 && (
                    <p className={uiText.help}>{tr("gui-no-columns")}</p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                    <span className={uiText.help}>
                      {tr("design-removal-selection", { count: columns.filter((column) => column.selected_for_removal).length })}
                    </span>
                    <Button
                      variant="destructive"
                      disabled={busy || hasData || !canAdjustDefinition || !columns.some((column) => column.selected_for_removal)}
                      onClick={() => {
                        const removals = columns.filter((column) => column.selected_for_removal);
                        void (async () => {
                          const confirmed = await confirm({
                            title: tr("design-remove-columns-button"),
                            description: tr("td-remove-column-confirm", { column: removals.map((column) => column.name).join(", ") }),
                            destructive: true,
                          });
                          if (!confirmed) return;
                          await applyDefinition("remove");
                        })();
                      }}
                    >
                      <Trash2 />
                      {busy ? tr("msg-applying") : tr("design-remove-columns-button")}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {featuresLoaded && !isSystemTable && !isGlobalTable && auth.role === "superadmin"
                && modules.configuration?.effective_modules.includes("accounting") && (
                <CashRoundingSettings key={JSON.stringify([profile, table, auth.serverId, auth.userId, endpoint])}
                  profile={profile} table={table} revision={rowVersion} disabled={busy} />
              )}

              <Card hidden={!canRequireColumns}>
                <CardHeader className="pb-5">
                  <CardTitle>{tr("gui-required-columns-title")}</CardTitle>
                  <CardDescription>{tr("gui-required-columns-hint")}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {columns.filter((column) => !column.system).map((column) => {
                    const locked = !column.linked_value && (column.generated || !!column.generated_from);
                    const required = stagedRequired[column.column_id] ?? column.required;
                    const changed = required !== column.required;
                    const cannotEnableWhileHidden = !column.required && column.hidden_from_forms;
                    return (
                      <div
                        key={column.column_id}
                        className="flex flex-wrap items-start gap-3 rounded-lg border p-3 sm:items-center"
                      >
                        <Label className="flex min-w-0 flex-1 items-center gap-3 text-sm">
                          <Checkbox
                            checked={required}
                            disabled={busy || !canRequireColumns || locked || cannotEnableWhileHidden}
                            onCheckedChange={(value) => setStagedRequired((current) => ({ ...current, [column.column_id]: !!value }))}
                          />
                          <code className="min-w-0 truncate font-mono font-semibold" title={column.name}>
                            {column.name}
                          </code>
                        </Label>
                        <span className="flex flex-wrap gap-1">
                          {locked && (
                            <Badge variant="secondary">{tr("column-flag-generated")}</Badge>
                          )}
                          {cannotEnableWhileHidden && (
                            <Badge variant="secondary">{tr("column-flag-hidden-from-forms")}</Badge>
                          )}
                        </span>
                        <Button
                          size="sm"
                          disabled={busy || !canRequireColumns || locked || !changed}
                          onClick={() => saveColumnRequired(column)}
                        >
                          {tr("common-save")}
                        </Button>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        <TabsContent value="physical" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{tr("physical-title")}</CardTitle>
              <CardDescription>{tr("physical-description")}</CardDescription>
            </CardHeader>
            {hasData && <CardContent><FeedbackAlert tone="info">{tr("physical-has-data")}</FeedbackAlert></CardContent>}
          </Card>
          {table && (canReplaceDefinition || canAddColumns) && <fieldset disabled={busy || !canManageTables} className="min-w-0 space-y-4">
            {addColumnEditor}
            {editingPhysicalDefinition ? (
              <PhysicalDefinitionEditor sourceTables={sourcedSourceTables} rows={physicalRows} original={physicalOriginal}
                disabled={busy || !canManageTables} dirty={physicalDirty}
                draggedKey={draggedColumn} dropTarget={columnDropTarget}
                onDrag={(event, key) => beginColumnDrag(event, key, (reorder) => {
                  const byKey = new Map(physicalRows.map((row) => [row.key, row]));
                  changePhysicalDefinition(reorder(physicalRows.map((row) => row.key)).map((id) => byKey.get(id)!));
                })}
                onChange={changePhysicalDefinition} onReset={resetPhysicalDefinition}
                onSave={() => void savePhysicalDefinition()} />
            ) : (
              <Card hidden={!canAddColumns}>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">
                    {tr("design-pending-structural-changes", { count: staged.length })}
                  </CardTitle>
                  <CardDescription>{tr("design-pending-structural-description")}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {staged.map((column, index) => (
                    <div key={index} data-reorder-column={String(index)}
                      className={`relative flex items-center gap-2 rounded-md border px-3 py-2 ${draggedColumn === String(index) ? "opacity-50" : ""}`}>
                      {columnDropTarget?.id === String(index) && draggedColumn !== String(index) && (
                        <div className={`pointer-events-none absolute inset-x-0 h-0.5 bg-primary ${columnDropTarget.after ? "-bottom-1.5" : "-top-1.5"}`} />
                      )}
                      <Button type="button" size="icon" variant="ghost" disabled={busy || !canManageTables}
                        className="touch-none cursor-grab active:cursor-grabbing"
                        title={tr("gui-presentation-drag-column")} aria-label={tr("gui-presentation-drag-column")}
                        onPointerDown={(event) => beginColumnDrag(event, String(index), (reorder) => {
                          setStaged((current) => reorder(current.map((_, position) => String(position))).map((id) => current[Number(id)]));
                        })}>
                        <GripVertical />
                      </Button>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{column.name}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {column.linked_value
                      ? `${column.linked_value.link_column} → ${column.linked_value.source_column}`
                      : column.field_type}
                      </span>
                      {canSourceColumn(column) && <SourcedDefinitionEditor
                        value={column.sourced_value} fieldType={column.field_type} currency={column.currency} tables={sourcedSourceTables} disabled={busy}
                        onChange={(value) => setStaged((current) => current.map((entry, position) => position === index ? { ...entry, sourced_value: value } : entry))} />}
                      {column.conversion && <Badge variant="outline">{tr("builder-conversion-generated", { name: column.conversion.column || `${column.name} in ${column.conversion.target_currency}` })}</Badge>}
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={index === 0}
                        onClick={() => moveStagedColumn(index, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={index === staged.length - 1}
                        onClick={() => moveStagedColumn(index, 1)}
                      >
                        <ArrowDown />
                      </Button>
                      {projectionLinkFromColumn(column) && (
                        <Badge variant="secondary">{tr("column-flag-read-only")}</Badge>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => removeStagedColumn(index)}>
                        {tr("common-remove")}
                      </Button>
                    </div>
                  ))}
                  {staged.length === 0 && (
                    <p className={uiText.help}>{tr("design-no-pending-columns")}</p>
                  )}
                  {hasData && (
                    <p className="text-xs text-warning-text">
                      {tr("gui-this-table-contains-rows-additions-are-append-only")}
                    </p>
                  )}
                  <div className="flex justify-end border-t pt-3">
                    <Button
                      disabled={busy || !canAddColumns || staged.length === 0}
                      onClick={() => applyDefinition("add")}
                    >
                      <Save />
                      {busy ? tr("msg-applying") : tr("design-save-pending-changes")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}
          </fieldset>}
        </TabsContent>

        <TabsContent value="presentation" className="space-y-3">
          {!table ? (
            <Card className="border-dashed">
              <Placeholder className="px-6">
                {tr("design-select-table-for-section")}
              </Placeholder>
            </Card>
          ) : (
            <>
              {canPresentColumns && <p className={uiText.hint}>{tr("gui-presentation-draft-hint")}</p>}
              {(canPresentColumns || canSetFormVisibility || canAliasOptions) && presentationColumns.map((col, idx) => (
                <div
                  key={col.column_id}
                  className={`relative flex flex-wrap items-start gap-2 rounded-lg border p-2 md:items-center ${draggedColumn === col.column_id ? "opacity-50" : ""}`}
                  data-reorder-column={col.column_id}
                >
                  {columnDropTarget?.id === col.column_id && draggedColumn !== col.column_id && (
                    <div className={`pointer-events-none absolute inset-x-0 h-0.5 bg-primary ${columnDropTarget.after ? "-bottom-1.5" : "-top-1.5"}`} />
                  )}
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="touch-none cursor-grab active:cursor-grabbing"
                    hidden={!canPresentColumns}
                    disabled={busy || !canPresentColumns}
                    title={tr("gui-presentation-drag-column")}
                    aria-label={tr("gui-presentation-drag-column")}
                    onPointerDown={(event) => beginColumnDrag(event, col.column_id)}
                  >
                    <GripVertical />
                  </Button>
                  <span className="min-w-0 w-full break-words font-semibold text-sm md:w-[160px]">
                    {col.name}
                  </span>
                  <div className="min-w-0 w-full break-words text-xs text-muted-foreground md:w-[130px]">
                    {col.linked_value ? tr("builder-from-type") : col.field_type}
                    {col.sourced_value && <SourcedDefinitionEditor value={col.sourced_value} fieldType={col.field_type} currency={col.currency}
                      tables={sourcedSourceTables} readOnly onChange={() => {}} />}
                  </div>
                  <Input
                    value={stagedAliases[col.column_id] ?? col.name}
                    onChange={(e) => setStagedAliases((p) => ({ ...p, [col.column_id]: e.target.value }))}
                    placeholder={tr("gui-alias")}
                    className="w-full md:w-[180px]"
                    hidden={!canPresentColumns}
                    disabled={busy || !canPresentColumns || !col.renameable}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    hidden={!canSetFormVisibility}
                    disabled={busy || !canSetFormVisibility || (!col.hidden_from_forms && (col.required || col.row_display))}
                    onClick={() => setColumnFormVisibility(col)}
                  >
                    {col.hidden_from_forms ? tr("td-show-in-forms") : tr("td-hide-from-forms")}
                  </Button>
                  <div hidden={!canPresentColumns} className="flex flex-wrap gap-1 md:ml-auto">
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={busy || idx === 0}
                      onClick={() => moveColumn(col.column_id, -1)}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={busy || idx === presentationColumns.length - 1}
                      onClick={() => moveColumn(col.column_id, 1)}
                    >
                      <ArrowDown />
                    </Button>
                  </div>
                  {canAliasOptions && col.option_value_aliases.length > 0 && (
                    <div className="w-full space-y-2 border-t pt-3">
                      <div>
                        <p className="text-sm font-medium">{tr("option-value-aliases")}</p>
                        <p className={uiText.hint}>
                          {tr("option-value-aliases-description")}
                        </p>
                      </div>
                      <div className="layout-cards grid gap-2">
                        {col.option_value_aliases.map((option) => (
                          <div key={option.value} className="flex min-w-0 items-center gap-2">
                            <code
                              className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs"
                              title={option.value}
                            >
                              {option.value}
                            </code>
                            <Input
                              value={stagedOptionAliases[col.column_id]?.[option.value] ?? option.alias}
                              onChange={(event) => changeOptionAlias(col.column_id, option.value, event.target.value)}
                              aria-label={tr("option-alias-for-value", { value: option.value })}
                              className="min-w-0 flex-1"
                              disabled={busy || !canAliasOptions}
                            />
                          </div>
                        ))}
                      </div>
                      <Button
                        size="sm"
                        disabled={busy || !canAliasOptions || !optionAliasesChanged(col)}
                        onClick={() => saveOptionAliases(col)}
                      >
                        {tr("save-option-aliases")}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
              {canPresentColumns && columns.length > 0 && (
                <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                  {presentationDirty && (
                    <span className="mr-auto text-xs text-muted-foreground">
                      {tr("gui-presentation-unsaved")}
                    </span>
                  )}
                  <Button variant="outline" disabled={busy || !presentationDirty} onClick={resetPresentation}>
                    {tr("td-order-reset")}
                  </Button>
                  <Button disabled={busy || !presentationDirty} onClick={savePresentation}>
                    {tr("common-save")}
                  </Button>
                </div>
              )}

              <Card hidden={!canSetRowDisplay}>
                <CardHeader className="pb-5">
                  <CardTitle>{tr("builder-row-display")}</CardTitle>
                  <CardDescription>
                    {tr("builder-row-display-hint").replace(/<\/?code>/g, "")}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="layout-cards grid gap-3">
                    <Label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-muted px-4 py-3 text-sm">
                      <Checkbox
                        checked={stagedRowDisplayColumns.length === 0}
                        disabled={busy || !canSetRowDisplay}
                        onCheckedChange={() => toggleRowDisplayColumn("id")}
                      />
                      <code className="font-mono font-semibold">id</code>
                    </Label>
                    {rowDisplayCandidates.map((column) => {
                      const position = stagedRowDisplayColumns.indexOf(column.name);
                      return (
                        <Label
                          key={column.column_id}
                          className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-muted px-4 py-3 text-sm"
                        >
                          <Checkbox
                            checked={position !== -1}
                            disabled={busy || !canSetRowDisplay}
                            onCheckedChange={() => toggleRowDisplayColumn(column.name)}
                          />
                          <code
                            className="min-w-0 flex-1 truncate font-mono font-semibold"
                            title={column.name}
                          >
                            {column.name}
                          </code>
                          {position !== -1 && (
                            <Badge variant="secondary" className="tabular-nums">{position + 1}</Badge>
                          )}
                        </Label>
                      );
                    })}
                  </div>
                  {canSetRowDisplay && (
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                      {rowDisplayDirty && (
                        <span className="mr-auto text-xs text-muted-foreground">
                          {tr("gui-row-display-unsaved")}
                        </span>
                      )}
                      <Button
                        variant="outline"
                        disabled={busy || !rowDisplayDirty}
                        onClick={() => setStagedRowDisplayColumns(rowDisplayColumns)}
                      >
                        {tr("td-order-reset")}
                      </Button>
                      <Button disabled={busy || !rowDisplayDirty} onClick={saveRowDisplayColumns}>
                        {tr("common-save")}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        <TabsContent value="profile" className="space-y-4">
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <Download className="h-4 w-4 text-primary-text" />
                {tr("blueprint-export-title")}
              </CardTitle>
              <CardDescription>{tr("blueprint-export-description")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={busy} onClick={() => void exportBlueprint([])}>
                  <Download />
                  {tr("blueprint-export-profile")}
                </Button>

              </div><FeedbackAlert tone="info">{tr("blueprint-no-data-hint")}</FeedbackAlert>
              {blueprintExportError && (<ErrorAlert>{blueprintExportError}</ErrorAlert>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <Upload className="h-4 w-4 text-primary-text" />
                {tr("blueprint-import-title")}
              </CardTitle>
              <CardDescription>{tr("blueprint-review-description")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="layout-fields grid gap-3 sm:items-end">
                <div className="space-y-1.5">
                  <Label>{tr("blueprint-file")}</Label>
                  <Button
                    className="w-full justify-start"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void chooseBlueprint()}
                  >
                    <Upload />
                    {tr("blueprint-choose-file")}
                  </Button>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="blueprint-target">{tr("copy-destination-profile")}</Label>
                  <Input
                    id="blueprint-target"
                    value={blueprintTarget}
                    onChange={(event) => {
                      setBlueprintTarget(event.target.value);
                      setBlueprintImportError("");
                      setBlueprintImportSuccess(false);
                    }}
                    disabled={busy}
                  />
                </div>
              </div>
              {blueprintSource?.filePath && (
                <div className="space-y-1" role="status">
                  <p className="break-all text-sm font-medium">{blueprintSource.filePath.split(/[\\/]/).pop()}</p>
                  <p className={`${uiText.help} break-all`}>{blueprintSource.filePath}</p>
                </div>
              )}
              {blueprintSource && <BlueprintContents
                source={blueprintSource}
                target={blueprintTarget}
                catalog={blueprintCatalog?.target === blueprintTarget ? blueprintCatalog.tables : undefined}
                busy={busy || blueprintCatalogLoading}
                onOpenTable={(index) => {
                  void (async () => {
                    if (!await confirmDiscardUnsavedChanges()) return;
                  navigate("/create-table", { state: {
                    blueprintSource: { ...blueprintSource, target: blueprintTarget },
                    blueprintTableIndex: index,
                  } });
                  })();
                }}
              />}
              {blueprintSource && blueprintPlan && !blueprintImportSuccess && blueprintPlan.target === blueprintTarget.trim()
                && blueprintPlan.json === JSON.stringify(blueprintSource.blueprint) && (
                <BlueprintImportPlan actions={blueprintPlan.actions} blueprint={blueprintSource.blueprint}
                  target={blueprintPlan.target} canImport={blueprintPlan.canImport} />
              )}
              {blueprintSource && <div className="space-y-2">
                <Button disabled={!!blueprintImportDisabledReason}
                  aria-describedby={blueprintImportDisabledReason ? "blueprint-import-disabled-reason" : undefined}
                  onClick={() => void importAllBlueprint()}>
                  <Upload />
                  {tr(blueprintImporting ? "blueprint-importing-all" : blueprintPlan?.canImport && blueprintPlan.target === blueprintTarget.trim() && blueprintPlan.json === JSON.stringify(blueprintSource.blueprint) ? "blueprint-apply-reviewed" : "blueprint-review-import")}
                </Button>
                {blueprintImportDisabledReason && <p id="blueprint-import-disabled-reason" role="status" className={uiText.help}>
                  {tr(blueprintImportDisabledReason)}
                </p>}
                {!blueprintImportSuccess && <p className={uiText.help}>{tr("blueprint-plan-review-hint")}</p>}
              </div>}
              {blueprintImportError && (
                <ErrorAlert descriptionClassName="whitespace-pre-wrap">{blueprintImportError}</ErrorAlert>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {profileSettings && (
        <TabsContent value="general" className="space-y-4">
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <Copy className="h-4 w-4 text-primary-text" />
                {tr("profile-duplicate-title")}
              </CardTitle>
              <CardDescription>{tr("copy-tables-description")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="layout-fields grid gap-4">
                <div className="space-y-1.5">
                  <Label>{tr("copy-source-profile")}</Label>
                  <div className="flex h-10 items-center rounded-md border bg-muted px-3 text-sm font-medium">
                    {profile}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>{tr("copy-destination-profile")}</Label>
                  <Select
                    value={copyDestination}
                    onValueChange={(value) => {
                      setCopyDestination(value);
                      setError("");
                      setOk("");
                      setCopyError("");
                    }}
                    disabled={busy}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={tr("copy-choose-destination")} />
                    </SelectTrigger>
                    <SelectContent>
                      {copyExistingDestinations.map((candidate) => (
                        <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>
                      ))}
                      <SelectItem value={NEW_COPY_PROFILE}>{tr("copy-create-new-profile")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {copyDestination === NEW_COPY_PROFILE && (
                <div className="space-y-1.5">
                  <Label htmlFor="copy-new-profile">{tr("copy-new-profile-name")}</Label>
                  <Input
                    id="copy-new-profile"
                    value={copyNewTarget}
                    onChange={(event) => {
                      setCopyNewTarget(event.target.value);
                      setCopyError("");
                    }}
                    placeholder={tr("gui-target-profile-name")}
                    disabled={busy}
                  />
                </div>
              )}

              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Label className="mr-auto">{tr("copy-tables-to-copy")}</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || copySelectedTables.length === copyAvailableTables.length}
                    onClick={() => {
                      setCopySelectedTables(copyAvailableTables);
                      setCopyError("");
                    }}
                  >
                    {tr("copy-select-all")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy || copySelectedTables.length === 0}
                    onClick={() => {
                      setCopySelectedTables([]);
                      setCopyError("");
                    }}
                  >
                    {tr("copy-clear-selection")}
                  </Button>
                </div>
                {copyAvailableTables.length > 0 ? (
                  <div className="layout-cards grid max-h-56 gap-1.5 overflow-y-auto rounded-md border p-2">
                    {copyAvailableTables.map((candidate) => {
                      const checked = copySelectedTables.includes(candidate);
                      const conflict = copyTargetTables.includes(candidate);
                      const dependencies = (copyDependencies[candidate] ?? []).filter((dependency) => copyAvailableTables.includes(dependency));
                      return (
                        <Label
                          key={candidate}
                          className="flex min-h-10 cursor-pointer items-start gap-3 rounded-md border bg-muted px-3 py-2 text-sm"
                        >
                          <Checkbox
                            className="mt-0.5"
                            checked={checked}
                            disabled={busy}
                            onCheckedChange={(value) => {
                              setCopySelectedTables((current) => value
                                ? expandCopyTableSelection([...current, candidate], copyAvailableTables, copyDependencies, copyTargetTables)
                                : current.filter((selected) => selected !== candidate));
                              setCopyError("");
                            }}
                          />
                          <span className="min-w-0 flex-1">
                            <code className="block truncate font-mono font-semibold" title={candidate}>
                              {candidate}
                            </code>
                            {dependencies.length > 0 && (
                              <span
                                className="block truncate text-xs font-normal text-muted-foreground"
                                title={dependencies.join(", ")}
                              >
                                {tr("copy-requires-tables", { tables: dependencies.join(", ") })}
                              </span>
                            )}
                          </span>
                          {conflict && (
                            <Badge variant="destructive">{tr("copy-already-exists")}</Badge>
                          )}
                        </Label>
                      );
                    })}
                  </div>
                ) : (
                  <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                    {tr("copy-no-tables")}
                  </p>
                )}
              </div><FeedbackAlert tone="info">{tr("copy-no-rows-hint")}</FeedbackAlert>
              {copyError && (<ErrorAlert>{copyError}</ErrorAlert>
              )}
              {copyConflicts.length > 0 && (
                <ErrorAlert>
                    {tr("copy-conflict-error", { tables: copyConflicts.join(", ") })}
                  </ErrorAlert>
              )}
              {copyTarget === profile && (<ErrorAlert>{tr("copy-same-profile-error")}</ErrorAlert>
              )}
              {copyMissingDependencies.length > 0 && (
                <ErrorAlert>
                    {tr("copy-dependency-error", { tables: copyMissingDependencies.join(", ") })}
                  </ErrorAlert>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                <span className={uiText.help}>
                  {tr("copy-selection-summary", { count: copySelectedTables.length })}
                </span>
                <Button
                  disabled={!canCopyTables}
                  onClick={doCopyTables}
                >
                  {!busy && !copyTargetLoading && <Copy />}
                  {busy ? tr("msg-working") : copyTargetLoading ? tr("copy-checking-destination") : tr("copy-button", { count: copySelectedTables.length })}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        )}

        <TabsContent value="danger" className="space-y-4">
          {table && (
            <Card className="border-destructive/50">
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center gap-2 text-base text-destructive">
                  <Trash2 className="h-4 w-4" />
                  {tr("gui-danger-zone")}
                </CardTitle>
                <CardDescription>{tr("td-delete-hint")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="delete-table-confirmation">
                    {tr("dynamic-type-table-to-confirm-deletion", { table: normalizedDeleteTarget })}
                  </Label>
                  <code className="block rounded-md border bg-muted px-3 py-2 text-sm font-semibold select-all">
                    {normalizedDeleteTarget}
                  </code>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Input
                    id="delete-table-confirmation"
                    value={deleteConfirmation}
                    onChange={(e) => {
                      setDeleteConfirmation(e.target.value);
                      setError("");
                    }}
                    placeholder={normalizedDeleteTarget}
                    className="w-full sm:w-[260px]"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                  <Button
                    variant="destructive"
                    disabled={busy || !normalizedDeleteTarget || normalizedDeleteConfirmation !== normalizedDeleteTarget || !canDeleteTable}
                    onClick={doDelete}
                  >
                    {busy ? tr("msg-deleting") : tr("msg-delete-this-table")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
          {profileSettings && profile && profile !== "global" && (
            <Card className="border-destructive/50">
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center gap-2 text-base text-destructive">
                  <Trash2 className="h-4 w-4" />
                  {tr("delete-profile-title")}
                </CardTitle>
                <CardDescription>{tr("delete-profile-hint")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="delete-profile-confirmation">
                    {tr("dynamic-type-profile-to-confirm-deletion", { profile: normalizedDeleteProfileTarget })}
                  </Label>
                  <code className="block rounded-md border bg-muted px-3 py-2 text-sm font-semibold select-all">
                    {normalizedDeleteProfileTarget}
                  </code>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Input
                    id="delete-profile-confirmation"
                    value={deleteProfileConfirmation}
                    onChange={(e) => {
                      setDeleteProfileConfirmation(e.target.value);
                      setError("");
                    }}
                    placeholder={normalizedDeleteProfileTarget}
                    className="w-full sm:w-[260px]"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                  <Button
                    variant="destructive"
                    disabled={busy || !normalizedDeleteProfileTarget || normalizedDeleteProfileConfirmation !== normalizedDeleteProfileTarget}
                    onClick={doDeleteProfile}
                  >
                    {busy ? tr("msg-deleting") : tr("delete-profile-button")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="documents" className="space-y-4">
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

              <div className="flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                {tr("invoice-or-import-new")}
                <span className="h-px flex-1 bg-border" />
              </div>

              <section className="space-y-3 rounded-lg border p-4">
                <div>
                  <h3 className="font-semibold">{tr("invoice-import-step-heading")}</h3>
                  <p className={uiText.hint}>{documentFormat === "text" ? tr("invoice-import-text-step-description") : tr("invoice-import-step-description")}</p>
                </div>
                <Button type="button" onClick={pickInvoiceTemplate} disabled={busy || !documentFormat}>
                  {documentFormat === "text" ? tr("invoice-import-text-file") : tr("invoice-import-typst-file")}
                </Button>
                {documentFormat === "text" && (
                  <TextTemplateEditor
                    value={templateSource}
                    profile={profile}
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

              <section className="space-y-3 rounded-lg border p-4">
                <div>
                  <h3 className="font-semibold">{tr("invoice-details-step-heading")}</h3>
                  <p className={uiText.hint}>{tr("invoice-details-step-description")}</p>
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

              {documentFormat === "text" ? (
              <section className="space-y-3 rounded-lg border p-4">
                <Button type="button" onClick={previewInvoiceTemplate} disabled={busy || !templateSource || !templateName.trim() || !templateTable.trim()}>
                  {tr("text-template-next")}
                </Button>
                {templateMapping?.candidate && (
                  <FeedbackAlert tone="info" descriptionClassName="space-y-2">
                    <p className="font-medium">{tr("invoice-preview-next-heading")}</p>
                    <p>{tr("invoice-preview-next-description")}</p>
                  </FeedbackAlert>
                )}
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
                  <code>{"Faktúra {{cislo}}\nOdberateľ: {{adresar.Nazov}}\n{{#polozky}}{{nazov}}: {{mnozstvo}}\n{{/polozky}}"}</code>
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
            </CardContent>
          </Card>
          {templateMapping && (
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
        </TabsContent>

        <TabsContent value="history" className="space-y-3">
          <RefreshButton label={tr("gui-reload")} loading={historyLoading} disabled={!profile} onRefresh={loadHistory} />
          {history.length === 0 ? (
            <p className={uiText.help}>{tr("gui-no-renames-recorded")}</p>
          ) : (
            <div className="space-y-2">
              {history.map((e: any, i: number) => (
                <div
                  key={i}
                  className="flex flex-wrap gap-3 rounded-lg border p-3 text-sm sm:flex-wrap"
                >
                  <span className="min-w-0 w-full break-words font-semibold sm:w-[140px]">
                    {e.table_name ?? e.tableName}
                  </span>
                  <span className="min-w-0 basis-full break-words text-primary-text sm:flex-1">
                    {e.old_alias}
                    {" → "}
                    {e.new_alias}
                  </span>
                  <span className="min-w-0 w-full break-words text-xs text-muted-foreground sm:w-[190px]">
                    {formatTemporal(e.changed_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </SectionSwitcher>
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

      <MessageDialog open={blueprintImportSuccessOpen} onOpenChange={(open) => {
        setBlueprintImportSuccessOpen(open);
        if (!open) {
          setBlueprintSource(null);
          setBlueprintTarget(profile);
          setBlueprintPlan(null);
          setBlueprintCatalog(null);
          setBlueprintCatalogLoading(false);
          setBlueprintImportError("");
          setBlueprintImportSuccess(false);
          if (location.state?.blueprintSource) {
            const state = { ...location.state };
            delete state.blueprintSource;
            navigate(location.pathname + location.search, { replace: true, state });
          }
        }
      }} title={(
        <span className="flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-success-text" />
          {tr("import-success-title")}
        </span>
      )} description={tr("blueprint-import-success")} />

      <MessageDialog
        open={!!blueprintExportSuccess}
        onOpenChange={(open) => {
          if (!open) setBlueprintExportSuccess("");
        }}
        title={(
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success-text" />
            {tr("blueprint-export-success-title")}
          </span>
        )}
        description={blueprintExportSuccess}
      >
      </MessageDialog>

      <MessageDialog
        open={!!copySuccess}
        onOpenChange={(open) => {
          if (!open) setCopySuccess(null);
        }}
        title={(
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success-text" />
            {tr("copy-success-title")}
          </span>
        )}
        description={(
          <span className="space-y-1">
            <span className="block">{copySuccess ? tr("copy-success-description", copySuccess) : ""}</span>
            <span className="block">{copySuccess ? tr("copy-success-scripts", copySuccess) : ""}</span>
          </span>
        )}
      >
        {copySuccess?.warnings && (
            <Alert className="border-warning/50 bg-warning-surface text-warning-surface-foreground">
              <ShieldAlert className="h-4 w-4 text-warning-surface-foreground" />
              <AlertDescription>
                <span className="mb-1 block font-medium text-warning-surface-foreground">
                  {tr("copy-success-warnings-title")}
                </span>
                {copySuccess.warnings.split("; ").map((warning) => translateSystemMessage(warning)).join("; ")}
              </AlertDescription>
            </Alert>
        )}
      </MessageDialog>

      <MessageDialog
        open={!!deletedProfileSuccess}
        onOpenChange={(open) => {
          if (!open) setDeletedProfileSuccess(null);
        }}
        title={(
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success-text" />
            {tr("delete-profile-success-title")}
          </span>
        )}
        description={deletedProfileSuccess ? tr("dynamic-profile-profile-deleted", { profile: deletedProfileSuccess }) : ""}
      >
      </MessageDialog>
    </PageLayout>
  );

  async function loadHistory() {
    if (!profile) return;
    setHistoryLoading(true);
    try {
      const res: any = await api.getColumnHistory(profile, table || undefined);
      const entries: any[] = res.entries ?? res ?? [];
      setHistory(entries.filter((e: any) => !table || (e.table_name ?? e.tableName) === table));
    } catch (e: any) { setError(translateError(e)); } finally { setHistoryLoading(false); }
  }
}
