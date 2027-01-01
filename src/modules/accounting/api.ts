import type { OwnerMovePreview } from "@/records/lib/ownerMoves";
import { invoke, type Availability } from "@/shared/api/transport";
import type {
  AccountingPeriod, AccountingStatus, CarryForward, JournalPageQuery, JournalSummary,
  PeriodBalance, PeriodDenominationBalance, ProfileApproval, TrialBalance, UnbalancedJournal,
} from "@/modules/accounting/lib/accounting";
import type { CarryAccounts } from "@/modules/accounting/lib/carryAccounts";
import { parseFinancialReport, parseFinancialReportPage, parseSavedFinancialReport, type FinancialReportRequest } from "@/modules/accounting/lib/financialReports";
import { parsePostingTemplateApplied, parsePostingTemplateDescription, parsePostingTemplatePreview, type PostingTemplateRequest, type ReviewedPosting } from "@/modules/accounting/lib/postingTemplates";
import type { Int64 } from "@/shared/utils/int64";
import * as singleEntry from "@/modules/accounting/lib/singleEntryAccounting";

export type AccountingSectionId = "balances" | "reports" | "journal" | "opening" | "year_closing" | "periods";
export type AccountingFacts = { hasPeriod: boolean; yearClosingEnabled: boolean; canManageAccounting: boolean; canManageProfile: boolean };

