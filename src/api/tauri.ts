import type { ScriptEnforcement } from "@/shared/utils/protocolEnums";
export { ScriptEnforcement, parseScriptEnforcement } from "@/shared/utils/protocolEnums";

/** Mirrors `komp_app::field_info::FieldOriginKind`. */
export type ColumnOriginKind =
  | "link_lookup" | "link_copied" | "linked_value" | "script_strict" | "script_overridable"
  | "child_reference" | "ledger" | "fx" | "read_only" | "plain";

/** Mirrors `komp_app::field_info::FieldFilterCategory`. */
export type ColumnFilterCategory = "editable" | "links" | "formulas" | "system";

/** Mirrors `komp_app::field_info::FieldEditability`. */
export type ColumnEditability = "editable" | "auto_editable" | "read_only" | "locked";

/** Mirrors `komp_app::field_info::ColumnLinkMode`. */
export type ColumnLinkMode = "lookup" | "copied";

/** Mirrors `common::script_operations::AggregateOperation`. */
export type ColumnAggregateOperation = "sum" | "min" | "max" | "count" | "count_distinct" | "any" | "all" | "count_rows" | "exists";

/** Mirrors `common::script_operations::LedgerEffectOperation`. */
export type ColumnLedgerEffectOperation = "add" | "sub" | "boolean" | "enum";

/** Mirrors `komp_app::field_info::SourceScriptInfo`. */
export type SourceScriptInfo = {
  table: string;
  column: string;
  script: string;
  readable_formula: string;
  formula_preview: string;
  description: string;
};

/** Mirrors `komp_app::field_info::LedgerSourceInfo`. */
export type LedgerSourceInfo = {
  operation: ColumnLedgerEffectOperation;
  table: string;
  column: string;
  link_column: string;
  date_column?: string | null;
  source_script?: SourceScriptInfo | null;
};

/** Mirrors `komp_app::field_info::LedgerTargetInfo`. */
export type LedgerTargetInfo = {
  operation: ColumnLedgerEffectOperation;
  target_table: string;
  target_column: string;
  link_column: string;
  date_column?: string | null;
};

/** Mirrors `komp_app::field_info::ScriptInputKind`. */
export type ScriptInputKind =
  | { kind: "this_row"; column: string; source_script: SourceScriptInfo | null; source_ledger?: LedgerSourceInfo[] }
  | { kind: "linked_column"; link_column: string; target_table: string; column: string; source_script: SourceScriptInfo | null; source_ledger?: LedgerSourceInfo[] }
  | { kind: "related_aggregate"; operation: ColumnAggregateOperation; via_table: string; column: string | null }
  | { kind: "quantity_effect"; operation: ColumnLedgerEffectOperation; target_table: string; column: string };

/** Mirrors `komp_app::field_info::LinkedValueSource`. */
export type LinkedValueSource = {
  link_column: string;
  source_column: string;
  source_table: string | null;
  mode: ColumnLinkMode | null;
  source_script: SourceScriptInfo | null;
};

/** Mirrors `komp_app::field_info::ChildReferenceInfo`. */
export type ChildReferenceInfo = { profile: string; table: string; link_column: string };

/** Mirrors `komp_app::field_info::ColumnScriptInfo`. */
export type ColumnScriptInfo = {
  id: number;
  script: string;
  readable_formula: string;
  formula_preview: string;
  description: string;
  client_evaluable: boolean;
  overridable: boolean;
  inputs: ScriptInputKind[];
};

/** Mirrors `komp_app::field_info::ColumnValidationRules`. */
export type ColumnValidationRules = {
  required: boolean;
  required_by: string[];
  locked: boolean;
  min_length: number | null;
  max_length: number | null;
  has_pattern: boolean;
  pattern_description: string | null;
  allowed_values: string[];
  mask_pattern: string | null;
  external_validation: boolean;
};

/** Mirrors `komp_app::field_info::ColumnCarryRule`. */
export type ColumnCarryRule =
  | { rule: "copy"; source_column: string | null }
  | { rule: "increment"; source_column: string | null }
  | { rule: "sticky" }
  | { rule: "today" }
  | { rule: "clear" };

/** Mirrors `komp_app::field_info::BooleanLedgerOperator`. */
export type ColumnBooleanLedgerOperator = "any" | "all";

/** Mirrors `komp_app::field_info::ColumnInfo`: everything the record form and grid show about one column. */
export type ColumnInfo = {
  name: string;
  declared_type: string;
  storage_type: string | null;
  origin: ColumnOriginKind;
  filter_category: ColumnFilterCategory;
  editability: ColumnEditability;
  link_target: string | null;
  link_mode: ColumnLinkMode | null;
  link_display_script: SourceScriptInfo | null;
  coupled_linked_columns: string[];
  linked_value: LinkedValueSource | null;
  script: ColumnScriptInfo | null;
  used_by: string[];
  child_reference: ChildReferenceInfo | null;
  unique: boolean;
  rounded: boolean;
  quantity_ledger: boolean;
  boolean_ledger: ColumnBooleanLedgerOperator | null;
  ledger_sources?: LedgerSourceInfo[];
  ledger_targets?: LedgerTargetInfo[];
  fixed_currency: string | null;
  conversion_inputs: string[];
  validation: ColumnValidationRules | null;
  carry: ColumnCarryRule | null;
};

export type ScriptOverrideWarning = {
  column: string;
  expected_value: string;
  actual_value: string;
  overridden_at: string;
};

