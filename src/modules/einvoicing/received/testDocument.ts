import type { ReceivedDocument } from "../api";

/** A received invoice for the tests. It waits for a decision and is already in the received tables. */
export function receipt(changes: Partial<ReceivedDocument> = {}): ReceivedDocument {
  return {
    supplier_name: "Northwind", total: { amount: "12.50", currency: "EUR" }, received_at: "2026-12-24T11:00:00Z",
    document_id: "INV-4", channel: "Previous postman", id: "98765", provider_document_id: "privateId",
    sender_participant_id: "senderId", receiver_participant_id: "receiverId", document_type_id: "urn:spec", process_id: "urn:process",
    provider_approval: 1, settled: true, archive_id: "98766", record_id: "98767", import_error: "", not_fetched: false,
    kind: 1, issue_date: "2026-12-20", due_date: "2027-01-03", ibans: ["SK3112000000198742637541"],
    copies: [{ kind: 1, state: 1 }, { kind: 2, state: 1 }], unfilled_links: [], warnings: [],
    answer_summary: { environment: 2, latest: null, answer_by: "2026-12-29" }, ...changes,
  };
}

export const providerWarning = (code: 0 | 1 | 2 | 3, message = ""): ReceivedDocument["warnings"][number] =>
  ({ kind: { ProviderWarning: { code, severity: 1, unknown_code: code ? "" : "NEW_CODE", message } } });
export const similarWarning: ReceivedDocument["warnings"][number] =
  { kind: { SimilarDocument: { number: "REF-4", table_name: "headers", record_id: "98769", total: null, received_at: null } } };
