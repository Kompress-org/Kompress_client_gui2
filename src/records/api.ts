import type { AffectedRecord, FieldStates } from "./lib/calculationStates";
import { committedRecords } from "./lib/recordRefresh";
import { requireRowRevision, type RowRevision } from "@/records/lib/rowRevision";
import { invoke, wireRecordId, type RecordId } from "@/shared/api/transport";
import type { PricingChoice } from "@/modules/pricing/lib/pricing";
import type { CompanyDirectory, CompanySearch, CompanySelection, CompanySuggestion } from "@/records/lib/companies";
import type { CompanyApproval, CompanyResult, CompanyTarget, CompanyUpdatePage } from "@/records/lib/companyUpdates";
import type { DuplicateOptions, DuplicatePreview, DuplicateRequestSource } from "@/records/lib/recordDuplicate";
import type { RecordChangeGuard, RecordChangePreview, RecordChangeRequest } from "./lib/recordChanges";
import type { ValueChange } from "./lib/recordCell";
import type { SaveOperation } from "@/records/lib/saveOperation";

type RecordUpdate = {
  affected_records: AffectedRecord[];
  success: boolean; message: string; updated_id: string; row_revision: RowRevision; value_overrides: ValueOverride[];
};

export type ValueOverride = {
  column: string;
  expected_value: string;
  actual_value: string;
  overridden_at: string;
  overridden_by?: string | null;
  source: number;
};

/** `exact` matches a picked link's id; `display` is only what the filter shows for it. */
export type SearchField = (
  | { kind: "column"; column: string; value: string; exact: boolean }
  | { kind: "linked"; column: string; value: string }
  | { kind: "child"; table: string; column: string; value: string }
) & { display?: string };

export type SearchHit = { id: string; field_states: FieldStates; position?: number | string | null; [key: string]: unknown };
export type SearchResponse = { hits: SearchHit[]; total_hits?: number; totalHits?: number };
export type SearchTableResponse = { hits: SearchHit[]; total_count: number };
export type ReindexResponse = { row_count: number; affected_tables: number };

export type LookupRestorePreview = {
  preview_token: string;
  skipped_count: number;
  rows: {
    table_name: string;
    id: string;
    changes: (ValueChange & { before_label: string | null; after_label: string | null })[];
  }[];
};
export type FollowedCurrency = { currency: string; paired: string; clear_amounts: boolean; notice: string | null };