import type { CarryAccounts } from "@/modules/accounting/lib/carryAccounts";
import { applyKeybindingSettings } from "@/shared/keybindings/keybindingSettings";
import type { GuideSurface } from "@/shared/keybindings/keybindings";
import { eshopApi } from "@/modules/eshop/api";
import { einvoicingApi } from "@/modules/einvoicing/api";
import { legalArchiveApi } from "@/modules/legal_archive/api";
import * as singleEntry from "@/modules/accounting/lib/singleEntryAccounting";
import { salesApi } from "@/modules/sales/api";
import { parseAccountReview, parseTransactionResolution, type ResolutionGroup, parseBankMatch, parseBankSavedBinding, parseBankWorkspace, parseBankPreview, parseBankDetail, parseBankSuggestions, parseBankReconciliation, type BankBinding, type BankAllocation, type DuplicateDecision, type SourceKind } from "@/modules/bank_reconciliation/bankReconciliation";
import type { CompanyDirectory, CompanySuggestion, CompanySearch, CompanySelection } from "@/records/lib/companies";
import type { InventoryWorkspace, InventoryPool, InventoryPoolRequest, InventoryRequest, InventoryPreview, InventoryApplied, InventoryPosition, InventoryTime, InventoryLocationRequest } from "@/modules/inventory_valuation/inventory";
import { beginRequest, advanceGeneration, currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { ConnectionErrorCode, createOutageMonitor, grpcErrorCode, isReadCommand, retryReadCommand } from "@/connection_management/recovery";
import { useAuth } from "@/stores/app";
import type { SaveOperation } from "@/records/lib/saveOperation";
import type { ReferenceContext, ReferenceCompletion } from "@/scripts/lib/steelReferences";
import type * as Reports from "@/reporting/lib/contracts";
import { parseFinancialReport, parseFinancialReportPage, parseSavedFinancialReport, type FinancialReportRequest } from "@/modules/accounting/lib/financialReports";
import type { CarryDefaultChange, CarryRuleKind, CarryRules, CarryScope, CarryTransfer, EffectiveCarryRules } from "@/tables/lib/carryMappings";
import type { TableCreationDraft } from "@/tables/lib/blueprintDraft";
import { parseModuleConfiguration, type ModuleScope, type ModuleDataAccessUpdate } from "@/modules/shared/modules";
import { parsePostingTemplateApplied, parsePostingTemplateDescription, parsePostingTemplatePreview, type PostingTemplateRequest } from "@/modules/accounting/lib/postingTemplates";
import type { ConversionPreviewRequest, ConversionPreviewResult } from "@/modules/exchange_rates/currencyConversion";
import { parsePricingSetup, parsePricingPreview, parsePricingHistory, parseCreatedPricingTables, parsePricingCatalog, type PricingChoice, type PricingBindingConversion, type CreatePricingTables } from "@/modules/pricing/lib/pricing";
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import type { SettingsPatch, SettingsResponse } from "@/diagnostics/settings/config";
import type {
  AccountingPeriod, AccountingStatus, CarryForward, JournalPageQuery, JournalSummary,
  PeriodBalance, PeriodDenominationBalance, ProfileApproval, TrialBalance, UnbalancedJournal,
} from "@/modules/accounting/lib/accounting";

export type TableDeletionRemovalKind = "script" | "validationRule";
export type TableDeletionBlockerKind = "hasRows" | "rowHistory" | "incomingLink" | "linkedValueSource" | "scriptReads" | "ledgerPosting" | "carriedTable" | "module";
export interface TableDeletionPlan {
  tableRevision: number;
  removals: { kind: TableDeletionRemovalKind; column: string; description: string }[];
  blockers: { kind: TableDeletionBlockerKind; profileName: string; table: string; column: string; message: string }[];
}

export type TextTemplateTag = {
  from: number;
  to: number;
  kind: "field" | "open" | "close";
  path: string;
  relative: string;
  link: { table: string; column: string } | null;
};
export type TextTemplateOutline = {
  tags: TextTemplateTag[];
  fields: string[];
  problem: { from: number; to: number; message: string } | null;
};
export type TextTemplatePreviewSegment = {
  text: string;
  field: { path: string; from: number; to: number; missing: boolean } | null;
};

export type TextPdfLayout = {
  font_size_pt: number;
  paper: "a4" | "letter";
  orientation: "portrait" | "landscape";
  margin_top_mm: number;
  margin_right_mm: number;
  margin_bottom_mm: number;
  margin_left_mm: number;
};

export const DEFAULT_TEXT_PDF_LAYOUT: TextPdfLayout = {
  font_size_pt: 10, paper: "a4", orientation: "portrait",
  margin_top_mm: 25, margin_right_mm: 15, margin_bottom_mm: 20, margin_left_mm: 25,
};

export type InvoiceTemplateFormat = "typst" | "text";
export type AuthSession = { user_id: string; role: string; username: string; permissions_len: number; timezone: string; phone_country: string; server_id: string; requires_security_setup: boolean };
export type PgBackRestSettings = { enabled: boolean; repository_path: string; stanza: string; retention_full: number };
export type LoginReply = { kind: "authenticated"; session: AuthSession } | { kind: "second_factor" };
export const authRecoveryEvent = "komp-ac:auth-recovery";
export type AuthRecoveryReason = "unauthenticated" | "endpoint-changed" | "signed-out";
export type ConnectionHealth = { state: "signed_out" } | { state: "active"; failure: string | null; requires_security_setup: boolean };
export type AuthRecoveryDetail = { reason: AuthRecoveryReason; session?: AuthSession | null };
const recoveryExcludedCommands = new Set(["login", "ssh_login", "ssh_register_key", "ssh_remove_key", "register", "restore_session", "recover_session", "complete_second_factor", "cancel_second_factor", "totp_begin", "totp_confirm", "totp_disable", "totp_regenerate", "totp_recover_codes", "save_security_settings", "verify_sensitive_action", "ssh_verify", "change_password"]);
let unauthenticatedRecovery: Promise<AuthSession | null> | null = null;
let unauthenticatedRecoveryGeneration = -1;

export const connectionOutage = createOutageMonitor({
  probe: () => tauriInvoke<AuthSession | null>("reconnect_session").then(Boolean),
  isActive: () => useAuth.getState().authenticated && !isSwitching(),
});

function isUnauthenticated(error: unknown): boolean {
  return grpcErrorCode(error) === ConnectionErrorCode.Unauthenticated;
}

function requestAuthRecovery(detail: AuthRecoveryDetail) {
  window.dispatchEvent(new CustomEvent<AuthRecoveryDetail>(authRecoveryEvent, { detail }));
}

function recoverAfterUnauthenticated(): Promise<AuthSession | null> {
  const generation = currentGeneration();
  if (unauthenticatedRecovery && unauthenticatedRecoveryGeneration === generation) return unauthenticatedRecovery;
  unauthenticatedRecoveryGeneration = generation;
  const recovery = retryReadCommand("recover_session", () => invokeCurrent<AuthSession | null>("recover_session"), {
    checkCurrent: () => checkConnection(generation),
  })
    .then((session) => {
      if (!isCurrentGeneration(generation)) return null;
      requestAuthRecovery({ reason: "unauthenticated", session });
      return session;
    })
    .catch((error) => {
      if (isCurrentGeneration(generation) && !isSwitching()) requestAuthRecovery({ reason: "unauthenticated", session: null });
      throw error;
    })
    .finally(() => {
      if (unauthenticatedRecovery === recovery) unauthenticatedRecovery = null;
    });
  unauthenticatedRecovery = recovery;
  return recovery;
}

export async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  // Signing back in to resume keeps the waiting reads alive; a different user reloads the app.
  const resuming = connectionOutage.signInRequired() && command !== "logout";
  if (["login", "ssh_login", "logout", "register"].includes(command) && !resuming) advanceGeneration();
  const generation = currentGeneration();
  const execute = () => invokeCurrent<T>(command, args);
  const holds = isReadCommand(command) && !recoveryExcludedCommands.has(command) && command !== "security_settings";
  return retryReadCommand(command, async () => {
    try {
      return await execute();
    } catch (error) {
      if (isUnauthenticated(error) && !recoveryExcludedCommands.has(command)) {
        const recovery = recoverAfterUnauthenticated().catch(() => null);
        if (isReadCommand(command)) {
          const session = await recovery;
          checkConnection(generation);
          if (session) return execute();
        }
      }
      // Writes fail straight away so an outage never leaves a save hanging: the outcome
      // may be unknown, so the user decides when to redo it.
      throw error;
    }
  }, {
    checkCurrent: () => checkConnection(generation),
    hold: holds ? { active: connectionOutage.signInRequired, wait: connectionOutage.holdWhileSigningIn } : undefined,
  });
}

function checkConnection(generation: number) {
  if (!isCurrentGeneration(generation)) throw new Error("Response belongs to a previous connection");
}

async function invokeCurrent<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const request = beginRequest();
  try {
    const result = await tauriInvoke<T>(command, args);
    request.check();
    return result;
  } catch (error) {
    request.check();
    if (grpcErrorCode(error) === ConnectionErrorCode.Unavailable) connectionOutage.report();
    throw error;
  } finally { request.finish(); }
}

export function notifyEndpointChanged() {
  requestAuthRecovery({ reason: "endpoint-changed" });
}
type RecordId = string | number;
export type ResolvedTheme = { name: string; variables: Record<string, string>; dark: boolean };
/** `exact` matches a picked link's id; `display` is only what the filter shows for it. */
export type SearchField = (
  | { kind: "column"; column: string; value: string; exact: boolean }
  | { kind: "linked"; column: string; value: string }
  | { kind: "child"; table: string; column: string; value: string }
) & { display?: string };

