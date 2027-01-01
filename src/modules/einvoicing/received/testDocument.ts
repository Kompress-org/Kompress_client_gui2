import type { ReceivedDocument } from "../api";
import type { ChecklistSummary, Item } from "./checklist/model";

/** A received invoice for the tests. Nothing of it is linked and nobody decided about it. */
export function receipt(changes: Partial<ReceivedDocument> = {}): ReceivedDocument {
  return {
    supplier_name: "Northwind", total: { amount: "12.50", currency: "EUR" }, received_at: "2026-12-24T11:00:00Z",
    document_id: "INV-4", channel: "Previous postman", id: "98765", provider_document_id: "privateId",
    sender_participant_id: "senderId", receiver_participant_id: "receiverId", document_type_id: "urn:spec", process_id: "urn:process",
    provider_approval: 1, settled: true, archive_id: "98766", record_id: "98767", import_error: "", not_fetched: false,
    kind: 1, issue_date: "2026-12-20", due_date: "2027-01-03", ibans: ["SK3112000000198742637541"],
    copies: [{ kind: 1, state: 1 }, { kind: 2, state: 1 }], unfilled_links: [], warnings: [],
    answer_summary: { environment: 2, latest: null, answer_by: "2026-12-29" }, checklist: checklist(0, 4), ...changes,
  };
}

export const checklist = (done: number, total: number, approval?: 2 | 3, changes: Partial<ChecklistSummary> = {}): ChecklistSummary => ({
  done, total, changed_since_decision: false, decision: approval
    ? { approval, decided_at: "2026-12-28T10:00:00Z", decided_by: "Jana Hronská", note: "", postman_waiting: false, postman_refused: "", verified_ibans: [] } : null, ...changes,
});
/** One line of goods that is linked nowhere. */
export function item(changes: Partial<Item> = {}): Item {
  return {
    kind: 3, row: "7001", title: "Demo chair", quantity: "10", unit: "H87", amount: { amount: "50.00", currency: "EUR" }, tax: null, links: [], linked_elsewhere: false,
    not_needed: null, differences: [], targets: [], not_certain: "", may_be: null, ...changes,
  };
}
export const linkOf = (table: string, record: string, quantity = "", profile = "2026"): Item["links"][number] => ({ profile_name: profile, table_name: table, record, display: `N-${record}`, quantity });
export const providerWarning = (code: 0 | 1 | 2 | 3, message = ""): ReceivedDocument["warnings"][number] =>
  ({ kind: { ProviderWarning: { code, severity: 1, unknown_code: code ? "" : "NEW_CODE", message } } });
export const similarWarning: ReceivedDocument["warnings"][number] =
  { kind: { SimilarDocument: { number: "REF-4", table_name: "headers", record_id: "98769", total: null, received_at: null } } };
