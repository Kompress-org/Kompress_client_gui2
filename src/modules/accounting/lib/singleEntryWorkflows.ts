import { LineTarget, ObligationKind, PostingKind, WorkflowField as F, WorkflowOperation as O, type TableWorkflow, type WorkflowField, type WorkflowLine, type WorkflowOperation } from "./singleEntryAccounting";

const posting = [F.Period, F.Date, F.Document, F.Description, F.Kind, F.RateEvidence];
const requiredPosting = [F.Period, F.Date, F.Document, F.Description, F.Kind];
export const workflowFields: Record<WorkflowOperation, WorkflowField[]> = {
  [O.Post]: posting,
  [O.SaveObligation]: [...posting, F.ObligationKind, F.Counterparty, F.DueDate, F.Currency, F.Classification, F.StatementLine, F.IssueDate],
  [O.Reverse]: [F.Date, F.Document, F.Description, F.OriginalPosting],
};
/** Fields the server requires; an obligation saved with posting lines also needs the posting fields. */
export function requiredWorkflowFields(operation: WorkflowOperation, lines: boolean): WorkflowField[] {
  switch (operation) {
    case O.Post: return requiredPosting;
    case O.SaveObligation: return [F.Date, F.DueDate, F.Document, F.ObligationKind, F.Counterparty, F.Currency, F.Classification, ...(lines ? [F.Period, F.Description, F.Kind] : [])];
    case O.Reverse: return [F.Date, F.Document, F.Description, F.OriginalPosting];
  }
}
export function workflowChoices(field: WorkflowField): { choices: Record<string, number>; prefix: string } | null {
  if (field === F.Kind) return { choices: { Ordinary: PostingKind.Ordinary, Opening: PostingKind.Opening, Closing: PostingKind.Closing }, prefix: "single-entry-posting-kind" };
  if (field === F.ObligationKind) return { choices: ObligationKind, prefix: "single-entry-obligation-kind" };
  return null;
}
/** A line bound to row values. Obligation lines of a saved obligation default to that obligation, so they leave the item unset. */
export function newWorkflowLine(operation: WorkflowOperation, target: LineTarget): WorkflowLine {
  const own = target === LineTarget.Category || (operation === O.SaveObligation && target === LineTarget.Obligation);
  return { target, item: own ? null : { column_id: "", constant: "" }, category_id: "",
    amount_accounting: { column_id: "", constant: "" }, amount: null, quantity: null, negate: false };
}
/** A new workflow of a table; a saved obligation defaults to `currency`, the profile accounting currency. */
export function newWorkflow(table: string, operation: WorkflowOperation, currency = ""): TableWorkflow {
  const lines = operation === O.Post ? [newWorkflowLine(operation, LineTarget.CashAccount), newWorkflowLine(operation, LineTarget.Category)] : [];
  return { table_id: table, revision: "", enabled: false, operation, posting_column_id: "", lines,
    fields: requiredWorkflowFields(operation, lines.length > 0).map(field => ({ field, value: { column_id: "", constant: field === F.Currency ? currency : field === F.Kind ? String(PostingKind.Ordinary) : "" } })) };
}
export function changeWorkflowOperation(workflow: TableWorkflow, operation: WorkflowOperation, currency = ""): TableWorkflow {
  const draft = newWorkflow(workflow.table_id, operation, currency);
  return { ...draft, revision: workflow.revision, posting_column_id: workflow.posting_column_id, enabled: workflow.enabled };
}