export type SearchHit = { id: string; position?: number | string | null; [key: string]: unknown };
export type SearchResponse = { hits: SearchHit[]; total_hits?: number; totalHits?: number };
export type SearchTableResponse = { hits: SearchHit[]; total_count: number };
export type ReindexResponse = { row_count: number; affected_tables: number };
export type GeneratedColumnAlias = { generated_name: string; alias: string };
import type { LinkMode } from "@/tables/lib/linkMode";
export type LinkedValueDefinition = { link_column: string; source_column: string; mode: LinkMode };
export type ChildReferenceDefinition = { profile_name: string; table_name: string; link_column: string };
export type TableColumnDefinition = {
  name: string;
  field_type?: string;
  link_mode?: LinkMode;
  rounding?: 0 | 1;
  quantity_ledger?: boolean;
  currency?: string;
  required?: boolean;
  unique?: boolean;
  boolean_ledger?: 0 | 1 | 2;
  linked_value?: LinkedValueDefinition | null;
  row_currency?: RowCurrencyDefinition | null;
  conversion?: ConversionDefinition | null;
  ledger_postings?: LedgerPostingDefinition[];
};
export type CreateTableRequest = {
  table_name: string;
  columns: TableColumnDefinition[];
  indexes: string[];
  profile_name: string;
  row_display_columns: string[];
  accounting_currency: string;
  rate_source_id: string;
  foreign_currencies: string[];
  global: boolean;
  generated_aliases: GeneratedColumnAlias[];
};
export type CreateTableResponse = { success: boolean; sql: string };
export type InternalError = {
  reference_id: string;
  user_id: string;
  username: string;
  grpc_method: string;
  detail: string;
  occurred_at: string;
};
export type ListInternalErrorsRequest = {
  reference_id: string;
  user_id: string;
  username: string;
  grpc_method: string;
  occurred_from: string | null;
  occurred_to: string | null;
  sort: number;
  descending: boolean;
  limit: number;
  offset: number;
};
export type ListInternalErrorsResponse = { errors: InternalError[]; total_count: number };
export type ImportDateFormat = "yyyy-mm-dd" | "dd-mm-yyyy" | "yy-mm-dd" | "dd-mm-yy";
export type ImportRowOrder = { kind: "file" } | { kind: "reversed" } | { kind: "sorted"; destinationKey: string };
export type ImportLinkMatch = { kind: "id" } | { kind: "display" } | { kind: "key" } | { kind: "column"; column: string };
export type ImportMapping = { destinationKey: string; sourcePosition: number | null; defaultValue: string | null; linkMatch: ImportLinkMatch | null };
export type ImportSourceColumn = { position: number; name: string; example: string };
export type ImportDestinationColumn = {
  key: string;
  name: string;
  logicalType: string;
  currencyChoice: boolean;
  sortable: boolean;
  required: boolean;
  requiredBy: string[];
  link: boolean;
  moduleReference: boolean;
  linkTarget: string;
  linkDisplayColumns: string[];
  linkMatchColumns: string[];
  verification: boolean;
  verificationSource: string;
};
export type ImportInspection = {
  sources: ImportSourceColumn[];
  destinations: ImportDestinationColumn[];
  sourceRows: number;
};
export type ImportPreview = {
  columns: string[];
  rows: string[][];
  csvRows: number[];
  sourceRows: number;
  hiddenRows: number;
  rowsBeforeHidden: number;
  ignoredPositions: number[];
  emptyColumns: string[];
  missingRequired: string[];
  csv: string;
};
export type ImportRowReference = { profileName: string; table: string; rowId: string; label: string; column: string };
export type ImportScriptInput = { table: string; column: string; value: string; row: ImportRowReference | null; aggregate: string; aggregatedRows: number };
export type ImportProblem = { title: string; column: string | null; received: string | null; database: string | null; help: string | null; databaseRow: ImportRowReference | null; databaseSource: string | null; script: string; scriptInputs: ImportScriptInput[] };
export type ImportProgress = {
  id: string;
  tableName: string;
  totalRows: number;
  stagedRows: number;
  insertedRows: number;
  percent: number;
  elapsedSeconds: number;
  rowsPerSecond: number | null;
  remainingSeconds: number | null;
  status: "running" | "succeeded" | "failed";
  problem: ImportProblem | null;
  csvRow: number | null;
  failedData: Array<{ column: string; value: string }>;
};
const wireRecordId = (id: RecordId) => String(id);

export type FollowedCurrency = { currency: string; paired: string; clear_amounts: boolean; notice: string | null };
export type ConversionDefinition = { column: string; target_currency: string; date_column: string };
export type LedgerPostingDefinition = { link_column: string; target_column: string; date_column: string; direction?: number };
export type RowCurrencyDefinition = { column: string; fill: number; source_link_column: string; source_column: string };

export type Actor = "you" | "accounting_administrator" | "profile_administrator" | "administrator";
export type SetupStep = "accounting_dates" | "year_closing_module" | "enable_module";
export type Availability =
  | { state: "ready" }
  | { state: "needs_setup"; step: SetupStep; by: Actor }
  | { state: "no_access"; ask: Actor };
export type AccountingSectionId = "balances" | "reports" | "journal" | "opening" | "year_closing" | "periods";
export type AccountingFacts = { hasPeriod: boolean; yearClosingEnabled: boolean; canManageAccounting: boolean; canManageProfile: boolean };
export type NavFacts = { permitted: boolean; moduleEnabled: boolean | null };

export type AiProviderKind =
  | "open_ai"
  | "anthropic"
  | "gemini"
  | "open_router"
  | "ollama"
  | "lm_studio"
  | "custom_open_ai";

export type WireProtocol =
  | "open_ai_compatible"
  | "anthropic_messages"
  | "gemini_native";

export type AiProviderPreset = {
  kind: AiProviderKind;
  label: string;
  wire_protocol: WireProtocol;
  default_base_url: string;
  default_model: string;
  requires_api_key: boolean;
  supports_model_listing: boolean;
};

export type AiHelperConfig = {
  enabled: boolean;
  provider: AiProviderKind;
  base_url: string;
  model: string;
  include_admin_tools: boolean;
  max_tool_rounds: number;
};

export type AiHelperSettingsView = {
  config: AiHelperConfig;
  has_api_key: boolean;
};

export type ConnectionTestResult = {
  ok: boolean;
  message: string;
  model: string;
  latency_ms: number;
};

export type ModelInfo = {
  id: string;
  label: string;
};

export type AiHelperToolTrace = {
  name: string;
  ok: boolean;
};

export type AiHelperStreamEvent =
  | { kind: "text_delta"; delta: string }
  | { kind: "tool_started"; name: string }
  | { kind: "tool_finished"; name: string; ok: boolean }
  | { kind: "done"; reply: string; tools: AiHelperToolTrace[] }
  | { kind: "error"; message: string };

export type AiHelperStreamEnvelope = {
  request_id: string;
  event: AiHelperStreamEvent;
};

export type CarryRulesResponse = EffectiveCarryRules & { rules: CarryRules; row_version: number; can_edit_defaults: boolean };
type SavedCarryRules = { carry: CarryRulesResponse; written_row_version: number | null };

