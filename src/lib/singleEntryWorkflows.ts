import { LineTarget, ObligationClass, ObligationKind, PostingKind, StatementItem, TaxCategory, WorkflowField as F, WorkflowOperation as O, type TableWorkflow, type WorkflowField, type WorkflowLine, type WorkflowOperation } from "./singleEntryAccounting";

const posting = [F.Period, F.Date, F.Document, F.Description, F.Kind, F.RateEvidence];
const requiredPosting = [F.Period, F.Date, F.Document, F.Kind];
export const workflowFields: Record<WorkflowOperation, WorkflowField[]> = {
  [O.Post]: posting,
  [O.SaveObligation]: [...posting, F.ObligationKind, F.Counterparty, F.DueDate, F.Currency, F.Classification, F.StatementItem],
  [O.Reverse]: [F.Date, F.Document, F.Description, F.OriginalPosting],
};
/** Fields the server requires; an obligation saved with posting lines also needs the posting fields. */
export function requiredWorkflowFields(operation: WorkflowOperation, lines: boolean): WorkflowField[] {
  switch (operation) {
    case O.Post: return requiredPosting;
    case O.SaveObligation: return [F.Date, F.DueDate, F.Document, F.ObligationKind, F.Counterparty, F.Currency, F.Classification, ...(lines ? [F.Period, F.Kind] : [])];
    case O.Reverse: return [F.Date, F.Document, F.Description, F.OriginalPosting];
  }
}
export function workflowChoices(field: WorkflowField): { choices: Record<string, number>; prefix: string } | null {
  if (field === F.Kind) return { choices: { Ordinary: PostingKind.Ordinary, Opening: PostingKind.Opening, Closing: PostingKind.Closing }, prefix: "single-entry-posting-kind" };
  if (field === F.ObligationKind) return { choices: ObligationKind, prefix: "single-entry-obligation-kind" };
  if (field === F.Classification) return { choices: ObligationClass, prefix: "single-entry-obligation-class" };
  if (field === F.StatementItem) return { choices: { Receivables: StatementItem.Receivables, FinancialAssets: StatementItem.FinancialAssets, OtherShortTermFinancialAssets: StatementItem.OtherShortTermFinancialAssets, Payables: StatementItem.Payables, Loans: StatementItem.Loans }, prefix: "single-entry-statement" };
  return null;
}
/** A line bound to row values. Obligation lines of a saved obligation default to that obligation, so they leave the item unset. */
export function newWorkflowLine(operation: WorkflowOperation, target: LineTarget): WorkflowLine {
  const own = target === LineTarget.TaxCategory || (operation === O.SaveObligation && target === LineTarget.Obligation);
  return { target, item: own ? null : { column_id: "", constant: "" }, category: target === LineTarget.TaxCategory ? TaxCategory.ProductsAndServices : 0,
    amount_eur: { column_id: "", constant: "" }, amount: null, quantity: null, negate: false };
}
export function newWorkflow(table: string, operation: WorkflowOperation): TableWorkflow {
  const lines = operation === O.Post ? [newWorkflowLine(operation, LineTarget.CashAccount), newWorkflowLine(operation, LineTarget.TaxCategory)] : [];
  return { table_id: table, revision: "", enabled: false, operation, posting_column_id: "", lines,
    fields: requiredWorkflowFields(operation, lines.length > 0).map(field => ({ field, value: { column_id: "", constant: field === F.Currency ? "EUR" : field === F.Kind ? String(PostingKind.Ordinary) : "" } })) };
}
export function changeWorkflowOperation(workflow: TableWorkflow, operation: WorkflowOperation): TableWorkflow {
  const draft = newWorkflow(workflow.table_id, operation);
  return { ...draft, revision: workflow.revision, posting_column_id: workflow.posting_column_id, enabled: workflow.enabled };
}