export const recordsApi = {
  previewLookupRestore: (profile: string, table: string, ids: string[]) =>
    invoke<LookupRestorePreview>("preview_lookup_restore", { profile, table, ids }),
  restoreLookups: (profile: string, table: string, ids: string[], previewToken: string) =>
    invoke<LookupRestorePreview>("restore_lookups", { profile, table, ids, previewToken }),
  getLastRecord: (profileName: string, tableName: string, navigationMode: "id" | "position") =>
    invoke<any>("get_last_record", { profileName, tableName, navigationMode }),
  getRecord: (profileName: string, tableName: string, id: RecordId) =>
    invoke<any>("get_record", { profileName, tableName, id: wireRecordId(id) }),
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
  datesOutsideAccountingPeriod: (profileName: string, dates: string[]) =>
    invoke<{ period_start: string; period_end: string; outside: number[] } | null>("dates_outside_accounting_period", { profileName, dates }),
  getRecordCount: (profileName: string, tableName: string) => invoke<number>("get_record_count", { profileName, tableName }),
  getRecordAtPosition: (profileName: string, tableName: string, position: number) =>
    invoke<any>("get_record_at_position", { profileName, tableName, position }),
  prepareRecordScriptPreview: (profileName: string, tableName: string, rowId: string | null, rowData: Record<string, string>) =>
    invoke<string>("prepare_record_script_preview", { profileName, tableName, rowId, rowData }),
  calculateRecordScriptPreview: (snapshot: string, rowData: Record<string, string>, overridden: readonly string[]) =>
    invoke<Record<string, string>>("calculate_record_script_preview", { snapshot, rowData, overridden }),
  previewDuplicate: (profileName: string, tableName: string, source: DuplicateRequestSource, data: Record<string, unknown>, options: DuplicateOptions) =>
    invoke<DuplicatePreview>("record_duplicate", { profileName, tableName, source, data, options, approval: null }),
  confirmDuplicate: (profileName: string, tableName: string, source: DuplicateRequestSource, data: Record<string, unknown>, options: DuplicateOptions, approval: {
    preview_token: string; operation: SaveOperation;
  }) => invoke<{ inserted_id: string }>("record_duplicate", { profileName, tableName, source, data, options, approval }),
  createRecord: (profileName: string, tableName: string, data: Record<string, any>, pricingChoices: PricingChoice[] | null = null, operation: SaveOperation | null = null) =>
    invoke<any>("create_record", { profileName, tableName, data, pricingChoices, operation })
      .then(response => committedRecords(profileName, response)),
  previewRecordChange: (profileName: string, tableName: string, id: RecordId, data: Record<string, unknown>, expectedRevision: RowRevision, expectedAffectedProfiles: string[] | null, pricingChoices: PricingChoice[] | null, changeReview: RecordChangeRequest) =>
    invoke<RecordChangePreview>("update_record", { profileName, tableName, id: wireRecordId(id), data, expectedRevision: requireRowRevision(expectedRevision), expectedAffectedProfiles, pricingChoices, changeReview }),
  updateRecord: (profileName: string, tableName: string, id: RecordId, data: Record<string, unknown>, expectedRevision: RowRevision, expectedAffectedProfiles: string[] | null = null, pricingChoices: PricingChoice[] | null = null, changeReview: RecordChangeGuard | null = null) =>
    invoke<RecordUpdate>("update_record", { profileName, tableName, id: wireRecordId(id), data, expectedRevision: requireRowRevision(expectedRevision), expectedAffectedProfiles, pricingChoices, changeReview })
      .then(response => committedRecords(profileName, response)),
  getRecordUpdateImpact: (profileName: string, tableName: string, id: RecordId) =>
    invoke<string[]>("get_record_update_impact", { profileName, tableName, id: wireRecordId(id) }),
  deleteRecord: (profileName: string, tableName: string, recordId: RecordId, expectedRevision: RowRevision) =>
    invoke<any>("delete_record", { profileName, tableName, recordId: wireRecordId(recordId), expectedRevision: requireRowRevision(expectedRevision) })
      .then(response => committedRecords(profileName, response)),
  getRecordVersion: (profileName: string, tableName: string, id: RecordId, version: string) =>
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

  searchCompanies: (profileName: string, directory: CompanyDirectory | undefined, query: string) =>
    invoke<CompanySearch>("search_companies", { profileName, directory: directory ?? null, query }),
  listCompanyUpdates: (target: CompanyTarget, afterRowId: string) =>
    invoke<CompanyUpdatePage>("list_company_updates", { target, afterRowId }),
  previewCompanyUpdate: (target: CompanyTarget, proposal: string, expectedAffectedProfiles: string[]) =>
    invoke<RecordChangePreview>("preview_company_update", { target, proposal, expectedAffectedProfiles }),
  applyCompanyUpdates: (target: CompanyTarget, approvals: CompanyApproval[]) =>
    invoke<CompanyResult[]>("apply_company_updates", { target, approvals }),
  selectCompany: (profileName: string, company: CompanySuggestion) =>
    invoke<CompanySelection>("select_company", { profileName, source: company.key.source, id: company.key.id, preview: company.details }),
  followCurrencySource: (
    profileName: string,
    tableName: string,
    currencyColumn: string,
    linkValue: string,
    isAccountNumber: boolean,
    storedLink: string,
    storedCurrency: string,
    paired: string,
    fill: "Unspecified" | "Manual" | "DefaultFromSource" | "LockedToSource",
    currentCurrency: string,
    amountsHeld: boolean,
  ) => invoke<FollowedCurrency>("follow_currency_source", {
    profileName, tableName, currencyColumn, linkValue, isAccountNumber, storedLink, storedCurrency, paired, fill, currentCurrency, amountsHeld,
  }),
};
