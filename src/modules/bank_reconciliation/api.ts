import type { OwnerMovePreview } from "@/records/lib/ownerMoves";
import { invoke } from "@/shared/api/transport";
import {
  parseAccountReview, parseBankDetail, parseBankMatch, parseBankPreview, parseBankReconciliation,
  parseBankSavedBinding, parseBankSuggestions, parseBankWorkspace, parseTransactionResolution,
  type BankAllocation, type BankBinding, type DuplicateDecision, type ResolutionGroup, type SourceKind,
} from "@/modules/bank_reconciliation/bankReconciliation";

export const bankReconciliationApi = {
  bankCreateSourceRecord: (profileName: string, tableName: string, data: Record<string, unknown>, operationId: string, operationCreatedAt: string) =>
    invoke<string>("bank_create_source_record", { profileName, tableName, data, operationId, operationCreatedAt }),
  bankReviewAccount: (profileName: string, bindingId: string, mode: 1 | 2) =>
    invoke<unknown>("bank_review_account", { payload: { profile_name: profileName, binding_id: bindingId, mode } }).then(parseAccountReview),
  bankResolveTransaction: (profileName: string, entryId: string, groups: ResolutionGroup[], reason: string, operationId: string) =>
    invoke<unknown>("bank_resolve_transaction", { payload: { profile_name: profileName, entry_id: entryId, groups, reason, operation_id: operationId } }).then(parseTransactionResolution),
  bankSaveConfiguration: (profileName: string, binding: BankBinding, expectedAffectedProfiles: string[], openingBalance: string) =>
    invoke<unknown>("bank_save_configuration", { payload: { profile_name: profileName, binding, expected_affected_profiles: expectedAffectedProfiles }, openingBalance }).then(parseBankSavedBinding),
  bankWorkspace: (profileName: string) =>
    invoke<unknown>("bank_workspace", { payload: { profile_name: profileName } }).then(parseBankWorkspace),
  bankPreviewImport: (profileName: string, bindingId: string, filename: string, contents: number[]) =>
    invoke<unknown>("bank_preview_import", { payload: { profile_name: profileName, binding_id: bindingId, filename, contents, format: 1 } }).then(parseBankPreview),
  bankCommitImport: (profileName: string, token: string, duplicateDecisions: DuplicateDecision[]) =>
    invoke<{ import_id: string; statement_ids: string[] }>("bank_commit_import", { payload: { profile_name: profileName, token, duplicate_decisions: duplicateDecisions } }),
  bankStatement: (profileName: string, statementId: string) =>
    invoke<unknown>("bank_statement", { payload: { profile_name: profileName, statement_id: statementId } }).then(parseBankDetail),
  bankSourceFile: (profileName: string, importId: string) =>
    invoke<{ filename: string; contents: number[]; sha256: string }>("bank_source_file", { payload: { profile_name: profileName, import_id: importId } }),
  bankSuggestMatches: (profileName: string, entryId: string, kind: SourceKind, query = "") =>
    invoke<unknown>("bank_suggest_matches", { payload: { profile_name: profileName, entry_id: entryId, kind, query } }).then(parseBankSuggestions),
  bankConfirmMatch: (profileName: string, entryId: string, kind: SourceKind, allocations: BankAllocation[], reason: string, operationId: string) =>
    invoke<unknown>("bank_confirm_match", { payload: { profile_name: profileName, entry_id: entryId, kind, allocations, reason, purpose: 1, operation_id: operationId } }).then(parseBankMatch),
  bankUndoMatch: (profileName: string, matchId: string, reason: string, token: string | null) =>
    invoke<unknown>("bank_undo_match", { payload: { profile_name: profileName, match_id: matchId, reason, preview_token: token ?? "" }, preview: false }).then(parseBankMatch),
  previewBankUndoMatch: (profileName: string, matchId: string, reason: string) =>
    invoke<OwnerMovePreview>("bank_undo_match", { payload: { profile_name: profileName, match_id: matchId, reason, preview_token: "" }, preview: true }),
  bankReconcile: (profileName: string, bindingId: string, throughDate: string) =>
    invoke<unknown>("bank_reconcile", { payload: { profile_name: profileName, binding_id: bindingId, through_date: throughDate } }).then(parseBankReconciliation),
};