export const accountingApi = {
  accountingAvailability: (facts: AccountingFacts) =>
    invoke<{ section: AccountingSectionId; availability: Availability }[]>("accounting_availability", { facts }),

  searchJournals: (profileName: string, nameQuery: string, pageSize: number, pageToken: string) =>
    invoke<{ journals: JournalSummary[]; total_count: Int64; next_page_token: string }>("search_journals", { profileName, nameQuery, pageSize, pageToken }),
  searchJournalsPage: (query: JournalPageQuery) =>
    invoke<{ journals: JournalSummary[]; total_count: Int64; next_page_token: string }>("search_journals_page", { profileName: query.profile, nameQuery: query.text, status: query.status, periodFrom: query.periodFrom, periodTo: query.periodTo, account: query.account, newestFirst: query.newestFirst, pageSize: query.pageSize, pageToken: query.pageToken }),
  getJournal: (profileName: string, journalId: string) => invoke<any>("get_journal", { profileName, journalId }),
  getAccountingPeriod: (periodId: string) => invoke<AccountingPeriod>("get_accounting_period", { periodId }),
  closeJournal: (profileName: string, journalId: string) => invoke<unknown>("close_journal", { profileName, journalId }),
  reopenJournal: (profileName: string, journalId: string) => invoke<unknown>("reopen_journal", { profileName, journalId }),
  getAccountingStatus: (profileName: string) => invoke<AccountingStatus>("get_accounting_status", { profileName }),
  listUnbalancedJournals: (profileName: string, pageSize = 50, pageToken = "", currency = "") =>
    invoke<{ journals: UnbalancedJournal[]; total_unbalanced_count: Int64; next_page_token: string }>("list_unbalanced_journals", { profileName, pageSize, pageToken, currency }),
  configureAccountingPeriod: (profileName: string, periodStart: string, previousPeriodId: string | null, periodType: number, periodEnd: string) =>
    invoke<AccountingPeriod>("configure_accounting_period", { profileName, periodStart, previousPeriodId, periodType, periodEnd }),
  closeAccountingPeriod: (periodId: string, revaluationPreview: string) => invoke<AccountingPeriod>("close_accounting_period", { periodId, revaluationPreview }),
  reopenAccountingPeriod: (periodId: string, reviewToken: string | null) =>
    invoke<AccountingPeriod>("reopen_accounting_period", { periodId, reviewToken }),
  previewReopenAccountingPeriod: (periodId: string) =>
    invoke<OwnerMovePreview>("reopen_accounting_period", { periodId, reviewToken: "" }),
  approveProfile: (profileName: string) => invoke<ProfileApproval>("approve_profile", { profileName }),
  getProfileApproval: (profileName: string) => invoke<ProfileApproval>("get_profile_approval", { profileName }),
  listAccountingPeriods: (profileName: string) => invoke<{ periods: AccountingPeriod[] }>("list_accounting_periods", { profileName }),
  listPeriodBalances: (periodId: string, previewRevaluation = false) =>
    invoke<{ balances: PeriodBalance[]; denomination_balances: PeriodDenominationBalance[]; revaluation_preview: string }>("list_period_balances", { periodId, previewRevaluation }),
  getTrialBalance: (periodId: string) => invoke<TrialBalance>("get_trial_balance", { periodId }),

  previewFinancialReports: (request: FinancialReportRequest) => invoke<unknown>("preview_financial_reports", { request }).then(parseFinancialReport),
  finalizeFinancialReports: (request: FinancialReportRequest) => invoke<unknown>("finalize_financial_reports", { request }).then(parseSavedFinancialReport),
  getFinancialReport: (profileName: string, reportId: string) => invoke<unknown>("get_financial_report", { profileName, reportId }).then(parseSavedFinancialReport),
  listFinancialReports: (profileName: string, beforeId = "0") => invoke<unknown>("list_financial_reports", { profileName, beforeId }).then(parseFinancialReportPage),

  listCarryAccounts: (targetPeriodId: string) => invoke<CarryAccounts>("list_carry_accounts", { targetPeriodId }),
  copyCarryAccountsClosingRules: (targetPeriodId: string) => invoke<void>("copy_carry_accounts_closing_rules", { targetPeriodId }),
  listCarryForward: (targetPeriodId: string) => invoke<CarryForward>("list_carry_forward", { targetPeriodId }),

  describePostingTemplate: (profileName: string, templateId: string) =>
    invoke<unknown>("describe_posting_template", { profileName, templateId }).then(parsePostingTemplateDescription),
  previewPostingTemplate: (profileName: string, templateId: string, request: PostingTemplateRequest) =>
    invoke<unknown>("preview_posting_template", { profileName, templateId, ...request }).then(parsePostingTemplatePreview),
  applyPostingTemplate: (profileName: string, reviewed: ReviewedPosting, operationId: string, operationCreatedAt: string) =>
    invoke<unknown>("apply_posting_template", { profileName, reviewed, operationId, operationCreatedAt }).then(parsePostingTemplateApplied),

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
  singleEntryReopenPeriod: (payload: singleEntry.ReopenPeriodRequest, token: string | null) =>
    invoke<unknown>("single_entry_reopen_period", { payload: { ...payload, preview_token: token ?? "" }, preview: false }).then(singleEntry.parsePeriod),
  previewSingleEntryReopenPeriod: (payload: singleEntry.ReopenPeriodRequest) =>
    invoke<OwnerMovePreview>("single_entry_reopen_period", { payload: { ...payload, preview_token: "" }, preview: true }),
  singleEntrySaveSettings: (payload: singleEntry.SaveSettingsRequest) => invoke<unknown>("single_entry_save_settings", { payload }).then(singleEntry.parseSettings),
  singleEntrySaveComparatives: (payload: singleEntry.SaveComparativesRequest) => invoke<unknown>("single_entry_save_comparatives", { payload }).then(singleEntry.parseComparatives),
  singleEntryGetTableWorkflow: (payload: singleEntry.TableWorkflowRequest) => invoke<unknown>("single_entry_get_table_workflow", { payload }).then(singleEntry.parseTableWorkflow),
  singleEntrySaveTableWorkflow: (payload: singleEntry.SaveTableWorkflowRequest) => invoke<unknown>("single_entry_save_table_workflow", { payload }).then(singleEntry.parseTableWorkflow),
  singleEntryUnclassified: (lines: singleEntry.PostingLine[], categories: singleEntry.Category[], currency: string) =>
    invoke<string>("single_entry_unclassified", { lines, categories, currency }),
  singleEntryExecuteBatch: (payload: singleEntry.ExecuteBatchRequest) => invoke<unknown>("single_entry_execute_batch", { payload }).then(singleEntry.parseExecuteBatchResponse),
  singleEntryGetBookSummary: (payload: singleEntry.StatementsRequest) => invoke<unknown>("single_entry_get_book_summary", { payload }).then(singleEntry.parseBookSummary),
  singleEntryGetClosingChecklist: (payload: singleEntry.StatementsRequest) => invoke<unknown>("single_entry_get_closing_checklist", { payload }).then(singleEntry.parseClosingChecklist),
  singleEntrySaveInventoryCount: (payload: singleEntry.SaveInventoryCountRequest) => invoke<unknown>("single_entry_save_inventory_count", { payload }).then(singleEntry.parseInventoryCount),

  decimalParse: (value: string) => invoke<{ value: string; is_zero: boolean }>("decimal_parse", { value }),
  moneySum: (currency: string, amounts: string[]) => invoke<string>("money_sum", { currency, amounts }),
  moneyMinimum: (currency: string, left: string, right: string) => invoke<string>("money_minimum", { currency, left, right }),
};