export const api = {
  customEshopEnabled: () => invoke<boolean>("custom_eshop_enabled"),
  uiGuideEnabled: () => invoke<boolean>("ui_guide_enabled"),
  accountingAvailability: (facts: AccountingFacts) => invoke<{ section: AccountingSectionId; availability: Availability }[]>("accounting_availability", { facts }),
  navAvailability: (entries: NavFacts[], canManageProfile: boolean) => invoke<Availability[]>("nav_availability", { entries, canManageProfile }),
  uiGuidePublish: (path: string, profile: string, table: string, surface: GuideSurface) => invoke<void>("ui_guide_publish", { path, profile, table, surface }),
  aiHelperPresets: () => invoke<AiProviderPreset[]>("ai_helper_presets"),
  aiHelperGetConfig: () => invoke<AiHelperSettingsView>("ai_helper_get_config"),
  aiHelperProviderKeyStatus: (provider: AiProviderKind) => invoke<boolean>("ai_helper_provider_key_status", { provider }),
  aiHelperDeleteApiKey: (provider: AiProviderKind) => invoke<void>("ai_helper_delete_api_key", { provider }),
  aiHelperSaveConfig: (config: AiHelperConfig, apiKey?: string | null, clearApiKey?: boolean) => invoke<AiHelperSettingsView>("ai_helper_save_config", { config, apiKey: apiKey ?? null, clearApiKey: clearApiKey ?? false }),
  aiHelperTestConnection: (config: AiHelperConfig, apiKeyOverride?: string | null) => invoke<ConnectionTestResult>("ai_helper_test_connection", { config, apiKeyOverride: apiKeyOverride ?? null }),
  aiHelperListModels: (config: AiHelperConfig, apiKeyOverride?: string | null) => invoke<ModelInfo[]>("ai_helper_list_models", { config, apiKeyOverride: apiKeyOverride ?? null }),
  aiHelperSendMessage: (requestId: string, message: string, language?: string | null) => invoke<void>("ai_helper_send_message", { requestId, message, language: language ?? null }),
  aiHelperCancel: (requestId?: string | null) => invoke<void>("ai_helper_cancel", { requestId: requestId ?? null }),
  aiHelperClearHistory: () => invoke<void>("ai_helper_clear_history"),
  ...salesApi(invoke),
  ...eshopApi(invoke),
  ...einvoicingApi(invoke),
  ...legalArchiveApi(invoke),
  searchCompanies: (profileName: string, directory: CompanyDirectory | undefined, query: string) => invoke<CompanySearch>("search_companies", { profileName, directory: directory ?? null, query }),
  selectCompany: (profileName: string, company: CompanySuggestion) => invoke<CompanySelection>("select_company", { profileName, source: company.key.source, id: company.key.id, preview: company.details }),
  logBlueprintImportStage: (stage: "opening-picker" | "cancelled" | "reading-file" | "rendering-preview" | "preview-rendered" | "failed") =>
    tauriInvoke<void>("log_blueprint_import_stage", { stage }).catch((error) => { console.error("Blueprint diagnostics failed", error); }),
  getEndpoint: () => invoke<string>("get_endpoint"),
  setEndpoint: (endpoint: string) => invoke<string>("set_endpoint", { endpoint }),
  testConnection: (endpoint: string) => invoke<string>("test_connection", { endpoint }),
  getServerHealth: () => invoke<any>("get_server_health"),
  startBackup: (backupType: "full" | "diff" | "incr") => invoke<any>("start_backup", { backupType }),
  startBackupCheck: () => invoke<any>("start_backup_check"),
  disablePgBackRest: () => invoke<PgBackRestSettings>("disable_pgbackrest"),
  startPgBackRestSetup: (settings: PgBackRestSettings) => invoke<any>("start_pgbackrest_setup", {
    repositoryPath: settings.repository_path, stanza: settings.stanza, retentionFull: settings.retention_full,
  }),
  startDatabaseDump: () => invoke<any>("start_database_dump"),
  getBackupOperation: (operationId: string) => invoke<any>("get_backup_operation", { operationId }),
  listServerDatabases: () => invoke<any>("list_server_databases"),
  createServerDatabase: (databaseName: string) => invoke<any>("create_server_database", { databaseName }),
  runServerDatabaseMigrations: (databaseName: string) => invoke<any>("run_server_database_migrations", { databaseName }),
  listServerDatabaseDumps: () => invoke<any[]>("list_server_database_dumps"),
  copyLocalDumpToServerDirectory: (path: string) => invoke<{ file_name: string; size_bytes: number }>("copy_local_dump_to_server_directory", { path }),
  restoreServerDatabase: (databaseName: string, dumpFileName: string) => invoke<any>("restore_server_database", { databaseName, dumpFileName }),

  login: (username: string, password: string, remember = false, deviceLabel = "Desktop") => invoke<LoginReply>("login", { username, password, remember, deviceLabel }),
  register: (p: { username: string; email: string; password: string; confirmation: string; timezone: string; phoneCountry: string }) =>
    invoke<AuthSession>("register", {
      username: p.username, email: p.email, password: p.password, confirmation: p.confirmation, timezone: p.timezone, phoneCountry: p.phoneCountry,
    }),
  logout: () => invoke<void>("logout"),
  changePassword: (current: string, replacement: string, confirmation: string) =>
    invoke<void>("change_password", { current, replacement, confirmation }),
  restoreSession: (refresh = false) => invoke<AuthSession | null>("restore_session", { refresh }),
  getAuthorization: () => invoke<any>("get_authorization"),
  listInternalErrors: (payload: ListInternalErrorsRequest) => invoke<ListInternalErrorsResponse>("list_internal_errors", { payload }),
  getInternalError: (referenceId: string) => invoke<InternalError>("get_internal_error", { referenceId }),

  listProfiles: () => invoke<string[]>("list_profiles"),
  getProfileTree: () => invoke<any>("get_profile_tree"),
  resolveConversionEvidenceTarget: (profileName: string, tableDefinitionId: string, evidenceId: string) =>
    invoke<{ profile_name: string; table_name: string; record_id: string }>("resolve_conversion_evidence_target", { profileName, tableDefinitionId, evidenceId }),
  getModuleConfiguration: (scope: ModuleScope) => invoke<unknown>("get_module_configuration", { scope }).then(parseModuleConfiguration),
  setModuleConfiguration: (scope: ModuleScope, enabledModules: string[], accountingCurrency: string, dataAccessUpdates: ModuleDataAccessUpdate[] = []) => invoke<unknown>("set_module_configuration", { scope, enabledModules, accountingCurrency, dataAccessUpdates }).then(parseModuleConfiguration),
  getTableCatalog: (profileName?: string) => invoke<any>("get_table_catalog", { profileName }),
  getTableStructure: (profileName: string, tableName: string) => invoke<any>("get_table_structure", { profileName, tableName }),
  followCurrencySource: (profileName: string, tableName: string, currencyColumn: string, linkValue: string, isAccountNumber: boolean, storedLink: string, storedCurrency: string, paired: string, fill: "Unspecified" | "Manual" | "DefaultFromSource" | "LockedToSource", currentCurrency: string, amountsHeld: boolean) => invoke<FollowedCurrency>("follow_currency_source", { profileName, tableName, currencyColumn, linkValue, isAccountNumber, storedLink, storedCurrency, paired, fill, currentCurrency, amountsHeld }),
  getProfileDetails: (profileName: string) => invoke<any>("get_profile_details", { profileName }),
  /** Columns described by `komp_app::field_info`; the structure and definitions come from `metadataProfileName` when given. */
  getTableColumnInfo: (profileName: string, tableName: string, metadataProfileName?: string) =>
    invoke<ColumnInfo[]>("get_table_column_info", { profileName, tableName, metadataProfileName }),

  getLastRecord: (profileName: string, tableName: string, navigationMode: "id" | "position") => invoke<any>("get_last_record", { profileName, tableName, navigationMode }),
  getRecord: (profileName: string, tableName: string, id: RecordId) => invoke<any>("get_record", { profileName, tableName, id: wireRecordId(id) }),
  getRecordForNavigation: (profileName: string, tableName: string, id: RecordId, navigationMode: "id" | "position") =>
    invoke<any>("get_record_for_navigation", { profileName, tableName, id: wireRecordId(id), navigationMode }),
  resolveRecordNavigationNumber: (profileName: string, tableName: string, number: RecordId) =>
    invoke<any>("resolve_record_navigation_number", { profileName, tableName, number: wireRecordId(number) }),
  getAdjacentRecord: (profileName: string, tableName: string, anchorId: RecordId, direction: number, navigationMode: "id" | "position", anchorPosition: number) =>
    invoke<any>("get_adjacent_record", { profileName, tableName, anchorId: wireRecordId(anchorId), direction, navigationMode, anchorPosition }),
  getFilteredRecord: (profileName: string, tableName: string, query: string, fields: SearchField[], offset: number) =>
    invoke<any>("get_filtered_record", { profileName, tableName, query, fields, offset }),
  countChildRecords: (profileName: string, rows: [string, string, string][]) =>
    invoke<Array<{ count?: string; error?: string }>>("count_child_records", { profileName, rows }),
  fieldValueErrors: (items: Array<{ fieldType: string; value: string }>, phoneCountry: string) =>
    invoke<Array<string | null>>("field_value_errors", { items: items.map((item) => ({ field_type: item.fieldType, value: item.value })), phoneCountry }),
  fxRuleIssue: (values: Record<string, string>) => invoke<string | null>("fx_rule_issue", { values }),
  todayWordDate: (value: string, timezone: string) => invoke<string | null>("today_word_date", { value, timezone }),
  shortDate: (profileName: string, value: string) => invoke<string | null>("short_date", { profileName, value }),
  getRecordCount: (profileName: string, tableName: string) => invoke<number>("get_record_count", { profileName, tableName }),
  getRecordAtPosition: (profileName: string, tableName: string, position: number) => invoke<any>("get_record_at_position", { profileName, tableName, position }),
  prepareRecordScriptPreview: (profileName: string, tableName: string, rowId: string | null, rowData: Record<string, string>) =>
    invoke<string>("prepare_record_script_preview", { profileName, tableName, rowId, rowData }),
  calculateRecordScriptPreview: (snapshot: string, rowData: Record<string, string>, overridden: readonly string[]) =>
    invoke<Record<string, string>>("calculate_record_script_preview", { snapshot, rowData, overridden }),
  createRecord: (profileName: string, tableName: string, data: Record<string, any>, pricingChoices: PricingChoice[] | null = null, operation: SaveOperation | null = null) => invoke<any>("create_record", { profileName, tableName, data, pricingChoices, operation }),
  updateRecord: (profileName: string, tableName: string, id: RecordId, data: Record<string, any>, expectedRevision: number, expectedAffectedProfiles: string[] | null = null, pricingChoices: PricingChoice[] | null = null) =>
    invoke<any>("update_record", { profileName, tableName, id: wireRecordId(id), data, expectedRevision, expectedAffectedProfiles, pricingChoices }),
  getPricingSetup: (profileName: string, saleTableName: string | null = null) =>
    invoke<unknown>("get_pricing_setup", { profileName, saleTableName }).then(parsePricingSetup),
  inventoryWorkspace: (profileName: string) => invoke<InventoryWorkspace>("inventory_workspace", { payload: { profile_name: profileName } }),
  inventoryRefresh: (profileName: string) => invoke<InventoryWorkspace>("inventory_refresh", { payload: { profile_name: profileName } }),
  inventoryCreatePool: (payload: InventoryPoolRequest) => invoke<InventoryPool>("inventory_create_pool", { payload }),
  inventoryAdoptLocation: (payload: InventoryLocationRequest) => invoke<InventoryPool>("inventory_adopt_location", { payload }),
  inventoryPreview: (payload: InventoryRequest) => invoke<InventoryPreview>("inventory_preview", { payload }),
  inventoryOperation: (profileName: string, operationId: string) => invoke<InventoryPreview>("inventory_get_operation", { payload: { profile_name: profileName, operation_id: operationId } }),
  inventoryApply: (profileName: string, operationId: string, fingerprint: string) => invoke<InventoryApplied>("inventory_apply", { payload: { profile_name: profileName, operation_id: operationId, fingerprint } }),
  inventoryCancel: (profileName: string, operationId: string, reason: string) => invoke<Record<string, never>>("inventory_cancel", { payload: { profile_name: profileName, operation_id: operationId, reason } }),
  inventoryPosition: (profileName: string, poolId: string, calculationId = "", cutoff: InventoryTime | null = null) => invoke<InventoryPosition>("inventory_position", { payload: { profile_name: profileName, pool_id: poolId, calculation_id: calculationId, cutoff } }),
  getPricingCatalog: (profileName: string) =>
    invoke<unknown>("get_pricing_catalog", { profileName }).then(parsePricingCatalog),
  createPricingTables: (payload: CreatePricingTables) =>
    invoke<unknown>("create_pricing_tables", { payload }).then(parseCreatedPricingTables),
  previewPricing: (profileName: string, tableName: string, data: Record<string, unknown>, recordId: string | null = null, expectedRevision: string | null = null, conversions: PricingBindingConversion[] = []) =>
    invoke<unknown>("preview_pricing", { profileName, tableName, data, recordId, expectedRevision, conversions }).then(parsePricingPreview),
  singleEntryGetWorkspace: (payload: singleEntry.WorkspaceRequest) => invoke<unknown>("single_entry_get_workspace", { payload }).then(singleEntry.parseWorkspace),
  singleEntryOpenPeriod: (payload: singleEntry.OpenPeriodRequest) => invoke<unknown>("single_entry_open_period", { payload }).then(singleEntry.parsePeriod),
  singleEntrySaveCashAccount: (payload: singleEntry.SaveCashAccountRequest) => invoke<unknown>("single_entry_save_cash_account", { payload }).then(singleEntry.parseCashAccount),
  singleEntrySaveCategory: (payload: singleEntry.SaveCategoryRequest) => invoke<unknown>("single_entry_save_category", { payload }).then(singleEntry.parseCategory),
  singleEntrySaveBookClass: (payload: singleEntry.SaveBookClassRequest) => invoke<unknown>("single_entry_save_book_class", { payload }).then(singleEntry.parseBookClass),
  singleEntrySaveFormLine: (payload: singleEntry.SaveFormLineRequest) => invoke<unknown>("single_entry_save_form_line", { payload }).then(singleEntry.parseFormLine),
  singleEntrySaveRevaluationRule: (payload: singleEntry.SaveRevaluationRuleRequest) => invoke<unknown>("single_entry_save_revaluation_rule", { payload }).then(singleEntry.parseRevaluationRule),
  singleEntryPost: (payload: singleEntry.PostRequest) => invoke<unknown>("single_entry_post", { payload }).then(singleEntry.parsePosting),
  singleEntryReverse: (payload: singleEntry.ReverseRequest) => invoke<unknown>("single_entry_reverse", { payload }).then(singleEntry.parsePosting),
  singleEntrySaveObligation: (payload: singleEntry.SaveObligationRequest) => invoke<unknown>("single_entry_save_obligation", { payload }).then(singleEntry.parseObligation),
  singleEntryRevalue: (payload: singleEntry.RevalueRequest) => invoke<unknown>("single_entry_revalue", { payload }).then(singleEntry.parsePosting),
  singleEntrySaveRegisterItem: (payload: singleEntry.SaveRegisterItemRequest) => invoke<unknown>("single_entry_save_register_item", { payload }).then(singleEntry.parseRegisterItem),
  singleEntryGetStatements: (payload: singleEntry.StatementsRequest) => invoke<unknown>("single_entry_get_statements", { payload }).then(singleEntry.parseStatements),
  singleEntryClosePeriod: (payload: singleEntry.ClosePeriodRequest) => invoke<unknown>("single_entry_close_period", { payload }).then(singleEntry.parseStatements),
  singleEntryReopenPeriod: (payload: singleEntry.ReopenPeriodRequest) => invoke<unknown>("single_entry_reopen_period", { payload }).then(singleEntry.parsePeriod),
  singleEntrySaveSettings: (payload: singleEntry.SaveSettingsRequest) => invoke<unknown>("single_entry_save_settings", { payload }).then(singleEntry.parseSettings),
  singleEntrySaveComparatives: (payload: singleEntry.SaveComparativesRequest) => invoke<unknown>("single_entry_save_comparatives", { payload }).then(singleEntry.parseComparatives),
  singleEntryGetTableWorkflow: (payload: singleEntry.TableWorkflowRequest) => invoke<unknown>("single_entry_get_table_workflow", { payload }).then(singleEntry.parseTableWorkflow),
  singleEntrySaveTableWorkflow: (payload: singleEntry.SaveTableWorkflowRequest) => invoke<unknown>("single_entry_save_table_workflow", { payload }).then(singleEntry.parseTableWorkflow),
  singleEntryUnclassified: (lines: singleEntry.PostingLine[], categories: singleEntry.Category[], currency: string) => invoke<string>("single_entry_unclassified", { lines, categories, currency }),
  decimalParse: (value: string) => invoke<{ value: string; is_zero: boolean }>("decimal_parse", { value }),
  moneySum: (currency: string, amounts: string[]) => invoke<string>("money_sum", { currency, amounts }),
  moneyMinimum: (currency: string, left: string, right: string) => invoke<string>("money_minimum", { currency, left, right }),
  singleEntryExecuteBatch: (payload: singleEntry.ExecuteBatchRequest) => invoke<unknown>("single_entry_execute_batch", { payload }).then(singleEntry.parseExecuteBatchResponse),
  singleEntryGetBookSummary: (payload: singleEntry.StatementsRequest) => invoke<unknown>("single_entry_get_book_summary", { payload }).then(singleEntry.parseBookSummary),
  singleEntryGetClosingChecklist: (payload: singleEntry.StatementsRequest) => invoke<unknown>("single_entry_get_closing_checklist", { payload }).then(singleEntry.parseClosingChecklist),
  singleEntrySaveInventoryCount: (payload: singleEntry.SaveInventoryCountRequest) => invoke<unknown>("single_entry_save_inventory_count", { payload }).then(singleEntry.parseInventoryCount),
  bankCreateSourceRecord: (profileName: string, tableName: string, data: Record<string, unknown>, operationId: string, operationCreatedAt: string) => invoke<string>("bank_create_source_record", { profileName, tableName, data, operationId, operationCreatedAt }),
  describePostingTemplate: (profileName: string, templateId: string) => invoke<unknown>("describe_posting_template", { profileName, templateId }).then(parsePostingTemplateDescription),
  previewPostingTemplate: (profileName: string, templateId: string, request: PostingTemplateRequest) => invoke<unknown>("preview_posting_template", { profileName, templateId, ...request }).then(parsePostingTemplatePreview),
  applyPostingTemplate: (profileName: string, templateId: string, request: PostingTemplateRequest, operationId: string, operationCreatedAt: string) =>
    invoke<unknown>("apply_posting_template", { profileName, templateId, ...request, operationId, operationCreatedAt }).then(parsePostingTemplateApplied),
  bankReviewAccount: (profileName: string, bindingId: string, mode: 1 | 2) => invoke<unknown>("bank_review_account", { payload: { profile_name: profileName, binding_id: bindingId, mode } }).then(parseAccountReview),
  bankResolveTransaction: (profileName: string, entryId: string, groups: ResolutionGroup[], reason: string, operationId: string) => invoke<unknown>("bank_resolve_transaction", { payload: { profile_name: profileName, entry_id: entryId, groups, reason, operation_id: operationId } }).then(parseTransactionResolution),
  bankSaveConfiguration: (profileName: string, binding: BankBinding, expectedAffectedProfiles: string[], openingBalance: string) =>
    invoke<unknown>("bank_save_configuration", { payload: { profile_name: profileName, binding, expected_affected_profiles: expectedAffectedProfiles }, openingBalance }).then(parseBankSavedBinding),
  bankWorkspace: (profileName: string) => invoke<unknown>("bank_workspace", { payload: { profile_name: profileName } }).then(parseBankWorkspace),
  bankPreviewImport: (profileName: string, bindingId: string, filename: string, contents: number[]) => invoke<unknown>("bank_preview_import", { payload: { profile_name: profileName, binding_id: bindingId, filename, contents, format: 1 } }).then(parseBankPreview),
  bankCommitImport: (profileName: string, token: string, duplicateDecisions: DuplicateDecision[]) => invoke<{ import_id: string; statement_ids: string[] }>("bank_commit_import", { payload: { profile_name: profileName, token, duplicate_decisions: duplicateDecisions } }),
  bankStatement: (profileName: string, statementId: string) => invoke<unknown>("bank_statement", { payload: { profile_name: profileName, statement_id: statementId } }).then(parseBankDetail),
  bankSourceFile: (profileName: string, importId: string) => invoke<{ filename: string; contents: number[]; sha256: string }>("bank_source_file", { payload: { profile_name: profileName, import_id: importId } }),
  bankSuggestMatches: (profileName: string, entryId: string, kind: SourceKind, query = "") => invoke<unknown>("bank_suggest_matches", { payload: { profile_name: profileName, entry_id: entryId, kind, query } }).then(parseBankSuggestions),
  bankConfirmMatch: (profileName: string, entryId: string, kind: SourceKind, allocations: BankAllocation[], reason: string, operationId: string) => invoke<unknown>("bank_confirm_match", { payload: { profile_name: profileName, entry_id: entryId, kind, allocations, reason, purpose: 1, operation_id: operationId } }).then(parseBankMatch),
  bankUndoMatch: (profileName: string, matchId: string, reason: string) => invoke<unknown>("bank_undo_match", { payload: { profile_name: profileName, match_id: matchId, reason } }).then(parseBankMatch),
  bankReconcile: (profileName: string, bindingId: string, throughDate: string) => invoke<unknown>("bank_reconcile", { payload: { profile_name: profileName, binding_id: bindingId, through_date: throughDate } }).then(parseBankReconciliation),
  getPricingHistory: (profileName: string, tableName: string, recordId: string, beforeDecisionId: string | null = null, throughRevision: string | null = null, limit = 25) =>
    invoke<unknown>("get_pricing_history", { profileName, tableName, recordId, beforeDecisionId, throughRevision, limit }).then(parsePricingHistory),
  getRecordUpdateImpact: (profileName: string, tableName: string, id: RecordId) =>
    invoke<string[]>("get_record_update_impact", { profileName, tableName, id: wireRecordId(id) }),
  deleteRecord: (profileName: string, tableName: string, recordId: RecordId, expectedRevision: number) =>
    invoke<any>("delete_record", { profileName, tableName, recordId: wireRecordId(recordId), expectedRevision }),
  saveRowVersion: (profileName: string, tableName: string, recordId: RecordId, expectedRevision: number) => invoke<any>("save_row_version", { profileName, tableName, recordId: wireRecordId(recordId), expectedRevision }),
  getRecordVersion: (profileName: string, tableName: string, id: RecordId, version: number) =>
    invoke<any>("get_record_version", { profileName, tableName, id: wireRecordId(id), version }),

  search: (profileName: string, tableName: string | null, freeQuery: string, fields: SearchField[], limit?: number, offset?: number) =>
    invoke<SearchResponse>("search", { profileName, tableName, freeQuery, fields, limit, offset }),
  searchTable: (profileName: string, tableName: string, textQuery: string, limit?: number) =>
    invoke<SearchTableResponse>("search_table", { profileName, tableName, textQuery, limit }),
  searchTableByColumn: (profileName: string, tableName: string, columnName: string, value: string, limit?: number) =>
    invoke<SearchTableResponse>("search_table_by_column", { profileName, tableName, columnName, value, limit }),
  searchVersions: (profileName: string, tableName: string | null, freeQuery: string, limit?: number, offset?: number, versionScope?: number) =>
    invoke<any>("search_versions", { profileName, tableName, freeQuery, limit, offset, versionScope }),
  reindexTableChunk: (profileName: string, tableName: string, rowIds: string[]) =>
    invoke<ReindexResponse>("reindex_table_chunk", { profileName, tableName, rowIds }),
  reindexTable: (profileName: string, tableName: string) =>
    invoke<ReindexResponse>("reindex_table", { profileName, tableName }),
  reindexProfile: (profileName: string) =>
    invoke<ReindexResponse>("reindex_profile", { profileName }),
  searchJournals: (profileName: string, nameQuery: string, pageSize: number, pageToken: string) =>
    invoke<{ journals: JournalSummary[]; total_count: number; next_page_token: string }>("search_journals", { profileName, nameQuery, pageSize, pageToken }),
  searchJournalsPage: (query: JournalPageQuery) =>
    invoke<{ journals: JournalSummary[]; total_count: number; next_page_token: string }>("search_journals_page", { profileName: query.profile, nameQuery: query.text, status: query.status, periodFrom: query.periodFrom, periodTo: query.periodTo, account: query.account, newestFirst: query.newestFirst, pageSize: query.pageSize, pageToken: query.pageToken }),
  getJournal: (profileName: string, journalId: string) => invoke<any>("get_journal", { profileName, journalId }),
  getAccountingPeriod: (periodId: string) => invoke<AccountingPeriod>("get_accounting_period", { periodId }),
  closeJournal: (profileName: string, journalId: string) => invoke<unknown>("close_journal", { profileName, journalId }),
  reopenJournal: (profileName: string, journalId: string) => invoke<unknown>("reopen_journal", { profileName, journalId }),
  getAccountingStatus: (profileName: string) => invoke<AccountingStatus>("get_accounting_status", { profileName }),
  listUnbalancedJournals: (profileName: string, pageSize = 50, pageToken = "", currency = "") =>
    invoke<{ journals: UnbalancedJournal[]; total_unbalanced_count: number; next_page_token: string }>("list_unbalanced_journals", { profileName, pageSize, pageToken, currency }),
  configureAccountingPeriod: (profileName: string, periodStart: string, previousPeriodId: string | null, periodType: number, periodEnd: string) =>
    invoke<AccountingPeriod>("configure_accounting_period", { profileName, periodStart, previousPeriodId, periodType, periodEnd }),
  closeAccountingPeriod: (periodId: string, revaluationPreview: string) => invoke<AccountingPeriod>("close_accounting_period", { periodId, revaluationPreview }),
  reopenAccountingPeriod: (periodId: string) => invoke<AccountingPeriod>("reopen_accounting_period", { periodId }),
  approveProfile: (profileName: string) => invoke<ProfileApproval>("approve_profile", { profileName }),
  getProfileApproval: (profileName: string) => invoke<ProfileApproval>("get_profile_approval", { profileName }),
  listAccountingPeriods: (profileName: string) => invoke<{ periods: AccountingPeriod[] }>("list_accounting_periods", { profileName }),
  listPeriodBalances: (periodId: string, previewRevaluation = false) => invoke<{ balances: PeriodBalance[]; denomination_balances: PeriodDenominationBalance[]; revaluation_preview: string }>("list_period_balances", { periodId, previewRevaluation }),
  getTrialBalance: (periodId: string) => invoke<TrialBalance>("get_trial_balance", { periodId }),
  previewFinancialReports: (request: FinancialReportRequest) => invoke<unknown>("preview_financial_reports", { request }).then(parseFinancialReport),
  finalizeFinancialReports: (request: FinancialReportRequest) => invoke<unknown>("finalize_financial_reports", { request }).then(parseSavedFinancialReport),
  getFinancialReport: (profileName: string, reportId: string) => invoke<unknown>("get_financial_report", { profileName, reportId }).then(parseSavedFinancialReport),
  listFinancialReports: (profileName: string, beforeId = "0") => invoke<unknown>("list_financial_reports", { profileName, beforeId }).then(parseFinancialReportPage),
  listCarryAccounts: (targetPeriodId: string) => invoke<CarryAccounts>("list_carry_accounts", { targetPeriodId }),
  copyCarryAccountsClosingRules: (targetPeriodId: string) => invoke<void>("copy_carry_accounts_closing_rules", { targetPeriodId }),
  listCarryForward: (targetPeriodId: string) =>
    invoke<CarryForward>("list_carry_forward", { targetPeriodId }),

  readImportCsv: (path: string) => invoke<string>("read_import_csv", { path }),
  inspectImportCsv: (profileName: string, tableName: string, csvData: string) =>
    invoke<ImportInspection>("inspect_import_csv", { profileName, tableName, csvData }),
  previewImportCsv: (profileName: string, tableName: string, csvData: string, dateFormat: ImportDateFormat, mappings: ImportMapping[], rowOrder: ImportRowOrder) =>
    invoke<ImportPreview>("preview_import_csv", { profileName, tableName, csvData, dateFormat, mappings, rowOrder }),
  startImportCsv: (profileName: string, tableName: string, csvData: string, dateFormat: ImportDateFormat, mappings: ImportMapping[], rowOrder: ImportRowOrder) =>
    invoke<ImportProgress>("start_import_csv", { profileName, tableName, csvData, dateFormat, mappings, rowOrder }),
  getImportProgress: (id: string) => invoke<ImportProgress>("get_import_progress", { id }),
  getCurrentImportProgress: () => invoke<ImportProgress | null>("get_current_import_progress"),
  dismissImport: (id: string) => invoke<void>("dismiss_import", { id }),
  previewExport: (profileName: string, tableName: string, includeSystem?: boolean) => invoke<any>("preview_export", { profileName, tableName, includeSystem }),
  exportCsv: (profileName: string, tableName: string, directory: string, filename: string, includeSystem?: boolean) => invoke<any>("export_csv", { profileName, tableName, directory, filename, includeSystem }),

  listDocuments: (profileName: string, tableName: string | null) => invoke<any>("list_documents", { profileName, tableName }),
  listEnabledDocumentTemplates: (profileName: string) => invoke<any>("list_enabled_document_templates", { profileName }),
  listDocumentTemplates: (format: InvoiceTemplateFormat, search = "") => invoke<any>("list_document_templates", { search, format }),
  registerInvoiceTemplate: (templateName: string, inputTableName: string, templateSource: string, rendererVersion: string, format: InvoiceTemplateFormat, pdfLayout?: TextPdfLayout) =>
    invoke<any>("register_invoice_template", { templateName, inputTableName, templateSource, rendererVersion, format, pdfLayout }),
  generateInvoiceDocument: (profileName: string, tableName: string, recordId: RecordId, templateName: string, expectedTemplateVersionId: RecordId, dataJson: string, additionalSources: Array<{ table_name: string; record_id: string }>) =>
    invoke<any>("generate_invoice_document", { profileName, tableName, recordId: wireRecordId(recordId), templateName, expectedTemplateVersionId: wireRecordId(expectedTemplateVersionId), dataJson, additionalSources }),
  getDocument: (profileName: string, id: RecordId) => invoke<any>("get_document", { profileName, id: wireRecordId(id) }),
  getDocumentVersion: (profileName: string, id: RecordId, version: number) => invoke<any>("get_document_version", { profileName, id: wireRecordId(id), version }),
  getDocumentTemplate: (profileName: string, documentId: RecordId, templateVersionId: RecordId) => invoke<any>("get_document_template", { profileName, documentId: wireRecordId(documentId), templateVersionId: wireRecordId(templateVersionId) }),
  saveDocument: (payload: any) => invoke<any>("save_document", { payload }),
  updateDocument: (profileName: string, documentId: RecordId, expectedVersionNumber: number, dataJson: string) => invoke<any>("update_document", { profileName, expectedVersionNumber, documentId: wireRecordId(documentId), dataJson }),

  searchHistory: (profileName: string, tableName: string, query: string) => invoke<any>("search_history", { profileName, tableName, query }),

  getSettings: () => invoke<SettingsResponse>("get_settings").then(applyKeybindingSettings),
  saveSettings: async (patch: SettingsPatch) => {
    await invoke<{ saved: boolean }>("save_settings", { patch });
    return applyKeybindingSettings(await invoke<SettingsResponse>("get_settings"));
  },
  listThemes: () => invoke<string[]>("list_themes"),
  resolveTheme: (name: string) => invoke<ResolvedTheme>("resolve_theme", { name }),
  getCarryRules: (profile: string, table: string) => invoke<CarryRulesResponse>("get_carry_rules", { profile, table }),
  saveCarryRules: (profile: string, table: string, scope: CarryScope, transfers: CarryTransfer[], expectedRowVersion: number) => invoke<SavedCarryRules>("save_carry_rules", { profile, table, scope, transfers, expectedRowVersion }),
  resetMyCarryRules: (profile: string, table: string) => invoke<CarryRulesResponse>("reset_my_carry_rules", { profile, table }),
  carryDefaultChanges: (rules: CarryRules) => invoke<CarryDefaultChange[]>("carry_default_changes", { rules }),
  carryRuleOptions: (fieldTypes: Record<string, string>) => invoke<Record<string, CarryRuleKind[]>>("carry_rule_options", { fieldTypes }),
  getRecordNavigation: (tablePath: string) => invoke<{ global: "id" | "position"; table_override: "id" | "position" | null; effective: "id" | "position" }>("get_record_navigation", { tablePath }),
  setRecordNavigation: (tablePath: string, mode: "inherit" | "id" | "position") => invoke<{ global: "id" | "position"; table_override: "id" | "position" | null; effective: "id" | "position" }>("set_record_navigation", { tablePath, mode }),
  setDefaultRecordNavigation: (mode: "id" | "position") => invoke<{ saved: boolean }>("set_default_record_navigation", { mode }),

  listRoles: () => invoke<any>("list_roles"),
  listUsers: () => invoke<any>("list_users"),
  listGrants: (role: string) => invoke<any>("list_grants", { role }),
  createRole: (name: string, parent: string, access: string) => invoke<any>("create_role", { name, parent, access }),
  removeRole: (name: string) => invoke<any>("remove_role", { name }),
  assignUserRole: (username: string, role: string) => invoke<any>("assign_user_role", { username, role }),
  resetUserPassword: (username: string, password: string, confirmation: string) =>
    invoke<any>("reset_user_password", { username, password, confirmation }),
  revokeUserSessions: (username: string) => invoke<any>("revoke_user_sessions", { username }),
  toggleGrant: (object: string, action: string) => invoke<any>("toggle_grant", { object, action }),
  toggleGrantForRole: (role: string, object: string, action: string) => invoke<any>("toggle_grant_for_role", { role, object, action }),
  applyGrantShortcut: (role: string, shortcut: string) => invoke<any>("apply_grant_shortcut", { role, shortcut }),
  applyGrantChanges: (role: string, changes: { object: string; level: string; export: boolean; import: boolean }[]) => invoke<any>("apply_grant_changes", { role, changes }),

  getTableDefinition: (profileName: string, tableName: string) => invoke<any>("get_table_definition", { profileName, tableName }),
  parseInvoiceTemplateContract: (templateSource: string, format: InvoiceTemplateFormat) => invoke<string[]>("parse_invoice_template_contract", { templateSource, format }),
  applyInvoiceTemplateTable: (profileName: string, templateName: string, templateVersionId: RecordId, tables: any[], fieldBindings: any[]) =>
    invoke<any>("apply_invoice_template_table", { profileName, templateName, templateVersionId: wireRecordId(templateVersionId), tables, fieldBindings }),
  putTableDefinition: (payload: any) => invoke<any>("put_table_definition", { payload }),
  addTableColumns: (payload: any) => invoke<any>("add_table_columns", { payload }),
  getTableDeletionPlan: (profileName: string, tableName: string) => invoke<TableDeletionPlan>("get_table_deletion_plan", { profileName, tableName }),
  deleteTable: (profileName: string, tableName: string, expectedTableRevision: number) => invoke<{ success: boolean; message: string }>("delete_table", { profileName, tableName, expectedTableRevision }),
  deleteProfile: (profileName: string) => invoke<any>("delete_profile", { profileName }),
  createProfile: (profileName: string, accountingCurrency?: string) =>
    invoke<{ profile_id: number }>("create_profile", { profileName, accountingCurrency: accountingCurrency ?? null }),
  copyProfile: (payload: any) => invoke<any>("copy_profile", { payload }),
  exportProfileBlueprint: (payload: any) => invoke<any>("export_profile_blueprint", { payload }),
  planProfileBlueprintImport: (payload: any) => invoke<any>("plan_profile_blueprint_import", { payload }),
  importProfileBlueprint: (payload: any) => invoke<any>("import_profile_blueprint", { payload }),
  readBlueprint: (path: string) => invoke<any>("read_blueprint", { path }),
  blueprintTableDraft: (path: string, tableIndex: number) =>
    invoke<TableCreationDraft>("blueprint_table_draft", { path, tableIndex }),
  getColumnHistory: (profileName: string, tableName?: string) => invoke<any>("get_column_history", { profileName, tableName }),
  setColumnPresentation: (payload: any) => invoke<any>("set_column_presentation", { payload }),
  setRowDisplayColumns: (payload: any) => invoke<any>("set_row_display_columns", { payload }),
  setTableIndexes: (payload: any) => invoke<any>("set_table_indexes", { payload }),
  setColumnRequired: (payload: any) => invoke<any>("set_column_required", { payload }),
  setColumnLedgerPostings: (payload: any) => invoke<any>("set_column_ledger_postings", { payload }),
  setColumnUnique: (payload: any) => invoke<any>("set_column_unique", { payload }),
  setColumnOptionAliases: (payload: any) => invoke<any>("set_column_option_aliases", { payload }),
  setColumnFormVisibility: (payload: any) => invoke<any>("set_column_form_visibility", { payload }),
  createTable: (payload: CreateTableRequest) => invoke<CreateTableResponse>("create_table", { payload }),
  listColumnTypes: () => invoke<any>("list_column_types"),

  getTableScripts: (profileName: string, tableName: string) => invoke<any>("get_table_scripts", { profileName, tableName }),
  completeLogicReferences: (source: string, cursor: number, context: ReferenceContext) => invoke<ReferenceCompletion | null>("complete_logic_references", { source, cursor, context }),
  expandLogicReferences: (script: string, currentTable: string) => invoke<string>("expand_logic_references", { script, currentTable }),
  postTableScript: (payload: { table_definition_id: number; target_column: string; script: string; description: string; display_equation?: string; enforcement?: ScriptEnforcement }) => invoke<any>("post_table_script", { payload }),
  getTableValidation: (profileName: string, tableName: string) => invoke<any>("get_table_validation", { profileName, tableName }),
  updateFieldValidation: (profileName: string, tableName: string, dataKey: string, validation: any) => invoke<any>("update_field_validation", { profileName, tableName, dataKey, validation }),
  upsertRule: (payload: any) => invoke<any>("upsert_rule", { payload }),
  upsertSet: (payload: any) => invoke<any>("upsert_set", { payload }),
  applySet: (payload: any) => invoke<any>("apply_set", { payload }),
  listValidationRules: (profileName: string) => invoke<any>("list_validation_rules", { profileName }),
  listValidationSets: (profileName: string) => invoke<any>("list_validation_sets", { profileName }),

  getProfileRateSettings: (profileName: string) => invoke<any>("get_profile_rate_settings", { profileName }),
  getEcbStatus: (batchLimit: number) => invoke<any>("get_ecb_status", { batchLimit }),
  listRateSources: () => invoke<any>("list_rate_sources"),
  previewConversion: (payload: ConversionPreviewRequest) => invoke<ConversionPreviewResult>("preview_conversion", { payload }),
  listEvidence: (payload: any) => invoke<any>("list_evidence", { payload }),
  getAnalyticsCatalog: (profileName: string) => invoke<any>("get_catalog", { profileName }),
  executeQuery: (profileName: string, sql: string, maxRows: number) => invoke<Reports.QueryResult>("execute_query", { profileName, sql, maxRows }),
  listReportAssets: (profileName: string, includeArchived = false) => invoke<{ assets: Reports.AssetSummary[]; can_manage: boolean }>("list_report_assets", { request: { profile_name: profileName, include_archived: includeArchived } }),
  getReportAsset: (asset: Reports.AssetRef, mode: Reports.ReadMode, version = 0) => invoke<Reports.Asset>("get_report_asset", { request: { asset, mode, version } }),
  saveReportDraft: (asset: Reports.AssetRef, expectedRevision: number, definition: Reports.Definition) => invoke<Reports.Asset>("save_report_draft", { request: { asset, expected_revision: expectedRevision, definition } }),
  validateReport: (asset: Reports.AssetRef, expectedRevision: number) => invoke<Reports.Asset>("validate_report", { request: { asset, expected_revision: expectedRevision } }),
  publishReport: (asset: Reports.AssetRef, expectedRevision: number) => invoke<Reports.Asset>("publish_report", { request: { asset, expected_revision: expectedRevision } }),
  listReportVersions: (asset: Reports.AssetRef) => invoke<{ versions: Reports.VersionSummary[] }>("list_report_versions", { request: asset }),
  restoreReportDraft: (asset: Reports.AssetRef, expectedRevision: number, version: number) => invoke<Reports.Asset>("restore_report_draft", { request: { asset, expected_revision: expectedRevision, version } }),
  deleteReportAsset: (asset: Reports.AssetRef, expectedRevision: number) => invoke<{ success: boolean }>("delete_report_asset", { request: { asset, expected_revision: expectedRevision } }),
  setReportArchived: (asset: Reports.AssetRef, expectedRevision: number, archived: boolean) => invoke<Reports.Asset>("set_report_archived", { request: { asset, expected_revision: expectedRevision, archived } }),
  executeReportDataset: (request: Reports.ExecuteRequest) => invoke<Reports.QueryResult>("execute_report_dataset", { request }),
  getReportPersonalViews: (asset: Reports.AssetRef) => invoke<{ views: Reports.PersonalView[] }>("get_report_personal_views", { request: asset }),
  saveReportPersonalView: (asset: Reports.AssetRef, view: Reports.PersonalView) => invoke<Reports.PersonalView>("save_report_personal_view", { request: { asset, view } }),
  deleteReportPersonalView: (asset: Reports.AssetRef, viewId: string, expectedRevision: number) => invoke<{ success: boolean }>("delete_report_personal_view", { request: { asset, view_id: viewId, expected_revision: expectedRevision } }),
  renderTemplate: (path: string) => invoke<string>("render_template", { path }),
  getTypstStatus: () => invoke<{ available: boolean; version: string; error: string }>("get_typst_status"),
  renderTextPdf: (text: string, layout: TextPdfLayout | null) => invoke<{ pdf: number[]; pages: number }>("render_text_pdf", { text, layout }),
  renderInvoicePdf: (templateSource: string, dataJson: string) => invoke<{ pdf: number[]; compiler_version: string }>("render_invoice_pdf", { templateSource, dataJson }),
  textTemplateOutline: (source: string, tables: Array<{ name: string; columns: string[] }>) => invoke<TextTemplateOutline>("text_template_outline", { source, tables }),
  textTemplateSample: (source: string, listRows: Record<string, number>, linkedRows: Record<string, Record<string, unknown>>) => invoke<string>("text_template_sample", { source, listRows, linkedRows }),
  textTemplatePreview: (source: string, dataJson: string) => invoke<TextTemplatePreviewSegment[]>("text_template_preview", { source, dataJson }),
  renderTextInvoice: (templateSource: string, dataJson: string) => invoke<string>("render_text_invoice", { templateSource, dataJson }),
};
