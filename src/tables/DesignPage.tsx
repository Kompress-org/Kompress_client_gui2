import { peekTableMetadata } from "@/records/lib/recordPrefetch";
import { documentsApi } from "@/documents/api";
import { reportingApi } from "@/reporting/api";
import { approveTableRename, sameDesignSelection } from "@/tables/lib/renameDependencies";
import type { LedgerSchema, UnresolvedPosting } from "@/tables/lib/ledgerDraft";
import { finishVisibilitySave, refreshDesign } from "@/tables/lib/refreshDesign";
import { columnDraftChanges, losesDesignEdits } from "@/tables/lib/designDraft";
import { discardColumns } from "@/tables/lib/discardColumns";
import { hasValidTableNameSyntax } from "@/tables/lib/tableNames";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { LinkMode, linkModeFromSelect, linkModeLabelKey, linkedValueModeLabelKey } from "@/tables/lib/linkMode";
import type { ChildReferenceDefinition, LedgerPostingDefinition, TableDeletionPlan, TablePolicy } from "@/tables/api";
import { LedgerPushTargets, LedgerPushToggle, LedgerRoleField, ledgerPushOptions, POSTABLE_TYPES, pushWithoutLedger, type BooleanLedger } from "@/tables/components/LedgerPostingFields";
import { actionIn } from "@/shared/keybindings/keybindings";
import { PageLayout } from "@/shared/layout/PageLayout";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { formatTemporal } from "@/shared/temporal/temporal";
import { normalizeDeleteConfirmation } from "@/shared/utils/deleteConfirmation";
import { CatalogFeature, supportsCatalogFeature, ManagedTableKind, parseManagedTableKind } from "@/shared/utils/protocolEnums";
import { UniqueGroups, type UniqueGroup } from "./components/UniqueGroups";
import { translate as tr, translateError, translateSystemMessage } from "@/i18n";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { tablesApi } from "@/tables/api";
import { workspaceApi } from "@/workspace/api";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { inActiveProfile } from "@/workspace/profile_switch/activeProfile";
import { canOpenRecord, openInProfile, switchProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import { CarryEditor } from "@/tables/components/CarryEditor";
import { QrInputConfigEditor } from "@/tables/components/QrInputConfigEditor";
import { BlueprintContents } from "@/tables/components/BlueprintContents";
import { blueprintImportTableStatuses, currentBlueprintPlan, type BlueprintPlanReview, type BlueprintTableRef } from "@/tables/lib/blueprintImportPlan";
import { BlueprintImportPlan } from "@/tables/components/BlueprintImportPlan";
import { SingleEntryWorkflowEditor } from "@/modules/accounting/components/SingleEntryWorkflowEditor";
import { ModuleSettings } from "@/modules/shared/ModuleSettings";
import { moduleAllowsFieldType, moduleScope } from "@/modules/shared/modules";
import { invalidateModuleConfiguration, useModuleConfiguration, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { canManage, permitsTable, STRUCT_TABLE } from "@/auth/authz";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { TabsContent } from "@/shared/ui/tabs";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Checkbox } from "@/shared/ui/checkbox";
import { Textarea } from "@/shared/ui/textarea";
import { Label } from "@/shared/ui/label";
import { Hint } from "@/shared/ui/hint";
import { ArrowUp, ArrowDown, GripVertical, CheckCircle2, ShieldAlert, Wrench, History, Columns3, Copy, Download, Plus, Save, Trash2, Upload } from "lucide-react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { hasValidColumnDisplayNameBoundary } from "@/tables/lib/columnDisplayNames";
import { confirmDiscardUnsavedChanges, discardUnsavedChanges } from "@/shared/utils/unsaved";
import { OwnerLinkField } from "@/tables/components/OwnerLinkField";
import { ownerLinks, isLinkedValueType, currencySourceTablesFromDetails, ledgerTargetTablesFromDetails, linkTargetsFromCatalog, projectionLinkFromColumn, projectionLinksForTableFromCatalog, projectionLinksFromColumns, projectionSourceTablesFromDetails, linkTargetFromFieldType, type LedgerTargetTable, type ProjectionLink, type ProjectionSourceTable } from "@/tables/lib/linkProjections";

import { PhysicalDefinitionEditor } from "@/tables/components/PhysicalDefinitionEditor";
import { CashRoundingSettings } from "@/tables/components/CashRoundingSettings";
import { initialPhysicalEntries, nonnegativeLedgerColumns, physicalRoot, physicalReplacement, type NewPhysicalColumn, type PhysicalEntry } from "@/tables/lib/physicalDefinition";

import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import type { ConfirmRequest } from "@/shared/utils/confirmService";
import { columnRemovalPlan } from "@/tables/lib/columnRemoval";
import { editableOptionNames } from "@/tables/lib/optionNames";
import type { BlueprintCreatedTable, BlueprintSource } from "@/tables/lib/blueprintDraft";
import { useLocation, useNavigate } from "react-router-dom";
import { uiText } from "@/shared/utils/uiText";
import { PageHeader } from "@/shared/layout/PageHeader";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";
import { Placeholder } from "@/shared/layout/Placeholder";
import { MessageDialog } from "@/shared/layout/MessageDialog";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { emptyPerRowCurrency, PER_ROW_CURRENCY, PerRowCurrencyFields, rowCurrencyDefinition, type PerRowCurrency } from "@/tables/components/PerRowCurrencyFields";

type DetailColumn = {
  column_id: string;
  name: string;
  field_type: string;
  link_mode: LinkMode;
  link_conditions?: import("./api").LinkCondition[];
  sql_type: string;
  currency: string;
  per_row_currency: boolean;
  quantity_ledger: boolean;
  boolean_ledger: boolean;
  ledger_postings: LedgerPostingDefinition[];
  rounded: boolean;
  generated: boolean;
  read_only: boolean;
  generated_from: string;
  linked_value?: { link_column: string; source_column: string; mode: LinkMode; overridable?: boolean };
  child_reference?: ChildReferenceDefinition;
  profile_scoped: boolean;
  renameable: boolean;
  required: boolean;
  required_by: string[];
  unique: boolean;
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
const PROFILE_ONLY_TYPES = ["account", "accounting", "exchange_rate"];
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

/** The column type catalog keys every link as `link`, whatever its target. */
function columnTypeKey(fieldType: string): string {
  return linkTargetFromFieldType(fieldType) ? "link" : fieldType.trim().toLowerCase();
}

function isAutomaticallyIndexedColumn(column: DetailColumn): boolean {
  const fieldType = column.field_type.trim().toLowerCase();
  return column.system || column.unique || fieldType === "account" || fieldType === "link" || fieldType.startsWith("link(");
}

/** A linked value without a stored column, which a table with rows can still drop. */
function isVirtualLinkedValue(col: DetailColumn | undefined): boolean {
  return !!col?.linked_value && !col.linked_value.overridable;
}

function flagsFor(col: DetailColumn): string[] {
  const flags: string[] = [];
  if (col.currency) flags.push(col.currency);
  else if (col.per_row_currency) flags.push(tr("column-flag-currency-per-row"));
  if (col.rounded) flags.push(tr("column-flag-half-up"));
  if (col.field_type.toLowerCase().startsWith("link(")) flags.push(tr(linkModeLabelKey(col.link_mode)));
  if (col.quantity_ledger) flags.push(tr("column-flag-quantity-ledger"));
  if (col.unique) flags.push(tr("column-flag-unique"));
  if (col.linked_value?.overridable) flags.push(tr("column-flag-overridable"));
  if (col.read_only) flags.push(tr("column-flag-read-only"));
  if (col.child_reference) flags.push(tr("column-flag-child-reference"));
  if (col.linked_value) flags.push(tr("builder-from-type"), tr(linkedValueModeLabelKey(col.linked_value.mode)), tr("column-flag-generated-from", { source: `${col.linked_value.link_column} → ${col.linked_value.source_column}` }));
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
  const workspace = useWorkspace();
  const session = useWorkspaceSession();
  const followRename = useActionGuard(session, workspace.selectedProfile, workspace.selectedProfileForTable, workspace.selectedTable);
  const ws = useMemo(() => ({
    ...workspace,
    setSelectedTable(name: string, owner: string) {
      if (!name) return workspace.setSelectedTable(name, owner);
      // A late rename may only follow the table that is still open in this editor.
      void followRename(async () => {
        if (session?.isCurrent() && sameDesignSelection(workspace, useWorkspace.getState())) workspace.setSelectedTable(name, owner);
      });
    },
  }), [workspace, session, followRename]);
  const profile = profileSettings ? ws.selectedProfile : ws.selectedProfileForTable || ws.selectedProfile;
  const presentationProfile = profile === "global" ? ws.selectedProfile || profile : profile;
  const table = profileSettings ? "" : ws.selectedTable;
  const loadRequest = useRef(0);
  const designSections = useRef<HTMLDivElement>(null);

  const [tab, setTab] = useState(location.state?.blueprintSource ? "profile" : location.state?.tab === "modules" && profileSettings ? "modules" : initialTab);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [saving, setBusy] = useState(false);
  const [loadingDefinition, setLoadingDefinition] = useState(false);
  const busy = saving || loadingDefinition;
  const [columns, setColumns] = useState<DetailColumn[]>([]);
  const [ledgerEditor, setLedgerEditor] = useState<{ columnId: string; postings: LedgerPostingDefinition[] } | null>(null);
  const [ledgerSchema, setLedgerSchema] = useState<LedgerSchema>({ table: "", tables: [], links: [] });
  const [unresolvedPostings, setUnresolvedPostings] = useState<UnresolvedPosting[]>([]);
  const [columnTypes, setColumnTypes] = useState<string[]>([]);
  const [columnTypeMeta, setColumnTypeMeta] = useState<Record<string, any>>({});
  const [columnTypeGroups, setColumnTypeGroups] = useState<Record<string, string[]>>({});
  const [currencyCodes, setCurrencyCodes] = useState<string[]>([]);
  const [ownerLink, setOwnerLink] = useState<string | null>(null);
  const [stagedOwner, setStagedOwner] = useState<string | null>(null);
  const [ownerChoices, setOwnerChoices] = useState<ProjectionLink[]>([]);
  const [linkTargets, setLinkTargets] = useState<string[]>([]);
  const [existingProjectionLinks, setExistingProjectionLinks] = useState<ProjectionLink[]>([]);
  const [projectionSourceTables, setProjectionSourceTables] = useState<ProjectionSourceTable[]>([]);
  const [currencySourceTables, setCurrencySourceTables] = useState<ProjectionSourceTable[]>([]);
  const [ledgerTargetTables, setLedgerTargetTables] = useState<LedgerTargetTable[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [hasData, setHasData] = useState(false);
  const [tablesWithRows, setTablesWithRows] = useState<Set<string>>(new Set());
  const [isSystemTable, setIsSystemTable] = useState(false);
  const [featureTable, setFeatureTable] = useState<{ session: typeof session; profile: string; presentationProfile: string; table: string; catalog_features?: number[] } | null>(null);
  const [isGlobalTable, setIsGlobalTable] = useState(false);
  const modules = useModuleConfiguration(moduleScope(!profileSettings && isGlobalTable ? "global" : profile));
  const [singleEntryTable, setSingleEntryTable] = useState<{ profile: string; table: string; id: string } | null>(null);
  const [tableRevision, setTableRevision] = useState(0);
  const [staged, setStaged] = useState<any[]>([]);
  const [physicalRows, setPhysicalRows] = useState<PhysicalEntry[]>([]);
  const [physicalDirty, setPhysicalDirty] = useState(false);
  const [newTableName, setNewTableName] = useState("");
  const [reviewingRename, setReviewingRename] = useState(false);

  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState("text");
  const [newGroupType, setNewGroupType] = useState("");
  const [newCurrency, setNewCurrency] = useState("");
  const [newRequired, setNewRequired] = useState(false);
  const [newIndexed, setNewIndexed] = useState(false);
  const [newUnique, setNewUnique] = useState(false);
  const [newQuantityLedger, setNewQuantityLedger] = useState(false);
  const [newAllowNegative, setNewAllowNegative] = useState(false);
  const [columnPolicy, setColumnPolicy] = useState<TablePolicy | null>(null);
  const [pendingLedger, setPendingLedger] = useState<string | null>(null);
  const [balanceBlockers, setBalanceBlockers] = useState<{ column: string; records: string[]; more: boolean } | null>(null);
  const [newBooleanLedger, setNewBooleanLedger] = useState<BooleanLedger>(0);
  const [newRounded, setNewRounded] = useState(false);
  const [newLinkMode, setNewLinkMode] = useState<LinkMode>(LinkMode.Lookup);
  const [newLinkTarget, setNewLinkTarget] = useState("");
  const [newFromLink, setNewFromLink] = useState("");
  const [newPush, setNewPush] = useState(false);
  const [newPerRow, setNewPerRow] = useState<PerRowCurrency | null>(null);
  const [newFromSource, setNewFromSource] = useState("");
  const [newFromMode, setNewFromMode] = useState<LinkMode>(LinkMode.Lookup);
  const [newFromOverridable, setNewFromOverridable] = useState(false);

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
  const [blueprintTarget, setBlueprintTarget] = useState(blueprintSource?.target ?? "");
  const [blueprintCatalog, setBlueprintCatalog] = useState<{ target: string; tables: BlueprintCreatedTable[] } | null>(null);
  const [blueprintCatalogLoading, setBlueprintCatalogLoading] = useState(false);
  const [blueprintExportError, setBlueprintExportError] = useState("");
  const [blueprintExportSuccess, setBlueprintExportSuccess] = useState("");
  const [blueprintImportError, setBlueprintImportError] = useState("");
  const [blueprintImportSuccess, setBlueprintImportSuccess] = useState(false);
  const [blueprintImportSuccessOpen, setBlueprintImportSuccessOpen] = useState(false);
  const [blueprintImporting, setBlueprintImporting] = useState(false);
  const [blueprintKeepExisting, setBlueprintKeepExisting] = useState<BlueprintTableRef[]>([]);
  const [blueprintPlan, setBlueprintPlan] = useState<(BlueprintPlanReview & { session: typeof session; schemaRevision: number }) | null>(null);
  const reviewedBlueprintPlan = !blueprintImportSuccess && blueprintPlan && blueprintPlan.session === session && blueprintPlan.schemaRevision === ws.schemaRevision
    ? currentBlueprintPlan(blueprintPlan, blueprintSource, blueprintTarget, blueprintKeepExisting) : null;
  const canImportBlueprint = !!reviewedBlueprintPlan?.can_import && !reviewedBlueprintPlan.actions.some((item) => item.action === "conflict");
  const blueprintTableStatuses = reviewedBlueprintPlan && blueprintSource
    ? blueprintImportTableStatuses(reviewedBlueprintPlan.actions, blueprintSource.blueprint, blueprintTarget.trim(), blueprintKeepExisting) : undefined;
  const blueprintImportDisabledReason = blueprintImportSuccess ? "blueprint-import-success"
    : blueprintImporting ? "blueprint-import-working"
    : busy ? "blueprint-review-busy"
    : !blueprintTarget.trim() ? "blueprint-review-target-required"
    : blueprintCatalogLoading ? "blueprint-review-loading" : null;
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deletionPlan, setDeletionPlan] = useState<{ key: string; plan: TableDeletionPlan } | null>(null);
  const deletionPlanKey = JSON.stringify([profile, table]);
  const currentDeletionPlan = deletionPlan?.key === deletionPlanKey ? deletionPlan.plan : null;
  const deletionPlanRequest = useRef(0);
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
  const [groups, setGroups] = useState<UniqueGroup[]>([]);
  const [savedGroups, setSavedGroups] = useState<UniqueGroup[]>([]);
  const groupsDirty = JSON.stringify(groups) !== JSON.stringify(savedGroups);
  const [tableIndexes, setTableIndexes] = useState<string[]>([]);
  const [stagedTableIndexes, setStagedTableIndexes] = useState<string[]>([]);
  const [stagedRequired, setStagedRequired] = useState<Record<string, boolean>>({});
  const [stagedUnique, setStagedUnique] = useState<Record<string, boolean>>({});
  const [stagedOptionAliases, setStagedOptionAliases] = useState<Record<string, Record<string, string>>>({});
  const normalizedDeleteConfirmation = normalizeDeleteConfirmation(deleteConfirmation);
  const normalizedDeleteTarget = normalizeDeleteConfirmation(table);
  const normalizedDeleteProfileConfirmation = normalizeDeleteConfirmation(deleteProfileConfirmation);
  const normalizedDeleteProfileTarget = normalizeDeleteConfirmation(profile);

  const displayedTable = profile && table && featureTable?.session === session ? featureTable : null;
  const featuresLoaded = displayedTable !== null;
  const switchingTable = !!displayedTable && (displayedTable.profile !== profile
    || displayedTable.presentationProfile !== presentationProfile || displayedTable.table !== table);
  const supports = (feature: CatalogFeature) => !!displayedTable && supportsCatalogFeature(displayedTable, feature);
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
  const uniqueCandidates = columns.filter((column) => !column.child_reference && (column.unique || (!column.system && !column.generated
    && !column.generated_from && !column.linked_value && !column.quantity_ledger
    && !!(columnTypeMeta[columnTypeKey(column.field_type)]?.allows_unique
      ?? columnTypeMeta[columnTypeKey(column.field_type)]?.allowsUnique))));
  const canSetDataEntry = !!displayedTable && supports(CatalogFeature.WriteRows)
    && (canManageTables || permitsTable(auth.permissions, displayedTable.profile, displayedTable.table, "read"));
  const hasColumnSettings = canAddColumns || canReplaceDefinition || canRequireColumns;
  const hasPresentationSettings = canPresentColumns || canSetFormVisibility || canAliasOptions || canSetRowDisplay;
  const hasSettings = hasColumnSettings || hasPresentationSettings || canSetIndexes || canDeleteTable || canSetDataEntry
    || supports(CatalogFeature.Validation) || supports(CatalogFeature.Scripts);
  const canConfigureSingleEntry = !!displayedTable && !!singleEntryTable && singleEntryTable.profile === displayedTable.profile && singleEntryTable.table === displayedTable.table && !isSystemTable && !isGlobalTable;
  const visibleTab = (profileSettings && tab !== "documents") || tab === "general" || tab === "history"
    || (tab === "columns" && hasColumnSettings)
    || (tab === "physical" && (canReplaceDefinition || canAddColumns))
    || (tab === "presentation" && hasPresentationSettings)
    || (tab === "single-entry" && canConfigureSingleEntry)
    || (tab === "indexes" && canSetIndexes)
    || (tab === "danger" && canDeleteTable)
    || (tab === "data-entry" && canSetDataEntry) ? tab : "general";
  useEffect(() => {
    const request = ++deletionPlanRequest.current;
    setDeletionPlan(null);
    setDeleteConfirmation("");
    if (visibleTab !== "danger" || !table || !canDeleteTable) return;
    void tablesApi.getTableDeletionPlan(profile, table).then((plan) => {
      if (deletionPlanRequest.current === request) setDeletionPlan({ key: deletionPlanKey, plan });
    }).catch((error) => {
      if (deletionPlanRequest.current === request) setError(translateError(error));
    });
    return () => { ++deletionPlanRequest.current; };
  }, [profile, table, visibleTab, canDeleteTable, deletionPlanKey]);

  const editingPhysicalDefinition = visibleTab === "physical" && canReplaceDefinition && !hasData;
  const physicalOriginal = useMemo(() => initialPhysicalEntries(columns.filter((column) => !column.child_reference)), [columns]);
  const physicalRetainedIds = new Set(physicalRows.filter((row) => row.kind === "existing").map((row) => row.column.column_id));
  const formExistingColumns = editingPhysicalDefinition
    ? columns.filter((column) => !column.child_reference && physicalRetainedIds.has(physicalRoot(column, columns).column_id))
    : columns.filter((column) => !column.child_reference);
  const formPendingColumns = editingPhysicalDefinition
    ? physicalRows.filter((row) => row.kind === "new").map((row) => row.column) : staged;
  const formRequiredDates = [...formExistingColumns, ...formPendingColumns]
    .filter((column) => column.field_type === "date" && column.required).map((column) => column.name);
  const existingRequiredDates = columns.filter((column) => column.field_type === "date" && column.required).map((column) => column.name);
  const existingLedgerLinks = existingProjectionLinks.filter((link) => columns.some((column) => column.name === link.name));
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
    () => columns.filter((column) => !column.system && !column.hidden_from_forms && !column.child_reference),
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
  const newCanBeUnique = !isLinkedValueType(newType) && !!(newTypeMeta.allows_unique ?? newTypeMeta.allowsUnique)
    && !newQuantityLedger && !newBooleanLedger;
  const newIsUnique = newCanBeUnique && newUnique;
  const canAddColumn = !busy && !!table && canManageTables && canAddColumns;

  let newProjectionSummary = "";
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

  const { uniqueDirty, ledgerDirty: postingsDirty } = columnDraftChanges(columns, stagedUnique, ledgerEditor);
  const ledgerDirty = postingsDirty || unresolvedPostings.length > 0;
  const drafts = {
    settings: stagedOwner !== ownerLink || pendingLedger !== null || ledgerDirty || uniqueDirty
      || physicalDirty || rowDisplayDirty || groupsDirty || indexesDirty || requiredDirty
      || columns.some((column) => column.selected_for_removal),
    presentation: presentationDirty,
    rename: !!newTableName.trim() && newTableName.trim() !== table,
    aliasColumns: columns.filter(optionAliasesChanged).map((column) => column.column_id),
  };
  const pendingColumn = !!(newName.trim() || newCurrency || newPerRow || newPush || newIndexed || newUnique
    || newQuantityLedger || newBooleanLedger || newRequired || newRounded || newFromOverridable);
  const designSelectionDirty = losesDesignEdits(drafts) || staged.length > 0 || pendingColumn;
  const designTargets = [
    session, profile, presentationProfile, table, visibleTab, ws.schemaRevision, tableRevision, canManageTables,
    canAdjustDefinition, busy, switchingTable, featureTable, auth.permissions,
    columns, staged, stagedUnique, ledgerEditor, unresolvedPostings, stagedRequired, groups, stagedOwner, pendingLedger, physicalRows,
    stagedRowDisplayColumns, stagedTableIndexes, stagedAliases, stagedColumnOrder, stagedOptionAliases, newTableName, newName, pendingColumn,
  ];
  const designAction = useDraftAction(designTargets);
  const prepareRename = useActionGuard(...designTargets);
  const columnCountsLabel = useMemo(() => {
    const user = columns.filter((c) => !c.system).length;
    const system = columns.filter((c) => c.system).length;
    return tr("ui-user-user-system-system", { user: user, system: system });
  }, [columns]);
  useEffect(() => { if (blueprintSource) void workspaceApi.logBlueprintImportStage("preview-rendered"); }, [blueprintSource]);
  useEffect(() => {
    if (!blueprintSource || !session) return;
    let cancelled = false;
    setBlueprintCatalog(null);
    setBlueprintCatalogLoading(true);
    void session.profileTree.fetch().then((tree) => {
      if (cancelled) return null;
      const exists = (tree.profiles ?? []).some((candidate) => candidate.name === blueprintTarget);
      return session.tableCatalog(exists ? blueprintTarget : undefined).fetch();
    }).then((catalog) => {
      if (cancelled || !session.isCurrent() || !catalog) return;
      setBlueprintCatalog({ target: blueprintTarget, tables: catalog.map((table) => ({
        name: String(table.name), global: !!table.global, profile: String(table.profile_name ?? table.profileName ?? ""),
      })) });
    }).catch((error) => {
      if (!cancelled && session.isCurrent()) setBlueprintImportError(translateError(error));
    }).finally(() => {
      if (!cancelled) setBlueprintCatalogLoading(false);
    });
    return () => { cancelled = true; };
  }, [blueprintSource, blueprintTarget, session]);

  function schemaChanged() {
    if (session && !session.isCurrent()) return;
    session?.invalidateAll();
    useWorkspace.getState().bumpSchemaRevision();
  }

  async function refreshProfiles() {
    if (!session) return;
    const tree = await session.profileTree.fetch({ force: true });
    if (session.profileTree.get() !== tree) return;
    return (tree.profiles ?? []).map((p) => p.name).filter(Boolean);
  }

  async function load(mode: "structural" | "reset" = "structural") {
    // Selecting the new name schedules its own load. An old response must not reload the old table.
    if (!profileSettings && !sameDesignSelection(ws, useWorkspace.getState())) return;
    const request = ++loadRequest.current;
    const preserve = mode === "structural" && !switchingTable && !!table && losesDesignEdits(drafts);
    setColumnPolicy(null);
    if (!preserve) { setPendingLedger(null); setLedgerEditor(null); setUnresolvedPostings([]); }
    setBalanceBlockers(null);
    if (!session?.isCurrent()) { setLoadingDefinition(false); return; }
    const isCurrent = () => request === loadRequest.current && session.isCurrent();
    if (!profile || !table) setFeatureTable(null);
    if (!profile) {
      setLoadingDefinition(false);
      setExistingProjectionLinks([]);
      setTablesWithRows(new Set());
      setProjectionSourceTables([]);
      setCurrencySourceTables([]);
      setCopyAvailableTables([]);
      setCopyDependencies({});
      return;
    }
    setLoadingDefinition(true);
    setError("");
    try {
      const detailsResource = session.profileDetails(presentationProfile);
      const catalogResource = session.tableCatalog(profile);
      const cached = table ? peekTableMetadata(session, useWorkspace.getState().schemaRevision, profile, presentationProfile, table) : undefined;
      const [details, types, catalog, structure] = await Promise.all([
        detailsResource.fetch(),
        session.columnTypes.fetch(),
        catalogResource.fetch(),
        cached?.structure ?? (table ? tablesApi.getTableStructure(presentationProfile, table).catch(() => null) : null),
      ]);
      if (!isCurrent()) return;
      const registry = types as typeof types & { column_types?: unknown[]; columnTypes?: unknown[] };
      const typeList = registry.column_types ?? registry.columnTypes ?? (Array.isArray(types) ? types : []);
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
      setCopyDependencies(Object.fromEntries(catalog
        .filter((candidate) => copyableNames.has(String(candidate.name)))
        .map((candidate) => [String(candidate.name), Array.from(new Set<string>((candidate.depends_on ?? candidate.dependsOn ?? [])
          .map((dependency) => String(typeof dependency === "string" ? dependency : dependency.table_name ?? dependency.tableName ?? ""))
          .filter(Boolean)))])));
      const detail: any = table ? (details.tables ?? []).find((t) => t.name === table) : null;
      const targets = linkTargetsFromCatalog(catalog, table, !!detail?.global);
      setLinkTargets(targets);
      const links = table ? projectionLinksForTableFromCatalog(catalog, table) : [];
      setProjectionSourceTables(projectionSourceTablesFromDetails(details, targets));
      setCurrencySourceTables(currencySourceTablesFromDetails(details, targets));
      const ledgerTargets = ledgerTargetTablesFromDetails(details, targets);
      setTablesWithRows(new Set<string>((details.tables ?? [])
        .filter((candidate: any) => candidate.has_data ?? candidate.hasData)
        .map((candidate: any) => String(candidate.name))));
      if (!table) {
        setExistingProjectionLinks([]);
        setLedgerTargetTables(ledgerTargets);
        setColumns([]);
        setStagedAliases({});
        setStagedColumnOrder([]);
        setRowDisplayColumns([]);
        setStagedRowDisplayColumns([]);
        setGroups([]);
        setSavedGroups([]);
        setTableIndexes([]);
        setStagedTableIndexes([]);
        setStagedRequired({});
        setStagedUnique({});
        setHasData(false);
        setIsSystemTable(false);
        setIsGlobalTable(false);
        setNewTableName("");
        return;
      }
      if (!detail) {
        setFeatureTable(null);
        setError(tr("dynamic-table-table-was-not-found-in-profile", { table: table, profile: profile }));
        return;
      }
      setSingleEntryTable(catalog.some((candidate) => candidate.name === "se_periods" && !candidate.global)
        ? { profile, table, id: String(detail.id) } : null);
      setTableRevision(detail.table_revision ?? detail.tableRevision ?? detail.table_revision ?? detail.tableRevision ?? 0);
      setHasData(!!(detail.has_data ?? detail.hasData));
      setIsSystemTable(parseManagedTableKind(detail.table_kind ?? detail.tableKind) !== ManagedTableKind.Dynamic);
      setIsGlobalTable(!!detail.global);
      if (!preserve || !drafts.rename) setNewTableName(detail.name ?? table);
      const behaviors: Record<string, any> = detail.column_behaviors ?? detail.columnBehaviors ?? {};
      const loadedRowDisplayColumns: string[] = detail.row_display_columns ?? detail.rowDisplayColumns ?? [];
      const loadedIndexes: string[] = detail.indexes ?? [];
      const rowDisplayColumnNames = new Set<string>(loadedRowDisplayColumns);
      const rawCols: any[] = detail.columns ?? [];
      const localTables = new Set((details.tables ?? []).filter((candidate: any) => !candidate.global).map((candidate: any) => candidate.name));
      const cols: DetailColumn[] = rawCols.map((col: any, idx: number) => {
        const b = behaviors[col.name] ?? {};
        const structureColumn = (structure?.columns ?? []).find((candidate: any) => candidate.name === col.name);
        const childReference: ChildReferenceDefinition | undefined = col.child_reference ?? undefined;
        return {
          column_id: String(b.column_id ?? b.columnId ?? col.column_id ?? col.columnId ?? idx + 1),
          name: col.name,
          field_type: col.field_type ?? col.fieldType ?? col.type ?? "text",
          link_mode: structureColumn?.link_mode ?? col.link_mode,
          link_conditions: col.link_conditions,
          sql_type: col.sql_type ?? col.sqlType ?? "",
          currency: structureColumn ? structureColumn.currency ?? "" : col.currency ?? "",
          per_row_currency: !!structureColumn?.currency_column || !!col.row_currency,
          quantity_ledger: !!(col.quantity_ledger ?? col.quantityLedger ?? b.quantity_ledger),
          boolean_ledger: !!(col.boolean_ledger ?? col.booleanLedger),
          ledger_postings: col.ledger_postings ?? [],
          rounded: !!(col.rounded ?? b.rounded),
          generated: !!(col.generated ?? b.generated),
          read_only: !!(structureColumn?.read_only ?? col.read_only ?? col.readOnly ?? b.read_only ?? b.readOnly),
          generated_from: String(b.generated_from ?? b.generatedFrom ?? col.generated_from ?? ""),
          linked_value: col.linked_value ?? undefined,
          child_reference: childReference,
          profile_scoped: !!detail.global && !!childReference && localTables.has(childReference.table_name),
          system: !!b.system,
          renameable: !!b.renameable,
          required: !!col.required,
          required_by: b.required_by ?? [],
          unique: !!col.unique,
          position: idx,
          removable: !childReference && !b.system && (!!col.linked_value || (!b.read_only && !b.readOnly && !b.generated)),
          selected_for_removal: false,
          hidden_from_forms: !!(b.hidden_from_forms ?? b.hiddenFromForms),
          row_display: rowDisplayColumnNames.has(col.name),
          option_value_aliases: editableOptionNames(b),
        };
      });
      if (canManageTables && cols.some((col) => col.quantity_ledger)) {
        try {
          const policy = await tablesApi.tablePolicy(profile, table, { kind: "read" });
          if (!isCurrent()) return;
          if (policy.kind === "policy" && policy.revision === (detail.table_revision ?? detail.tableRevision)) {
            setColumnPolicy(policy);
          } else {
            setError(tr("ledger-reload-settings"));
          }
        } catch (e) {
          if (!isCurrent()) return;
          setError(translateError(e));
        }
      }
      const nextSchema = { table, tables: details.tables ?? [], links };
      const source = ledgerEditor && cols.find(column => column.column_id === ledgerEditor.columnId);
      const refreshed = refreshDesign(cols, {
        owner: detail.owner_link_column ?? null, display: loadedRowDisplayColumns,
        indexes: loadedIndexes, groups: detail.unique_groups ?? [],
      }, preserve ? {
        columns, aliases: stagedAliases, order: stagedColumnOrder, options: stagedOptionAliases,
        required: stagedRequired, unique: stagedUnique, pendingLedger, unresolved: unresolvedPostings,
        ledger: ledgerEditor && ledgerDirty ? {
          editor: ledgerEditor, before: ledgerSchema, after: nextSchema,
          offered: source ? ledgerPushOptions({
            canPost: !detail.global && !source.child_reference && !source.quantity_ledger && !source.boolean_ledger && !source.linked_value,
            sourceType: source.field_type.trim().toLowerCase(), currency: source.currency.trim().toUpperCase(),
            links, targetTables: ledgerTargets,
          }) : [],
        } : null,
        owner: stagedOwner !== ownerLink ? stagedOwner : undefined,
        display: rowDisplayDirty ? stagedRowDisplayColumns : undefined, groups: groupsDirty ? groups : undefined,
        indexes: indexesDirty ? { saved: tableIndexes, draft: stagedTableIndexes } : undefined,
      } : undefined);
      // Publish the picker options and the remapped draft together. The picker drops unavailable names.
      setExistingProjectionLinks(links);
      setLedgerTargetTables(ledgerTargets);
      setLedgerSchema(nextSchema);
      setUnresolvedPostings(refreshed.unresolved);
      setColumns(refreshed.columns);
      setPendingLedger(refreshed.pendingLedger);
      setLedgerEditor(refreshed.ledger);
      setOwnerLink(detail.owner_link_column ?? null);
      setStagedOwner(refreshed.owner);
      setOwnerChoices(ownerLinks(cols, catalog
        .filter((target) => target.name !== table && !!target.global === !!detail.global
          && (target.table_kind ?? target.tableKind) === ManagedTableKind.Dynamic)
        .map((target) => String(target.name))));
      setPhysicalRows(initialPhysicalEntries(cols.filter((column) => !column.child_reference)));
      setPhysicalDirty(false);
      setStagedAliases(refreshed.aliases);
      setStagedColumnOrder(refreshed.order);
      setRowDisplayColumns(loadedRowDisplayColumns);
      setStagedRowDisplayColumns(refreshed.display);
      setGroups(refreshed.groups);
      setSavedGroups(detail.unique_groups ?? []);
      setTableIndexes(loadedIndexes);
      setStagedTableIndexes(refreshed.indexes);
      setStagedRequired(refreshed.required);
      setStagedUnique(refreshed.unique);
      setStagedOptionAliases(refreshed.options);
      setFeatureTable({ session, profile, presentationProfile, table, catalog_features: detail.catalog_features });
    } catch (e: any) {
      if (!isCurrent()) return;
      if (switchingTable) setFeatureTable(null);
      setError(translateError(e));
    } finally {
      if (isCurrent()) setLoadingDefinition(false);
    }
  }

  useEffect(() => {
    if (useWorkspace.getState().profiles.length === 0) {
      void refreshProfiles().catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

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
    if (!session || !copyDestination || copyDestination === NEW_COPY_PROFILE) {
      setCopyTargetLoading(false);
      return;
    }
    setCopyTargetLoading(true);
    void session.profileDetails(copyDestination).fetch().then((details) => {
      if (!cancelled && session.isCurrent()) setCopyTargetTables((details.tables ?? []).map((candidate) => String(candidate.name)));
    }).catch((cause: any) => {
      if (!cancelled && session.isCurrent()) setCopyError(translateError(cause));
    }).finally(() => {
      if (!cancelled) setCopyTargetLoading(false);
    });
    return () => { cancelled = true; };
  }, [copyDestination, session]);

  useEffect(() => {
    if (!isGlobalTable) return;
    if (PROFILE_ONLY_TYPES.includes(newGroupType)) setNewGroupType("");
    else if (!(columnTypeGroups[newType]?.length) && PROFILE_ONLY_TYPES.includes(newType)) setNewType("text");
    else return;
    setNewCurrency("");
  }, [columnTypeGroups, isGlobalTable, newGroupType, newType]);

  useEffect(() => {
    // Staged additions belong to one table and must not follow the next selection.
    setBusy(false);
    setStaged([]);
    setNewName("");
    changeNewType("text");
    setNewPush(false);
    setNewAllowNegative(false);
    setNewLinkMode(LinkMode.Lookup);
    setNewFromMode(LinkMode.Lookup);
    setNewFromOverridable(false);
    void load("reset");
    return () => { loadRequest.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, presentationProfile, table, session]);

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
    const isProjection = isLinkedValueType(selectedType);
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
        link_mode: selectedType === "link" ? newLinkMode : LinkMode.Lookup,
        linked_value: isProjection ? { link_column: newFromLink, source_column: newFromSource, mode: newFromMode, overridable: newFromMode === LinkMode.Copied && newFromOverridable } : null,
        indexed: !isProjection && !compound && !newAutomaticallyIndexed && !newIsUnique && newIndexed,
        quantity_ledger: !isProjection && newQuantityLedger,
        allow_negative_balance: newAllowNegative,
        boolean_ledger: isProjection ? 0 as const : newBooleanLedger,
        required: !compound && newRequired,
        unique: newIsUnique,
        rounded: !isProjection && requiresCurrency && newRounded,
        currency: isProjection ? "" : currency,
        pushes: !isGlobalTable && POSTABLE_TYPES.has(selectedType) && !newQuantityLedger && !newBooleanLedger && newPush, ledger_postings: [],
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
    setNewLinkMode(LinkMode.Lookup);
    setNewFromMode(LinkMode.Lookup);
    setNewFromOverridable(false);
    setNewCurrency("");
    setNewPerRow(null); setNewPush(false);
    setNewIndexed(false);
    setNewUnique(false);
    setNewQuantityLedger(false);
    setNewBooleanLedger(0);
    setNewRequired(false);
    setNewRounded(false);
    setError("");
    setOk(tr("msg-column-staged"));
  }

  /** Stages a link column to `target`, for a ledger push that needs one. */
  function addLinkColumn(target: string): string {
    const taken = new Set([...formExistingColumns, ...formPendingColumns].map((column) => column.name));
    let name = target;
    for (let suffix = 2; taken.has(name); suffix++) name = `${target}_${suffix}`;
    const link = {
      name, field_type: `link(${target})`, link_mode: LinkMode.Copied as LinkMode, linked_value: null, indexed: false, quantity_ledger: false, boolean_ledger: 0 as const,
      required: false, unique: false, rounded: false, currency: "", ledger_postings: [], row_currency: null,
    };
    if (editingPhysicalDefinition) {
      setPhysicalRows((current) => [...current, { kind: "new", key: crypto.randomUUID(), column: link }]);
      setPhysicalDirty(true);
    } else {
      setStaged((prev) => [...prev, link]);
    }
    return name;
  }

  function changeNewGroupType(value: string) {
    setNewGroupType(value);
    setNewCurrency("");
    setNewPerRow(null);
    setNewIndexed(false);
    setNewUnique(false);
  }

  function changeNewFromLink(value: string) {
    setNewFromLink(value);
    setNewFromSource("");
  }

  function columnTypeLabel(type: string): string {
    if (type === "link") return tr("td-fk-link");
    if (isLinkedValueType(type)) return tr("builder-from-type");
    return type;
  }

  function changeNewType(value: string) {
    setNewType(value);
    setNewGroupType("");
    if (value !== "link") setNewLinkTarget("");
    if (!isLinkedValueType(value)) {
      setNewFromLink("");
      setNewFromSource("");
    }
    setNewCurrency("");
    setNewPerRow(null);
    setNewIndexed(false);
    setNewUnique(false);
    setNewQuantityLedger(false);
    setNewBooleanLedger(0);
    setNewRequired(false);
    setNewRounded(false);
  }

  function currentDesign(request: number) {
    const active = useWorkspace.getState();
    return !!session?.isCurrent() && request === loadRequest.current && active.schemaRevision === ws.schemaRevision
      && (profileSettings ? active.selectedProfile === ws.selectedProfile : sameDesignSelection(ws, active));
  }

  function renameTable() {
    const name = newTableName.trim();
    if (busy || reviewingRename || switchingTable || !canManageTables || !canAdjustDefinition || !name || name === table) return;
    const request = loadRequest.current;
    void prepareRename(async active => {
      const current = () => active() && currentDesign(request);
      setReviewingRename(true);
      try {
        if (await reviewRename(name, current) && current()) await applyDefinition("rename");
      } finally {
        setReviewingRename(false);
      }
    });
  }

  async function reviewRename(name: string, current: () => boolean) {
    if (!session) return false;
    if (!hasValidTableNameSyntax(name)) { setError(tr("msg-invalid-or-reserved-table-name")); return false; }
    const discarded = losesDesignEdits(drafts, "rename") || staged.length > 0 || pendingColumn;
    return approveTableRename(profile, table, {
      getTableDeletionPlan: tablesApi.getTableDeletionPlan,
      listEnabledDocumentTemplates: documentsApi.listEnabledDocumentTemplates,
      listReportAssets: reportingApi.listReportAssets,
      getReportAsset: reportingApi.getReportAsset,
      catalog: () => session.tableCatalog(profile === "global" ? undefined : profile).fetch({ force: true }),
      profiles: async () => (await session.profileTree.fetch({ force: true })).profiles?.map((item) => item.name) ?? [],
    }, current, discarded, () => setError(tr("design-rename-table-populated-hint")), ({ scripts, reports, templates, incomplete }) => {
      const references = [
        [tr("td-scripts"), scripts],
        [tr("accounting-tab-reports"), reports],
        [tr("nav-document-templates"), templates],
      ] as const;
      const warnings = references.flatMap(([label, names]) => names.length
        ? [`${label} (${names.length}) · ${names.slice(0, 5).join(", ")}${names.length > 5 ? "…" : ""}`] : []);
      return confirm({
        title: tr("design-rename-table-title"),
        description: tr("design-confirm-rename", { table: `${profile}.${table}`, name }),
        children: <div className="space-y-2 break-words text-sm">
          {warnings.length > 0 && <p>{tr("design-rename-references")}</p>}
          {warnings.map((line) => <p key={line}>{line}</p>)}
          {incomplete && <p>{tr("design-rename-incomplete")}</p>}
          {discarded && <p>{tr("design-reload-discards", { table })}</p>}
        </div>,
        confirmLabel: tr("design-rename-table-button"),
        destructive: true,
      });
    });
  }

  function revertDraft(section: string, reset: () => void) {
    if (busy || switchingTable) return;
    return designAction({
      title: tr("gui-discard-unsaved-changes"),
      description: tr("design-discard-section", { table: table || profile, section }),
      confirmLabel: tr("common-discard"),
      destructive: true,
    }, reset);
  }

  function changeLedgerEditor(column: DetailColumn | null) {
    const change = () => {
      setUnresolvedPostings([]);
      setLedgerEditor(column ? { columnId: column.column_id, postings: column.ledger_postings } : null);
    };
    if (!ledgerDirty) { change(); return; }
    const previous = columns.find((candidate) => candidate.column_id === ledgerEditor?.columnId);
    void revertDraft(`${tr("design-ledger-postings")} · ${previous?.name ?? unresolvedPostings[0]?.source}`, change);
  }

  function changeTab(value: string) {
    if (!profileSettings && !canManageTables && !(value === "data-entry" && canSetDataEntry)) return;
    if (value === visibleTab || busy || switchingTable) return;
    // Parent-owned edits survive tab changes. Mounted editors and the physical draft do not.
    const losingDraft = !!designSections.current?.querySelector("[data-dirty='true']")
      || (visibleTab === "physical" && (physicalDirty || !!newName.trim()));
    void designAction(losingDraft ? {
      title: tr("gui-discard-unsaved-changes"),
      description: tr("design-leave-section", { table: table || profile }),
      confirmLabel: tr("common-discard"),
      destructive: true,
    } : null, () => {
      if (losingDraft) discardUnsavedChanges(true);
      if (visibleTab === "physical") {
        resetPhysicalDefinition();
        setNewName("");
      }
      setTab(value);
      if (value === "history") loadHistory();
    });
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
    if (!removed || busy) return;
    const remaining = staged.filter((column, columnIndex) => columnIndex !== index && projectionLinkFromColumn(column) !== removed.name);
    const names = staged.filter((column) => !remaining.includes(column)).map((column) => column.name);
    void designAction(discardColumns(names), () => {
      if (removed.name === newFromLink) { setNewFromLink(""); setNewFromSource(""); }
      setStaged(remaining);
    });
  }

  const guardSchema = useGuardedAction(session, auth.permissions, profile, table, tableRevision, tab, busy,
    switchingTable, featureTable, hasData, columns, physicalRows, staged, stagedOwner, stagedUnique, stagedRequired,
    groups, stagedTableIndexes, ledgerEditor, pendingLedger, columnPolicy, modules.configuration, modules.loading, modules.error);

  function schemaReview(confirmLabel: string, description: string, destructive = false): ConfirmRequest {
    return { title: `${profile}.${table}`, description, confirmLabel, destructive, tone: destructive ? "danger" : "warning" };
  }

  async function changeSchema(review: ConfirmRequest | null, save: () => Promise<void>) {
    if (busy || switchingTable || !featuresLoaded) return;
    const request = loadRequest.current;
    await guardSchema(review, async () => {
      if (request !== loadRequest.current || (session && !session.isCurrent())) return;
      await save();
    });
  }

  async function applyDefinition(operation: "add" | "remove" | "rename") {
    if (operation === "add" && (modules.loading || modules.error || staged.some((column) => !moduleAllowsFieldType(modules.configuration, String(column.field_type ?? ""))))) {
      setError(modules.error || tr("modules-type-unavailable")); return;
    }
    const rawRemovals = operation === "remove" ? columns.filter((c) => c.selected_for_removal).map((c) => Number(c.column_id)) : [];
    const plan = columnRemovalPlan(columns, rawRemovals);
    if (!plan) {
      setError(tr("msg-selected-column-for-removal-no-longer-exists-reload-and"));
      return;
    }
    const removals = plan.ids;
    const effectiveNewName = newTableName.trim();
    const isRename = operation === "rename" && !!effectiveNewName && effectiveNewName !== table;
    const stagedColumns = operation === "add" ? staged : [];
    const noLedger = pushWithoutLedger(stagedColumns);
    if (noLedger) { setError(tr("builder-push-pick-ledger", { name: noLedger })); return; }
    if (stagedColumns.length === 0 && removals.length === 0 && !isRename) {
      setError(tr("msg-stage-an-addition-removal-or-table-rename-first"));
      return;
    }
    const projectionRemoval = operation === "remove" && removals.every((id) => isVirtualLinkedValue(columns.find((column) => Number(column.column_id) === id)));
    if (operation === "add" ? !canAddColumns : !(canReplaceDefinition && (!hasData || projectionRemoval))) {
      setError(tr("msg-system-tables-cannot-be-modified"));
      return;
    }
    if (hasData && ((!projectionRemoval && removals.length > 0) || isRename)) {
      setError(tr("msg-a-table-containing-rows-is-append-only-removals-and-ren"));
      return;
    }
    let review: ConfirmRequest | null = null;
    if (removals.length) {
      review = schemaReview(tr("design-remove-columns-button"), tr("impact-remove", {
        count: removals.length, columns: plan.selected.join(", "),
      }), true);
      if (plan.dependent.length) {
        review.children = <p className="break-words text-sm">{tr("impact-dependent", { columns: plan.dependent.join(", ") })}</p>;
      }
    } else if (hasData && stagedColumns.length) {
      review = schemaReview(tr("td-add-columns-button", { count: stagedColumns.length }),
        tr("impact-append", { columns: stagedColumns.map((column) => column.name).join(", ") }));
    }
    await changeSchema(review, async () => {
      setBusy(true);
      try {
        const nonnegative_ledger_columns = nonnegativeLedgerColumns(stagedColumns);
        const indexes = stagedColumns.filter((c) => c.indexed).map((c) => c.name);
        const addColumns = stagedColumns.map((c) => c.linked_value ? { name: c.name, linked_value: c.linked_value, required: c.required } : { name: c.name, field_type: c.field_type, link_mode: c.link_mode, link_conditions: c.link_conditions, quantity_ledger: c.quantity_ledger, boolean_ledger: c.boolean_ledger, currency: c.currency, row_currency: c.row_currency ?? undefined, ledger_postings: c.ledger_postings?.length ? c.ledger_postings : undefined, required: c.required, unique: c.unique, rounding: c.rounded ? 1 : 0 });
        if (removals.length > 0 || isRename) {
          const res: any = await tablesApi.putTableDefinition({ profile_name: profile, table_name: table, remove_column_ids: removals, add_columns: addColumns, nonnegative_ledger_columns, add_indexes: indexes, generated_aliases: [], expected_table_revision: tableRevision, new_table_name: isRename ? effectiveNewName : table });
          if (res.success) {
            schemaChanged();
            if (operation === "add") setStaged([]);
            setOk(res.sql || tr("ui-structural-changes-applied"));
            if (isRename && effectiveNewName) ws.setSelectedTable(effectiveNewName, profile);
            load();
          } else setError(res.sql || (res.message ? translateError(res.message) : tr("ui-the-structural-change-was-refused")));
        } else {
          const res: any = await tablesApi.addTableColumns({ profile_name: profile, table_name: table, columns: addColumns, nonnegative_ledger_columns, indexes, generated_aliases: [] });
          if (res.success) {
            schemaChanged();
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
    });
  }

  function resetPhysicalDefinition() {
    setPhysicalRows(physicalOriginal);
    setPhysicalDirty(false);
  }

  function changePhysicalDefinition(rows: PhysicalEntry[]) {
    const update = () => {
      setPhysicalRows(rows);
      setPhysicalDirty(rows.length !== physicalOriginal.length || rows.some((row, index) => row.key !== physicalOriginal[index]?.key));
    };
    const removed = physicalRows.filter((row) => row.kind === "new" && !rows.some((entry) => entry.key === row.key));
    if (removed.length) void designAction(discardColumns(removed.map((row) => row.column.name)), update);
    else update();
  }

  async function savePhysicalDefinition() {
    if (busy || !canManageTables || !canReplaceDefinition || hasData || !physicalDirty) return;
    const additions = physicalRows.filter((row) => row.kind === "new");
    const noLedger = pushWithoutLedger(additions.map((row) => row.column as NewPhysicalColumn));
    if (noLedger) { setError(tr("builder-push-pick-ledger", { name: noLedger })); return; }
    if (additions.length > 0 && (!canAddColumns || modules.loading || modules.error
      || additions.some((row) => !moduleAllowsFieldType(modules.configuration, row.column.linked_value ? "from" : row.column.field_type)))) {
      setError(modules.error || tr("modules-type-unavailable"));
      return;
    }
    const removed = columns.filter((column) => !column.system && !column.child_reference
      && !physicalRetainedIds.has(physicalRoot(column, columns).column_id));
    const review = schemaReview(tr("physical-save"), tr("impact-structure", {
      columns: physicalRows.map((row) => row.column.name).join(", ") || tr("grants-none"),
    }), removed.length > 0);
    if (removed.length) {
      review.children = <p className="break-words text-sm">{tr("impact-remove", {
        count: removed.length, columns: removed.map((column) => column.name).join(", "),
      })}</p>;
    }
    await changeSchema(review, async () => {
      setBusy(true);
      setError("");
      setOk("");
      try {
        const response = await tablesApi.putTableDefinition({
          profile_name: profile, table_name: table, new_table_name: table,
          expected_table_revision: tableRevision, remove_column_ids: [], add_columns: [],
          add_indexes: additions.filter((row) => row.column.indexed).map((row) => row.column.name),
          nonnegative_ledger_columns: nonnegativeLedgerColumns(additions.map((row) => row.column)),
          generated_aliases: [], replacement: physicalReplacement(physicalRows),
        });
        if (!response.success) {
          setError(response.message ? translateError(response.message) : tr("ui-the-structural-change-was-refused"));
          return;
        }
        schemaChanged();
        setPhysicalDirty(false);
        setOk(tr("physical-saved"));
        await load();
      } catch (error) {
        setError(error instanceof Error && error.message === "physical-invalid-identity"
          ? tr("physical-invalid-identity") : translateError(error));
      } finally {
        setBusy(false);
      }
    });
  }

  function moveColumn(id: string, delta: number) {
    setStagedColumnOrder((current) => {
      const idx = current.indexOf(id);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= current.length || !samePresentationScope(id, current[target])) return current;
      const ordered = [...current];
      [ordered[idx], ordered[target]] = [ordered[target], ordered[idx]];
      return ordered;
    });
  }

  function samePresentationScope(from: string, to: string) {
    return columns.find((column) => column.column_id === from)?.profile_scoped
      === columns.find((column) => column.column_id === to)?.profile_scoped;
  }

  function resetPresentation() {
    setStagedAliases(Object.fromEntries(columns.map((column) => [column.column_id, column.name])));
    setStagedColumnOrder(columns.map((column) => column.column_id));
    setError("");
  }

  function reviewReload(action: string, subject: string, write: () => Promise<void>, saving?: "presentation" | { aliasColumn: string }) {
    if (busy || switchingTable) return;
    const request = loadRequest.current;
    return designAction(losesDesignEdits(drafts, saving) ? {
      title: `${action} · ${subject}`,
      description: tr("design-reload-discards", { table }),
      confirmLabel: action,
      destructive: true,
    } : null, () => { if (currentDesign(request)) return write(); });
  }

  async function savePresentation() {
    if (!canPresentColumns) return;
    if (presentationColumns.length !== columns.length) return;
    const invalidAlias = columns.some((column) => column.renameable && !hasValidColumnDisplayNameBoundary(stagedAliases[column.column_id] ?? column.name));
    if (invalidAlias) {
      setError(tr("msg-the-alias-is-empty-too-long-or-contains-unsupported-cha"));
      return;
    }
    await reviewReload(tr("common-save"), tr("td-tab-presentation"), writePresentation, "presentation");
  }

  async function writePresentation() {
    setBusy(true);
    setError("");
    try {
      const res: any = await tablesApi.setColumnPresentation({
        profile_name: presentationProfile,
        table_name: table,
        columns: presentationColumns.map((column) => ({
          column_id: Number(column.column_id),
          alias: column.renameable ? stagedAliases[column.column_id] ?? column.name : column.name,
        })),
        expected_table_revision: tableRevision,
      });
      if (res.success) {
        schemaChanged();
        setOk(tr("msg-saved"));
        await load("reset");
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

  async function saveLedgerRule(column: string, allowed: boolean) {
    if (busy || switchingTable || !canManageTables || !columnPolicy || pendingLedger !== column) return;
    const request = loadRequest.current;
    const review = schemaReview(tr("impact-save-rule"),
      tr(allowed ? "impact-negative-allow" : "impact-negative-deny", { column }));
    await changeSchema(review, async () => {
      setBusy(true);
      setError("");
      setOk("");
      try {
        const result = await tablesApi.tablePolicy(profile, table, { kind: "negative_balance", column, allowed, expected: tableRevision });
        if (request !== loadRequest.current) return;
        setPendingLedger(null);
        if (result.kind === "blocked") {
          setBalanceBlockers({ column, records: result.records, more: result.more });
          return;
        }
        setColumnPolicy(result);
        setTableRevision(result.revision);
        setOk(tr("msg-saved"));
        schemaChanged();
      } catch (e) {
        if (request === loadRequest.current) setError(translateError(e));
      } finally {
        if (request === loadRequest.current) setBusy(false);
      }
    });
  }

  async function openBalanceBlocker(id: string) {
    const request = loadRequest.current;
    if (!canOpenRecord(profile, table, id)) {
      setError(tr("msg-cannot-open-the-selected-record"));
      return;
    }
    const leave = async () => await confirmDiscardUnsavedChanges() && request === loadRequest.current;
    if (await openInProfile(profile, () => ws.openExactRecord(profile, table, id), leave)) navigate("/record?view=form");
  }

  async function saveOwner() {
    if (busy || switchingTable || !canManageTables || !canReplaceDefinition || ownerLink === stagedOwner) return;
    const request = loadRequest.current;
    const review = schemaReview(tr("impact-save-owner"), tr("impact-owner", {
      before: ownerLink ?? tr("table-references-only"), after: stagedOwner ?? tr("table-references-only"),
    }));
    review.children = <p className="text-sm">{tr("table-owner-hint")}</p>;
    await changeSchema(review, async () => {
      setBusy(true);
      setError("");
      setOk("");
      try {
        const result = await tablesApi.tablePolicy(profile, table, { kind: "owner", column: stagedOwner, expected: tableRevision });
        if (result.kind !== "policy") throw new Error(tr("ledger-reload-settings"));
        const revision = result.revision;
        schemaChanged();
        if (request !== loadRequest.current) return;
        setOwnerLink(stagedOwner);
        setTableRevision(revision);
        setOk(tr("msg-saved"));
      } catch (error) {
        if (request === loadRequest.current) setError(translateError(error));
      } finally {
        if (request === loadRequest.current) setBusy(false);
      }
    });
  }

  async function saveRowDisplayColumns() {
    if (!canSetRowDisplay) return;
    setBusy(true);
    setError("");
    try {
      const res: any = await tablesApi.setRowDisplayColumns({
        profile_name: profile,
        table_name: table,
        row_display_columns: stagedRowDisplayColumns,
        expected_table_revision: tableRevision,
      });
      if (res.success) {
        schemaChanged();
        const savedColumns: string[] = res.row_display_columns ?? res.rowDisplayColumns ?? stagedRowDisplayColumns;
        setRowDisplayColumns(savedColumns);
        setStagedRowDisplayColumns(savedColumns);
        setTableRevision(res.table_revision ?? res.tableRevision ?? tableRevision);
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

  async function saveGroups() {
    if (!canSetIndexes) return;
    if (!groupsDirty || groups.some((group) => group.columns.length < 2)) return;
    const groupNames = (items: UniqueGroup[]) => items.map((group) => group.columns.join(" + ")).join(", ") || tr("grants-none");
    const review = schemaReview(tr("impact-save-rule"), tr("impact-groups", {
      before: groupNames(savedGroups), after: groupNames(groups),
    }));
    await changeSchema(review, async () => {
      setBusy(true);
      setError("");
      try {
        const res = await tablesApi.setTableUniqueGroups({
          profile_name: profile, table_name: table, unique_groups: groups, expected_table_revision: tableRevision,
        });
        schemaChanged();
        setGroups(res.unique_groups);
        setSavedGroups(res.unique_groups);
        setTableRevision(res.table_revision);
        setOk(tr("unique-groups-saved"));
      } catch (error) {
        setError(translateError(error));
      } finally {
        setBusy(false);
      }
    });
  }

  async function saveTableIndexes() {
    if (!canSetIndexes) return;
    if (!indexesDirty) return;
    const review = schemaReview(tr("impact-save-indexes"), tr("impact-indexes", {
      before: tableIndexes.join(", ") || tr("grants-none"), after: stagedTableIndexes.join(", ") || tr("grants-none"),
    }));
    await changeSchema(review, async () => {
      setBusy(true);
      setError("");
      try {
        const res: any = await tablesApi.setTableIndexes({
          profile_name: profile,
          table_name: table,
          indexes: stagedTableIndexes,
          expected_table_revision: tableRevision,
        });
        if (res.success) {
          schemaChanged();
          const savedIndexes: string[] = res.indexes ?? stagedTableIndexes;
          setTableIndexes(savedIndexes);
          setStagedTableIndexes(savedIndexes);
          setTableRevision(res.table_revision ?? res.tableRevision ?? tableRevision);
          setOk(tr("gui-table-indexes-saved"));
        } else setError(tr("gui-table-indexes-save-refused"));
      } catch (e: any) {
        setError(translateError(e));
      } finally {
        setBusy(false);
      }
    });
  }

  async function saveColumnUnique(column: DetailColumn) {
    if (!canSetIndexes || column.child_reference) return;
    const unique = stagedUnique[column.column_id] ?? column.unique;
    if (unique === column.unique) return;
    const review = schemaReview(tr("impact-save-rule"),
      tr(unique ? "impact-unique" : "impact-duplicates", { column: column.name }));
    await changeSchema(review, async () => {
      setBusy(true);
      setError("");
      try {
        const res: any = await tablesApi.setColumnUnique({
          profile_name: profile,
          table_name: table,
          column_id: Number(column.column_id),
          unique,
          expected_table_revision: tableRevision,
        });
        if (res.success) {
          schemaChanged();
          const savedUnique = !!res.unique;
          setColumns((current) => current.map((candidate) => candidate.column_id === column.column_id
            ? { ...candidate, unique: savedUnique }
            : candidate));
          setStagedUnique((current) => ({ ...current, [column.column_id]: savedUnique }));
          setTableRevision(res.table_revision ?? res.tableRevision ?? tableRevision);
          setOk(tr("gui-column-unique-saved", { column: column.name }));
        } else setError(tr("gui-column-unique-save-refused"));
      } catch (e: any) {
        setError(translateError(e));
      } finally {
        setBusy(false);
      }
    });
  }

  async function saveColumnRequired(column: DetailColumn) {
    if (!canRequireColumns || column.child_reference) return;
    const required = stagedRequired[column.column_id] ?? column.required;
    if (required === column.required) return;
    const review = schemaReview(tr("impact-save-rule"),
      tr(required ? "impact-required" : "impact-optional", { column: column.name }));
    await changeSchema(review, async () => {
      setBusy(true);
      setError("");
      try {
        const res: any = await tablesApi.setColumnRequired({
          profile_name: profile,
          table_name: table,
          column_id: Number(column.column_id),
          required,
          expected_table_revision: tableRevision,
        });
        if (res.success) {
          schemaChanged();
          const savedRequired = !!res.required;
          setColumns((current) => current.map((candidate) => candidate.column_id === column.column_id
            ? { ...candidate, required: savedRequired }
            : candidate));
          setStagedRequired((current) => ({ ...current, [column.column_id]: savedRequired }));
          setTableRevision(res.table_revision ?? res.tableRevision ?? tableRevision);
          setOk(tr("gui-column-required-saved", { column: column.name }));
        } else setError(tr("gui-column-required-save-refused"));
      } catch (e: any) {
        setError(translateError(e));
      } finally {
        setBusy(false);
      }
    });
  }

  async function saveColumnLedgerPostings(column: DetailColumn) {
    if (busy || unresolvedPostings.length || !canReplaceDefinition || column.child_reference || ledgerEditor?.columnId !== column.column_id) return;
    const draft = ledgerEditor.postings;
    const affectedTables = new Set<string>(hasData ? [table] : []);
    for (const posting of [...column.ledger_postings, ...draft]) {
      const target = existingLedgerLinks.find((link) => link.name === posting.link_column)?.target;
      if (target && tablesWithRows.has(target)) affectedTables.add(target);
    }
    const request = loadRequest.current;
    const review = schemaReview(tr("impact-save-postings"),
      tr("impact-postings", { column: column.name, count: draft.length }), affectedTables.size > 0);
    if (affectedTables.size) {
      review.children = <p className="text-sm">{tr("design-ledger-postings-repost-confirm", {
        tables: [...affectedTables].join(", "), table,
      })}</p>;
    }
    await changeSchema(review, async () => {
      setBusy(true);
      try {
        setError("");
        const res = await tablesApi.setColumnLedgerPostings({
          profile_name: profile,
          table_name: table,
          column_id: Number(column.column_id),
          ledger_postings: draft,
          expected_table_revision: tableRevision,
        });
        schemaChanged();
        if (request !== loadRequest.current) return;
        setColumns((current) => current.map((candidate) => candidate.column_id === column.column_id
          ? { ...candidate, ledger_postings: draft }
          : candidate));
        setLedgerEditor(null);
        setTableRevision(res.table_revision ?? res.tableRevision ?? tableRevision);
        setOk(tr("design-ledger-postings-saved", { column: column.name, count: Number(res.reposted_rows ?? res.repostedRows ?? 0) }));
      } catch (e: any) {
        if (request === loadRequest.current) setError(translateError(e));
      } finally {
        if (request === loadRequest.current) setBusy(false);
      }
    });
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
    canDropOn?: (id: string) => boolean,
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
    preview.classList.add("bg-background", "shadow-xl", "ring-2", "ring-ring");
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
      target = id && rect && id !== columnId && (!canDropOn || canDropOn(id)) ? { id, after: pointer.clientY > rect.top + rect.height / 2 } : null;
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
    if (!canAliasOptions || col.child_reference) return;
    const aliases = col.option_value_aliases.map((option) => ({
      value: option.value,
      alias: (stagedOptionAliases[col.column_id]?.[option.value] ?? option.alias).trim(),
    }));
    if (aliases.some((option) => !option.alias)) {
      setError(tr("option-alias-empty"));
      return;
    }
    await reviewReload(tr("save-option-aliases"), col.name, () => writeOptionAliases(col, aliases), { aliasColumn: col.column_id });
  }

  async function writeOptionAliases(col: DetailColumn, aliases: DetailColumn["option_value_aliases"]) {
    setBusy(true);
    setError("");
    try {
      const res: any = await tablesApi.setColumnOptionAliases({
        profile_name: profile,
        table_name: table,
        column_id: Number(col.column_id),
        aliases,
        expected_table_revision: tableRevision,
      });
      if (res.success) {
        schemaChanged();
        setOk(tr("option-aliases-saved"));
        await load("reset");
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
    await reviewReload(tr(hiddenFromForms ? "td-hide-from-forms" : "td-show-in-forms"), col.name, () => writeFormVisibility(col, hiddenFromForms));
  }

  async function writeFormVisibility(col: DetailColumn, hiddenFromForms: boolean) {
    const request = loadRequest.current;
    setBusy(true);
    setError("");
    try {
      const res: any = await tablesApi.setColumnFormVisibility({
        profile_name: presentationProfile,
        table_name: table,
        column_id: Number(col.column_id),
        hidden_from_forms: hiddenFromForms,
        expected_table_revision: tableRevision,
      });
      if (!finishVisibilitySave(res.success, () => currentDesign(request), schemaChanged)) return;
      if (res.success) {
        setOk(tr("msg-saved"));
        await load("reset");
      } else {
        setError(res.message ? translateError(res.message) : tr("ui-the-visibility-change-was-refused"));
      }
    } catch (e: any) {
      if (currentDesign(request)) setError(translateError(e));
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
    if (!currentDeletionPlan || currentDeletionPlan.blockers.length) return;
    const request = deletionPlanRequest.current;
    const reviewedRevision = currentDeletionPlan.tableRevision;
    setBusy(true);
    async function reloadDeletionPlan() {
      if (deletionPlanRequest.current !== request) return;
      setDeletionPlan(null);
      setDeleteConfirmation("");
      try {
        const plan = await tablesApi.getTableDeletionPlan(profile, table);
        if (deletionPlanRequest.current === request) setDeletionPlan({ key: deletionPlanKey, plan });
      } catch (error) {
        if (deletionPlanRequest.current === request) setError(translateError(error));
      }
    }
    try {
      const res = await tablesApi.deleteTable(profile, table, reviewedRevision);
      if (res.success) {
        schemaChanged();
        setOk(tr("dynamic-table-table-deleted", { table: table }));
        ws.setSelectedTable("", "");
      } else {
        setError(res.message ? translateError(res.message) : tr("ui-the-delete-was-refused"));
        await reloadDeletionPlan();
      }
    } catch (e: any) {
      setError(translateError(e));
      await reloadDeletionPlan();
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
      const res: any = await workspaceApi.deleteProfile(profile);
      if (res.success) {
        const deletedProfile = profile;
        // The person chooses where to go on. Another profile is never picked for them.
        // Cleared before the profiles are read again, so the deleted one is not reported as missing.
        if (useWorkspace.getState().selectedProfile === deletedProfile) {
          await ws.setSelectedProfile("");
        }
        schemaChanged();
        loadRequest.current += 1;
        const remainingProfiles = ws.profiles.filter((candidate) => candidate !== deletedProfile);
        ws.setProfiles(remainingProfiles);
        setDeleteProfileConfirmation("");
        setError("");
        setOk("");
        setDeletedProfileSuccess(deletedProfile);
        void refreshProfiles().catch(() => undefined);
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
      const res: any = await workspaceApi.copyProfile({ source_profile_name: presentationProfile, target_profile_name: copyTarget, table_names: copySelectedTables });
      if (res.success) {
        schemaChanged();
        const copiedCount = Number(res.tables_copied ?? res.tablesCopied ?? copySelectedTables.length);
        const copiedScripts = Number(res.scripts_copied ?? res.scriptsCopied ?? 0);
        const responseMessage = String(res.message ?? "");
        const warnings = responseMessage.match(/\. Warnings:\s*(.+)$/s)?.[1]?.trim() ?? "";
        const success = { source: presentationProfile, target: copyTarget, count: copiedCount, scripts: copiedScripts, warnings };
        setCopySuccess(success);
        void refreshProfiles().catch(() => undefined);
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
      const response: any = await workspaceApi.exportProfileBlueprint({ profile_name: presentationProfile, table_names: tableNames });
      const json = String(response.blueprint_json ?? response.blueprintJson ?? "");
      if (!json) throw new Error(tr("blueprint-empty-response"));
      const path = await save({
        defaultPath: `${presentationProfile}${tableNames.length > 0 ? `-${tableNames[0]}` : ""}.kompress-profile.json`,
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

  async function importAllBlueprint(updatedKeep?: BlueprintTableRef[]) {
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
          || table.global !== !!blueprintSource.blueprint.tables[Number(index)]?.global));
      if (renamed) throw new Error(tr("blueprint-import-renamed", { table: renamed[1].name }));
      if (updatedKeep || !blueprintPlan || !reviewedBlueprintPlan || !canImportBlueprint) {
        if (!updatedKeep) setBlueprintPlan(null);
        const payload = { target_profile_name: target, blueprint_json: JSON.stringify(blueprintSource.blueprint), keep_existing_tables: updatedKeep ?? blueprintKeepExisting };
        const plan = await workspaceApi.planProfileBlueprintImport(payload);
        setBlueprintPlan({ session, schemaRevision: ws.schemaRevision, filePath: blueprintSource.filePath, payload, plan });
        return;
      }
      const response = await workspaceApi.importProfileBlueprint({ ...blueprintPlan.payload, expected_plan_sha256: reviewedBlueprintPlan.plan_sha256 });
      if (!response.success) throw new Error(response.message || tr("blueprint-conflicts"));
      schemaChanged();
      invalidateModuleConfiguration();
      setBlueprintImportSuccess(true);
      setBlueprintImportSuccessOpen(true);
      setBlueprintSource({ ...blueprintSource, target });
      void refreshProfiles().catch(() => undefined);
    } catch (error: any) {
      setBlueprintPlan(null);
      setBlueprintImportError(blueprintErrorMessage(error));
    } finally {
      if (updatedKeep) setBlueprintKeepExisting(updatedKeep);
      setBlueprintImporting(false);
      setBusy(false);
    }
  }

  async function keepExistingBlueprintTable(table: BlueprintTableRef) {
    if (busy || blueprintImportSuccess) return;
    if (!await confirm({
      title: tr("blueprint-plan-keep-title", { table: table.name }),
      description: tr("blueprint-plan-keep-description"),
      confirmLabel: tr("blueprint-plan-keep-confirm"),
      destructive: true,
    })) return;
    const keepExisting = blueprintKeepExisting.some((item) => item.name === table.name && item.global === table.global)
      ? blueprintKeepExisting : [...blueprintKeepExisting, table];
    await importAllBlueprint(keepExisting);
  }

  function changeBlueprintTarget(value: string) {
    setBlueprintTarget(value);
    setBlueprintPlan(null);
    setBlueprintKeepExisting([]);
    setBlueprintImportError("");
    setBlueprintImportSuccess(false);
  }

  async function chooseBlueprint(attachTo?: BlueprintSource) {
    if (busy) return;
    setBusy(true);
    try {
      await workspaceApi.logBlueprintImportStage("opening-picker");
      const filter = tr(attachTo ? "blueprint-add-connections" : "blueprint-file-filter");
      const selected = await open({ multiple: false, filters: [{ name: filter, extensions: ["json"] }] });
      if (!selected || Array.isArray(selected)) {
        await workspaceApi.logBlueprintImportStage("cancelled");
        return;
      }
      setBlueprintPlan(null);
      await workspaceApi.logBlueprintImportStage("reading-file");
      const filePath = attachTo?.filePath ?? selected;
      const chosenConnections = attachTo ? selected : undefined;
      const loaded = await workspaceApi.readBlueprint(filePath, chosenConnections);
      await workspaceApi.logBlueprintImportStage("rendering-preview");
      setBlueprintKeepExisting([]);
      setBlueprintSource({ ...attachTo, blueprint: loaded.blueprint, filePath, connectionsPath: loaded.connectionsPath ?? chosenConnections, target: blueprintTarget, returnTo: location.pathname + location.search });
      setBlueprintImportError("");
      setBlueprintImportSuccess(false);
    } catch (error: any) {
      await workspaceApi.logBlueprintImportStage("failed");
      setBlueprintImportError(blueprintErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function removeConnections(source: BlueprintSource) {
    const profile = { ...source.blueprint.profile };
    delete profile.table_connections;
    setBlueprintSource({ ...source, connectionsPath: undefined, blueprint: { ...source.blueprint, profile } });
    changeBlueprintTarget(blueprintTarget);
  }

  const addColumnEditor = (
              <Card hidden={!canAddColumns}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-1.5">{tr("builder-add-column-heading")}<Hint id="design-add-column-description" args={{ table }} /></CardTitle>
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
                          <Label>{tr("link-mode")}</Label>
                          <Select value={String(newLinkMode)} onValueChange={(value) => setNewLinkMode(linkModeFromSelect(value))}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="0">{tr("link-mode-lookup")}</SelectItem>
                              <SelectItem value="1">{tr("link-mode-copied")}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      {isLinkedValueType(newType) && (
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
                      {isLinkedValueType(newType) && (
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
                          <Label>{tr("link-mode")}</Label>
                          <Select value={String(newFromMode)} onValueChange={(value) => { const mode = linkModeFromSelect(value); setNewFromMode(mode); if (mode !== LinkMode.Copied) setNewFromOverridable(false); }}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="0">{tr("linked-value-mode-lookup")}</SelectItem>
                              <SelectItem value="1">{tr("linked-value-mode-copied")}</SelectItem>
                            </SelectContent>
                          </Select>
                          {newFromMode === LinkMode.Copied && (
                            <Label className="flex items-start gap-2 text-sm">
                              <Checkbox checked={newFromOverridable} onCheckedChange={(checked) => setNewFromOverridable(!!checked)} />
                              <span>{tr("linked-value-overridable")}</span>
                            </Label>
                          )}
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
                    {isLinkedValueType(newType) && (
                      <div className="rounded-lg border border-ring bg-primary-surface text-primary-surface-foreground px-4 py-3">
                        <p className="flex items-center gap-1.5 text-sm font-medium">{tr("builder-from-summary")}<Hint id="builder-from-hint" /></p>
                        {newProjectionSummary && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {newProjectionSummary}
                        </p>}
                      </div>
                    )}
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
                        <span className="flex items-center gap-1.5 font-medium">{tr("td-required")}<Hint id="td-required-hint" /></span>
                      </span>
                    </Label>
                    {newCanBeUnique && (
                      <Label className="flex items-start gap-2 text-sm">
                        <Checkbox
                          checked={newUnique}
                          onCheckedChange={(checked) => setNewUnique(!!checked)}
                        />
                        <span>
                          <span className="flex items-center gap-1.5 font-medium">{tr("td-unique")}<Hint id="td-unique-hint" /></span>
                        </span>
                      </Label>
                    )}
                    {!isLinkedValueType(newType) && <LedgerRoleField disabled={newPush}
                      allowNegative={newAllowNegative} onAllowNegativeChange={setNewAllowNegative}
                      keeps={newQuantityLedger} onKeepsChange={setNewQuantityLedger} booleanLedger={newBooleanLedger} onBooleanLedgerChange={setNewBooleanLedger}
                      canKeepBoolean={!isGlobalTable && !!(newTypeMeta.allows_boolean_ledger ?? newTypeMeta.allowsBooleanLedger)}
                      canKeep={!isGlobalTable && (newTypeMeta.allows_quantity_ledger ?? newTypeMeta.allowsQuantityLedger) !== false} />}
                    {!isGlobalTable && POSTABLE_TYPES.has(newConcreteType.trim().toLowerCase()) && <LedgerPushToggle checked={newPush} onChange={setNewPush}
                      options={ledgerPushOptions({ canPost: true, sourceType: newConcreteType.trim().toLowerCase(),
                        currency: newCurrency.trim().toUpperCase(), links: availableFromLinks, targetTables: ledgerTargetTables })}
                      sourceType={newConcreteType.trim().toLowerCase()} disabled={newQuantityLedger || !!newBooleanLedger} dates={formRequiredDates} />}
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
                              checked={newIndexed || newIsUnique}
                              disabled={!!newTypeMeta.compound || newIsUnique || isLinkedValueType(newType)}
                              onCheckedChange={(checked) => setNewIndexed(!!checked)}
                            />
                            {tr("td-col-indexed")}
                          </Label>
                        )}
                        {isLinkedValueType(newType) && (
                          <Badge variant="secondary" className="font-normal">
                            {tr("column-flag-read-only")}
                          </Badge>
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

  const blueprintContents = blueprintSource && <BlueprintContents
    source={blueprintSource}
    target={blueprintTarget}
    catalog={blueprintCatalog?.target === blueprintTarget ? blueprintCatalog.tables : undefined}
    busy={busy || blueprintCatalogLoading || !blueprintTarget.trim()}
    tableStatuses={blueprintTableStatuses}
    onOpenTable={(index) => {
      void (async () => {
        const target = blueprintTarget.trim();
        // The builder adds a table to the selected profile or to a new one. An existing other one needs a switch.
        const elsewhere = !blueprintSource.blueprint.tables[index]?.global && ws.profiles.includes(target) && !inActiveProfile(target, ws.selectedProfile);
        if (elsewhere ? !await switchProfile(target, confirmDiscardUnsavedChanges) : !await confirmDiscardUnsavedChanges()) return;
        navigate("/create-table", { state: {
          blueprintSource: { ...blueprintSource, target: blueprintTarget },
          blueprintTableIndex: index,
        } });
      })();
    }}
  />;

  return (
    <PageLayout data-dirty={designSelectionDirty ? "true" : undefined}>
      <PageHeader
        title={tr(profileSettings ? "nav-profile-settings" : "nav-design")}
        hint={profileSettings ? "profile-settings-description" : undefined}
        descriptionClassName={profileSettings || !table ? uiText.help : "flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm text-muted-foreground"}
        description={
          profileSettings ? undefined : table ? (
            <>
              <span>{tr("msg-designing")}</span>
              <span className="break-all font-medium text-foreground">{displayedTable?.table ?? table}</span>
              <span>{tr("gui-in")}</span>
              <span className="break-all font-medium text-foreground">{displayedTable?.profile ?? profile}</span>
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
      {unresolvedPostings.length > 0 && !switchingTable && (
        <FeedbackAlert tone="warning" descriptionClassName="space-y-2">
          <p>{tr("design-ledger-repair", { table })}</p>
          <ul className="list-disc break-words pl-5">
            {unresolvedPostings.map(({ source, target, posting }, index) => <li key={index}>
              {posting ? [source, posting.link_column, target, posting.target_column].filter(Boolean).join(" → ")
                : tr("design-ledger-clear-draft", { column: source })}
              {posting?.date_column && ` · ${tr("builder-posting-date")} ${posting.date_column}`}
              {posting?.direction === 1 && ` · ${tr("builder-posting-subtract")}`}
            </li>)}
          </ul>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void designAction({
            title: tr("design-ledger-discard-unavailable", { count: unresolvedPostings.length }),
            description: tr("design-ledger-discard-detail", { table }),
            confirmLabel: tr("common-discard"), destructive: true,
          }, () => setUnresolvedPostings([]))}>
            {tr("design-ledger-discard-unavailable", { count: unresolvedPostings.length })}
          </Button>
        </FeedbackAlert>
      )}
      {!profileSettings && table && featuresLoaded && !hasSettings && (<FeedbackAlert tone="info">{tr("design-no-catalog-settings")}</FeedbackAlert>
      )}
      {table && isSystemTable && (
        <FeedbackAlert tone="info" icon={false} descriptionClassName="flex gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            {tr("gui-system-table-structural-writes-are-refused-by-the-serve")}
          </FeedbackAlert>
      )}

      <div ref={designSections} className="contents" inert={switchingTable}>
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
            label: <>{tr("td-tab-presentation")}{table && canPresentColumns && <Hint id="gui-presentation-draft-hint" />}</>,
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
            value: "danger",
            label: tr("gui-danger-zone"),
            icon: <Trash2 />,
            hidden: !profileSettings && !canDeleteTable,
            disabled: !profileSettings && !canManageTables,
            className: "px-2.5 text-destructive-text data-[state=active]:text-primary-foreground",
          },
        ]}
      >

        {!profileSettings && canConfigureSingleEntry && <TabsContent value="single-entry">
          {singleEntryTable && (!busy || switchingTable) && <SingleEntryWorkflowEditor key={`${singleEntryTable.profile}/${singleEntryTable.table}/${singleEntryTable.id}`} profile={singleEntryTable.profile} tableId={singleEntryTable.id} columns={formExistingColumns} />}
        </TabsContent>}

        {profileSettings && <TabsContent value="modules">
          <ModuleSettings scope={moduleScope(profile)} onSaved={() => { schemaChanged(); void load(); }} />
        </TabsContent>}

        {!profileSettings && (
        <TabsContent value="data-entry" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {tr("settings-carry-rules")}
                <Hint id="settings-data-entry-description" />
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {displayedTable ? (
                <CarryEditor
                  key={`${displayedTable.profile}/${displayedTable.table}`}
                  profile={displayedTable.profile}
                  table={displayedTable.table}
                  tableRevision={tableRevision}
                  onSaved={(revision, expectedRevision) => {
                    schemaChanged();
                    if (revision !== null) setTableRevision((current) => current === expectedRevision ? revision : current);
                    setOk(tr("msg-saved"));
                  }}
                  onCancel={() => setOk("")}
                />
              ) : <p className={uiText.help}>{tr("design-select-table-for-section")}</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {tr("qr-config-section-title")}
              </CardTitle>
              <CardDescription>{tr("qr-config-section-description")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {displayedTable ? (
                <QrInputConfigEditor
                  key={`${displayedTable.profile}/${displayedTable.table}`}
                  profile={displayedTable.profile}
                  table={displayedTable.table}
                  tableRevision={tableRevision}
                  canEdit={canManage(auth.permissions, STRUCT_TABLE)}
                  onSaved={(revision, expectedRevision) => {
                    schemaChanged();
                    setTableRevision((current) => current === expectedRevision ? revision : current);
                    setOk(tr("msg-saved"));
                  }}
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
                    {!hasData && <Hint id="design-rename-table-description" />}
                  </CardTitle>
                  {hasData && <CardDescription>{tr("design-rename-table-populated-hint")}</CardDescription>}
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="new-table-name">{tr("design-new-table-name")}</Label>
                    <Input
                      id="new-table-name"
                      value={newTableName}
                      onChange={(e) => setNewTableName(e.target.value)}
                      disabled={busy || reviewingRename || !canAdjustDefinition}
                    />
                  </div>
                  <div className="flex justify-end border-t pt-3">
                    <Button
                      variant="outline"
                      disabled={busy || reviewingRename || !canAdjustDefinition || !newTableName.trim() || newTableName.trim() === table}
                      onClick={renameTable}
                    >
                      <Save />
                      {busy || reviewingRename ? tr("msg-applying") : tr("design-rename-table-button")}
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
                <CardTitle className="flex items-center gap-1.5">{tr("blueprint-export-table", { table })}<Hint id="blueprint-no-data-hint" /></CardTitle>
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
                  <CardTitle className="flex items-center gap-1.5">{tr("gui-table-indexes-title")}<Hint id="gui-table-indexes-hint" /></CardTitle>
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
                            disabled={busy || !canSetIndexes || automatic || !!column.linked_value || !!column.child_reference}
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
                        onClick={() => revertDraft(tr("settings-indexes"), () => setStagedTableIndexes(tableIndexes))}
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
              {canReplaceDefinition && !switchingTable && (ownerChoices.length > 0 || ownerLink !== null) && (
                <Card>
                  <CardContent className="space-y-3 pt-6">
                    <OwnerLinkField links={ownerChoices} value={stagedOwner} onChange={setStagedOwner} disabled={busy || !canManageTables} />
                    <div className="flex justify-end">
                      <Button disabled={busy || !canManageTables || ownerLink === stagedOwner} onClick={saveOwner}>
                        <Save />{tr("common-save")}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
              {canManageTables && !switchingTable && columnPolicy && columns.some((col) => col.quantity_ledger) && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{tr("ledger-balance-rules")}</CardTitle>
                    <CardDescription>{tr("ledger-balance-help")}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {columns.filter((col) => col.quantity_ledger).map((col) => {
                      const editing = pendingLedger === col.name;
                      const allowed = !columnPolicy.restricted.includes(col.name);
                      return <div key={col.column_id} className="flex flex-wrap items-center gap-3">
                        <Label className="flex flex-1 items-center gap-3 text-sm">
                          <span className="w-40 break-words font-semibold">{col.name}</span>
                          <Checkbox checked={editing ? !allowed : allowed}
                            disabled={busy || (pendingLedger !== null && !editing)}
                            onCheckedChange={() => {
                              setBalanceBlockers(null);
                              setPendingLedger(editing ? null : col.name);
                            }} />
                          {tr("ledger-allow-negative")}
                        </Label>
                        {editing && <>
                          <Button type="button" size="sm" variant="outline" disabled={busy}
                            onClick={() => setPendingLedger(null)}>{tr("common-cancel")}</Button>
                          <Button type="button" size="sm" disabled={busy}
                            onClick={() => saveLedgerRule(col.name, !allowed)}><Save />{tr("common-save")}</Button>
                        </>}
                      </div>;
                    })}
                    {balanceBlockers && <div role="alert" className="space-y-2 rounded-md border p-3 text-sm">
                      <p>{tr("ledger-negative-records", { column: balanceBlockers.column })}</p>
                      <div className="flex max-h-48 flex-wrap gap-2 overflow-auto">
                        {balanceBlockers.records.map((id) => <Button key={id} type="button" size="sm" variant="outline"
                          disabled={busy} onClick={() => openBalanceBlocker(id)}>{table} #{id}</Button>)}
                      </div>
                      {balanceBlockers.more && <p>{tr("ledger-negative-more")}</p>}
                    </div>}
                  </CardContent>
                </Card>
              )}
              <Card hidden={!canReplaceDefinition}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{tr("gui-existing-columns")}</CardTitle>
                  <CardDescription>{columnCountsLabel}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {columns.map((col) => {
                    const flags = flagsFor(col);
                    if (col.name === ownerLink) flags.push(tr("table-owner-link"));
                    const sourceType = col.field_type.trim().toLowerCase();
                    // The editor opens on a column that posts, or that has a linked ledger it could post into.
                    const canPost = !isGlobalTable && !col.child_reference && POSTABLE_TYPES.has(sourceType)
                      && !col.quantity_ledger && !col.boolean_ledger && !col.linked_value
                      && (col.ledger_postings.length > 0 || ledgerPushOptions({ canPost: true, sourceType, currency: col.currency.trim().toUpperCase(),
                        links: existingLedgerLinks, targetTables: ledgerTargetTables }).some((option) => option.link !== null));
                    const postsTo = col.ledger_postings.map((posting) => {
                      const target = existingLedgerLinks.find((link) => link.name === posting.link_column)?.target ?? posting.link_column;
                      const sign = posting.direction === 1 ? "− " : "";
                      return `${sign}${target} → ${posting.target_column}${posting.date_column ? ` (${posting.date_column})` : ""}`;
                    });
                    const draft = ledgerEditor?.columnId === col.column_id ? ledgerEditor.postings : null;
                    const postingsChanged = draft !== null && ledgerDirty;
                    return (
                      <div
                        key={col.column_id}
                        className="flex flex-wrap items-start gap-3 rounded-lg border p-2 md:items-center"
                      >
                        <span className="min-w-0 w-full break-words font-semibold text-sm md:w-[200px]">
                          {col.name}
                        </span>
                        <span className="min-w-0 w-full break-words text-xs text-muted-foreground md:flex-1">
                          {col.child_reference ? `${col.child_reference.table_name} → ${col.child_reference.link_column}` : col.field_type}
                          {col.sql_type ? tr("dynamic-sql-type", { sql_type: col.sql_type }) : ""}
                        </span>
                        <span className="flex max-w-full flex-wrap gap-1 md:max-w-[260px]">
                          {flags.map((f) => (
                            <Badge key={f} variant="secondary" className="text-xs">{f}</Badge>
                          ))}
                          {col.required && (
                            <Badge variant="secondary">{tr("column-flag-required")}</Badge>
                          )}
                          {col.required_by.length > 0 && <Badge variant="secondary">{tr("column-required-by", { columns: col.required_by.join(", ") })}</Badge>}
                          {postsTo.map((ledger) => (
                            <Badge key={ledger} variant="secondary" className="text-xs">{tr("design-ledger-posts-to", { ledger })}</Badge>
                          ))}
                        </span>
                        <Label className="flex items-center gap-2 text-xs shrink-0">
                          <Checkbox
                            checked={col.selected_for_removal}
                            disabled={col.name === ownerLink || !col.removable || !canReplaceDefinition || (hasData && !isVirtualLinkedValue(col))}
                            onCheckedChange={() => {
                              setColumns((prev) => prev.map((c) => c.column_id === col.column_id
                                ? { ...c, selected_for_removal: !c.selected_for_removal }
                                : c));
                            }}
                          />
                          {" "}
                          {tr("common-remove")}
                        </Label>
                        {canPost && <Button type="button" size="sm" variant="outline" disabled={busy} aria-expanded={draft !== null}
                          onClick={() => changeLedgerEditor(draft === null ? col : null)}>
                          {tr("design-ledger-postings")}
                        </Button>}
                        {canPost && draft !== null && <div className="basis-full space-y-2 border-t pt-2">
                          <LedgerPushTargets column={{ ...col, ledger_postings: draft }} links={existingLedgerLinks} targetTables={ledgerTargetTables}
                            dates={existingRequiredDates} disabled={busy}
                            onChange={(postings) => setLedgerEditor({ columnId: col.column_id, postings })} />
                          <div className="flex justify-end gap-2">
                            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => changeLedgerEditor(null)}>
                              {tr("common-cancel")}
                            </Button>
                            <Button type="button" size="sm" disabled={busy || !!unresolvedPostings.length || !postingsChanged} onClick={() => saveColumnLedgerPostings(col)}>
                              {tr("common-save")}
                            </Button>
                          </div>
                        </div>}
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
                      disabled={busy || !canReplaceDefinition || !columns.some((column) => column.selected_for_removal)
                        || (hasData && columns.some((column) => column.selected_for_removal && !isVirtualLinkedValue(column)))}
                      onClick={() => void applyDefinition("remove")}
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
                  profile={profile} table={table} revision={tableRevision} disabled={busy} />
              )}

              <Card hidden={!canRequireColumns}>
                <CardHeader className="pb-5">
                  <CardTitle className="flex items-center gap-1.5">{tr("gui-required-columns-title")}<Hint id="gui-required-columns-hint" /></CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {columns.filter((column) => !column.system).map((column) => {
                    const locked = !!column.child_reference || !column.linked_value && (column.generated || !!column.generated_from);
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

              {canSetIndexes && <UniqueGroups groups={groups} onChange={setGroups} busy={busy}
                candidates={uniqueCandidates.filter((column) => !column.boolean_ledger).map((column) => column.name)}
                onSave={saveGroups} dirty={groupsDirty} />}

              <Card hidden={!canSetIndexes || !uniqueCandidates.length}>
                <CardHeader className="pb-5">
                  <CardTitle className="flex items-center gap-1.5">{tr("gui-unique-columns-title")}<Hint id="gui-unique-columns-hint" /></CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {uniqueCandidates.map((column) => {
                    const unique = stagedUnique[column.column_id] ?? column.unique;
                    const changed = unique !== column.unique;
                    return (
                      <div
                        key={column.column_id}
                        className="flex flex-wrap items-start gap-3 rounded-lg border p-3 sm:items-center"
                      >
                        <Label className="flex min-w-0 flex-1 items-center gap-3 text-sm">
                          <Checkbox
                            checked={unique}
                            disabled={busy || !canSetIndexes}
                            onCheckedChange={(value) => setStagedUnique((current) => ({ ...current, [column.column_id]: !!value }))}
                          />
                          <code className="min-w-0 truncate font-mono font-semibold" title={column.name}>
                            {column.name}
                          </code>
                        </Label>
                        <Button
                          size="sm"
                          disabled={busy || !canSetIndexes || !changed}
                          onClick={() => saveColumnUnique(column)}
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
              <CardTitle className="flex items-center gap-1.5">{tr("physical-title")}<Hint id="physical-description" /></CardTitle>
            </CardHeader>
            {hasData && <CardContent><FeedbackAlert tone="info">{tr("physical-has-data")}</FeedbackAlert></CardContent>}
          </Card>
          {table && (canReplaceDefinition || canAddColumns) && <fieldset disabled={busy || !canManageTables} className="min-w-0 space-y-4">
            {addColumnEditor}
            {editingPhysicalDefinition ? (
              <PhysicalDefinitionEditor rows={physicalRows} original={physicalOriginal}
                ledgerLinks={availableFromLinks} ledgerTargetTables={ledgerTargetTables} ledgerDates={formRequiredDates} onAddLink={addLinkColumn}
                disabled={busy || !canManageTables} dirty={physicalDirty}
                draggedKey={draggedColumn} dropTarget={columnDropTarget}
                onDrag={(event, key) => beginColumnDrag(event, key, (reorder) => {
                  const byKey = new Map(physicalRows.map((row) => [row.key, row]));
                  changePhysicalDefinition(reorder(physicalRows.map((row) => row.key)).map((id) => byKey.get(id)!));
                })}
                onChange={changePhysicalDefinition} onReset={() => revertDraft(tr("physical-title"), resetPhysicalDefinition)}
                onSave={() => void savePhysicalDefinition()} />
            ) : (
              <Card hidden={!canAddColumns}>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-1.5 text-base">
                    {tr("design-pending-structural-changes", { count: staged.length })}
                    <Hint id="design-pending-structural-description" />
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {staged.map((column, index) => (
                    <div key={index} data-reorder-column={String(index)}
                      className={`relative flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 ${draggedColumn === String(index) ? "opacity-50" : ""}`}>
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
                      ? `${column.linked_value.link_column} → ${column.linked_value.source_column}${column.linked_value.overridable ? ` · ${tr("column-flag-overridable")}` : ""}`
                      : column.field_type}
                      </span>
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
                      {(column.pushes || !!column.ledger_postings?.length) && <LedgerPushTargets column={column} links={availableFromLinks} targetTables={ledgerTargetTables}
                        onAddLink={addLinkColumn} dates={formRequiredDates} disabled={busy}
                        onChange={(postings) => setStaged((current) => current.map((entry, position) => position === index ? { ...entry, ledger_postings: postings } : entry))} />}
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
                    onPointerDown={(event) => beginColumnDrag(event, col.column_id, setStagedColumnOrder, (id) => samePresentationScope(col.column_id, id))}
                  >
                    <GripVertical />
                  </Button>
                  <span className="min-w-0 w-full break-words font-semibold text-sm md:w-[160px]">
                    {col.name}
                  </span>
                  <div className="min-w-0 w-full break-words text-xs text-muted-foreground md:w-[130px]">
                    {col.child_reference ? `${tr("column-flag-child-reference")} · ${col.child_reference.table_name} → ${col.child_reference.link_column}`
                      : col.linked_value ? `${tr("builder-from-type")} · ${tr(linkedValueModeLabelKey(col.linked_value.mode))}${col.linked_value.overridable ? ` · ${tr("column-flag-overridable")}` : ""}` : `${col.field_type}${col.field_type.startsWith("link(") ? ` · ${tr(linkModeLabelKey(col.link_mode))}` : ""}`}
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
                      disabled={busy || idx === 0 || presentationColumns[idx - 1].profile_scoped !== col.profile_scoped}
                      onClick={() => moveColumn(col.column_id, -1)}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={busy || idx === presentationColumns.length - 1 || presentationColumns[idx + 1].profile_scoped !== col.profile_scoped}
                      onClick={() => moveColumn(col.column_id, 1)}
                    >
                      <ArrowDown />
                    </Button>
                  </div>
                  {canAliasOptions && !col.child_reference && col.option_value_aliases.length > 0 && (
                    <div className="w-full space-y-2 border-t pt-3">
                      <div>
                        <p className="flex items-center gap-1.5 text-sm font-medium">{tr("option-value-aliases")}<Hint id="option-value-aliases-description" /></p>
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
                  <Button variant="outline" disabled={busy || !presentationDirty} onClick={() => revertDraft(tr("td-tab-presentation"), resetPresentation)}>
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
                        onClick={() => revertDraft(tr("td-row-display-columns"), () => setStagedRowDisplayColumns(rowDisplayColumns))}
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
                <Hint id={["blueprint-export-description", "blueprint-no-data-hint"]} />
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={busy} onClick={() => void exportBlueprint([])}>
                  <Download />
                  {tr("blueprint-export-profile")}
                </Button>

              </div>
              {blueprintExportError && (<ErrorAlert>{blueprintExportError}</ErrorAlert>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <Upload className="h-4 w-4 text-primary-text" />
                {tr("blueprint-import-title")}
                <Hint id={["blueprint-review-description", !!blueprintSource && !blueprintImportSuccess && (reviewedBlueprintPlan ? "blueprint-plan-no-rows" : "blueprint-plan-review-hint")]} />
              </CardTitle>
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
                  <div className="flex flex-wrap gap-2">
                    <Input
                      id="blueprint-target"
                      className="min-w-40 flex-1"
                      value={blueprintTarget}
                      onChange={(event) => changeBlueprintTarget(event.target.value)}
                      placeholder={tr("gui-target-profile-name")}
                      disabled={busy}
                    />
                    <Select value={blueprintTarget === "global" || availableProfiles.includes(blueprintTarget) ? blueprintTarget : ""} onValueChange={changeBlueprintTarget} disabled={busy}>
                      <SelectTrigger className="w-auto" aria-label={tr("copy-choose-destination")}>
                        <SelectValue placeholder={tr("copy-choose-destination")} />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from(new Set([...availableProfiles, "global"])).sort().map((candidate) => <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
              {blueprintSource?.filePath && (
                <div className="space-y-1" role="status">
                  <p className="break-all text-sm font-medium">{blueprintSource.filePath.split(/[\\/]/).pop()}</p>
                  <p className={`${uiText.help} break-all`}>{blueprintSource.filePath}</p>
                  {!blueprintImportSuccess && blueprintSource.blueprint.modules?.includes("connect_tables") && (
                    blueprintSource.connectionsPath ? <div className="flex flex-wrap items-center gap-2">
                      <span className="break-all">{blueprintSource.connectionsPath} ({blueprintSource.blueprint.profile.table_connections.length})</span>
                      <Button variant="outline" disabled={busy} onClick={() => removeConnections(blueprintSource)}>{tr("common-remove")}</Button>
                    </div> : !blueprintSource.blueprint.profile?.table_connections && <div>
                      <p className={uiText.help}>{tr("blueprint-optional-connections")}</p>
                      <Button variant="outline" disabled={busy} onClick={() => void chooseBlueprint(blueprintSource)}>{tr("blueprint-add-connections")}</Button>
                    </div>
                  )}
                </div>
              )}
              {blueprintSource && (reviewedBlueprintPlan ? <fieldset disabled={blueprintImporting} aria-busy={blueprintImporting} className="min-w-0">
                <BlueprintImportPlan actions={reviewedBlueprintPlan.actions} blueprint={blueprintSource.blueprint}
                  copySuggestions={reviewedBlueprintPlan.copy_suggestions} target={blueprintTarget.trim()} canImport={canImportBlueprint}
                  onKeepExisting={(table) => { void keepExistingBlueprintTable(table); }}>
                  {blueprintContents}
                </BlueprintImportPlan>
              </fieldset> : blueprintContents)}
              {blueprintSource && <div className="space-y-2">
                <Button disabled={!!blueprintImportDisabledReason}
                  aria-describedby={blueprintImportDisabledReason ? "blueprint-import-disabled-reason" : undefined}
                  onClick={() => void importAllBlueprint()}>
                  <Upload />
                  {tr(blueprintImporting ? "blueprint-importing-all" : canImportBlueprint ? "blueprint-apply-reviewed" : "blueprint-review-import")}
                </Button>
                {blueprintImportDisabledReason && <p id="blueprint-import-disabled-reason" role="status" className={uiText.help}>
                  {tr(blueprintImportDisabledReason)}
                </p>}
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
                <Hint id={["copy-tables-description", "copy-no-rows-hint"]} />
              </CardTitle>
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
              </div>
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
            <Card className="border-destructive-text">
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center gap-2 text-base text-destructive-text">
                  <Trash2 className="h-4 w-4" />
                  {tr("gui-danger-zone")}
                </CardTitle>
                <CardDescription>{tr("td-delete-hint")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {!currentDeletionPlan && <p className="text-sm text-muted-foreground">{tr("td-delete-plan-loading")}</p>}
                {currentDeletionPlan && currentDeletionPlan.blockers.length > 0 && (
                  <div className="space-y-2">
                    <p>{tr("td-delete-blocked", { table })}</p>
                    <ul className="max-h-64 overflow-y-auto list-disc pl-5 text-sm space-y-1">
                      {currentDeletionPlan.blockers.map((blocker, index) => (
                        <li key={index}>{tr(`td-delete-blocker-${blocker.kind}`, {
                          table: blocker.profileName && blocker.profileName !== profile
                            ? tr("td-delete-qualified-table", { profile: blocker.profileName, table: blocker.table }) : blocker.table,
                          column: blocker.column,
                          message: translateSystemMessage(blocker.message),
                        })}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {currentDeletionPlan && !currentDeletionPlan.blockers.length && currentDeletionPlan.removals.length > 0 && (
                  <div className="space-y-2">
                    <p>{tr("td-delete-removes", { table })}</p>
                    <ul className="max-h-64 overflow-y-auto list-disc pl-5 text-sm space-y-1 break-words">
                      {(["script", "validationRule"] as const).map((kind) => {
                        const removals = currentDeletionPlan.removals.filter((removal) => removal.kind === kind);
                        return removals.length > 0 && <li key={kind}>{tr(`td-delete-removals-${kind}`, {
                          columns: removals.map((removal) => kind === "script" && removal.description
                            ? `${removal.column} (${removal.description})` : removal.column).join(", "),
                        })}</li>;
                      })}
                    </ul>
                  </div>
                )}
                {currentDeletionPlan && !currentDeletionPlan.blockers.length && <div className="space-y-1.5">
                  <Label htmlFor="delete-table-confirmation">
                    {tr("dynamic-type-table-to-confirm-deletion", { table: normalizedDeleteTarget })}
                  </Label>
                  <code className="block rounded-md border bg-muted px-3 py-2 text-sm font-semibold select-all max-sm:break-all">
                    {normalizedDeleteTarget}
                  </code>
                </div>}
                <div className="flex flex-wrap gap-2">
                  {currentDeletionPlan && !currentDeletionPlan.blockers.length && <Input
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
                  />}
                  <Button
                    variant="destructive"
                    disabled={busy || !currentDeletionPlan || !!currentDeletionPlan.blockers.length || !normalizedDeleteTarget || normalizedDeleteConfirmation !== normalizedDeleteTarget || !canDeleteTable}
                    onClick={doDelete}
                  >
                    {busy ? tr("msg-deleting") : tr("msg-delete-this-table")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
          {profileSettings && profile && profile !== "global" && (
            <Card className="border-destructive-text">
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center gap-2 text-base text-destructive-text">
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
                  <code className="block rounded-md border bg-muted px-3 py-2 text-sm font-semibold select-all max-sm:break-all">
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

        <TabsContent value="history" className="space-y-3">
          <RefreshButton loading={historyLoading} disabled={!profile} onRefresh={loadHistory} />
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
      </div>
      <MessageDialog open={blueprintImportSuccessOpen} onOpenChange={(open) => {
        setBlueprintImportSuccessOpen(open);
        if (!open) {
          setBlueprintSource(null);
          setBlueprintTarget("");
          setBlueprintPlan(null);
          setBlueprintKeepExisting([]);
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
          if (open || !copySuccess) return;
          setCopySuccess(null);
          if (copySuccess.source !== profile || copySuccess.target !== copyTarget) return;
          setCopyDestination("");
          setCopyNewTarget("");
          setCopySelectedTables([]);
          setCopyTargetTables([]);
          setCopyTargetLoading(false);
          setCopyError("");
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
            <Alert className="border-warning-text bg-warning-surface text-warning-surface-foreground">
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
      const res: any = await tablesApi.getColumnHistory(profile, table || undefined);
      const entries: any[] = res.entries ?? res ?? [];
      setHistory(entries.filter((e: any) => !table || (e.table_name ?? e.tableName) === table));
    } catch (e: any) { setError(translateError(e)); } finally { setHistoryLoading(false); }
  }
}
