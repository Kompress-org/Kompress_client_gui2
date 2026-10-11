import { ClosingCase, EntryKind, ObligationClass, ObligationKind, RegisterMovementKind, StatementItem, WorkflowField as F, WorkflowOperation as O, type TableWorkflow, type WorkflowField, type WorkflowOperation } from "./singleEntryAccounting";

const entry = [F.Period, F.Date, F.Document, F.Description, F.Kind, F.CashAccount, F.Amount, F.AmountEur, F.ExchangeRate, F.RateEvidence, F.TransferReference, F.ClosingCase];
export const workflowFields: Record<WorkflowOperation, WorkflowField[]> = {
  [O.PostEntry]: entry,
  [O.SaveObligation]: [F.Date, F.DueDate, F.Document, F.Description, F.Kind, F.Counterparty, F.Currency, F.Amount, F.AmountEur, F.ExchangeRate, F.RateEvidence, F.Classification, F.StatementItem, F.OpeningPeriod],
  [O.SettleObligation]: [...entry, F.Obligation, F.Revision, F.SettledAmount],
  [O.PostRegisterMovement]: [F.Period, F.Date, F.Document, F.Description, F.Kind, F.RegisterItem, F.Quantity, F.AmountEur, F.ClosingCase],
  [O.ReverseEntry]: [F.Date, F.Document, F.Description, F.OriginalEntry],
};
export const requiredWorkflowFields: Record<WorkflowOperation, WorkflowField[]> = {
  [O.PostEntry]: [F.Period, F.Date, F.Document, F.Kind, F.Amount, F.AmountEur, F.ExchangeRate],
  [O.SaveObligation]: [F.Date, F.DueDate, F.Document, F.Kind, F.Counterparty, F.Currency, F.Amount, F.AmountEur, F.ExchangeRate, F.Classification],
  [O.SettleObligation]: [F.Period, F.Date, F.Document, F.Kind, F.Amount, F.AmountEur, F.ExchangeRate, F.Obligation, F.Revision, F.SettledAmount],
  [O.PostRegisterMovement]: [F.Period, F.Date, F.Document, F.Description, F.Kind, F.RegisterItem, F.Quantity, F.AmountEur],
  [O.ReverseEntry]: [F.Date, F.Document, F.Description, F.OriginalEntry],
};
export function workflowChoices(operation: WorkflowOperation, field: WorkflowField): { choices: Record<string, number>; prefix: string } | null {
  if (field === F.Classification) return { choices: ObligationClass, prefix: "single-entry-obligation-class" };
  if (field === F.StatementItem) return { choices: { Receivables: StatementItem.Receivables, FinancialAssets: StatementItem.FinancialAssets, OtherShortTermFinancialAssets: StatementItem.OtherShortTermFinancialAssets, Payables: StatementItem.Payables, Loans: StatementItem.Loans }, prefix: "single-entry-statement" };
  if (field === F.ClosingCase) return { choices: ClosingCase, prefix: "single-entry-closing-case" };
  if (field !== F.Kind) return null;
  if (operation === O.SaveObligation) return { choices: ObligationKind, prefix: "single-entry-obligation-kind" };
  if (operation === O.PostRegisterMovement) return { choices: RegisterMovementKind, prefix: "single-entry-movement-kind" };
  if (operation === O.SettleObligation) return { choices: { Receipt: EntryKind.Receipt, Payment: EntryKind.Payment, NoncashSettlement: EntryKind.NoncashSettlement }, prefix: "single-entry-entry-kind" };
  return { choices: { Receipt: EntryKind.Receipt, Payment: EntryKind.Payment, TransferOut: EntryKind.TransferOut, TransferIn: EntryKind.TransferIn, ClosingAdjustment: EntryKind.ClosingAdjustment, OpeningBalance: EntryKind.OpeningBalance, CurrencyRevaluation: EntryKind.CurrencyRevaluation, OpeningTransfer: EntryKind.OpeningTransfer, TransferAdjustment: EntryKind.TransferAdjustment }, prefix: "single-entry-entry-kind" };
}
export function newWorkflow(table: string, operation: WorkflowOperation): TableWorkflow {
  return { table_id: table, revision: "", enabled: false, operation, posting_column_id: "", fields: requiredWorkflowFields[operation].map(field => ({ field, value: { column_id: "", constant: field === F.ExchangeRate ? "1" : field === F.Currency ? "EUR" : "" } })), allocations: [] };
}
export function changeWorkflowOperation(workflow: TableWorkflow, operation: WorkflowOperation): TableWorkflow {
  const draft = newWorkflow(workflow.table_id, operation);
  return { ...draft, revision: workflow.revision, posting_column_id: workflow.posting_column_id, enabled: workflow.enabled };
}
