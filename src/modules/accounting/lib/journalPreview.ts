import type { RowRevision } from "@/records/lib/rowRevision";
import { translate as tr } from "@/i18n";
import { journalShortfall } from "./accountingWorkspace.ts";
export type RecordLedgerIdentity = {
  profile: string;
  table: string;
  recordId: string;
  rowRevision: RowRevision;
  journalId: string | null;
};

export type JournalSide = "debit" | "credit" | "unknown";

export type JournalPreviewLine = {
  id: string;
  lineNumber: number;
  side: JournalSide;
  account: string;
  amount: string;
  description: string;
  sourceTableName: string;
  sourceRecordId: string;
  sourceRowRevision: string;
  originalAmount: string;
  postingDate: string;
  originalCurrency: string;
  conversionEvidenceId: string;
  conversionTableDefinitionId: string;
};

export type JournalPreview = {
  id: string;
  name: string;
  accountingPeriodId: string;
  periodStart: string;
  periodEnd: string;
  currency: string;
  description: string;
  totalDebit: string;
  totalCredit: string;
  balance: string;
  closed: boolean;
  lines: JournalPreviewLine[];
};

const value = (object: any, snake: string, camel: string = snake) => object?.[snake] ?? object?.[camel];
const text = (input: unknown) => input == null ? "" : String(input);

function journalSide(input: unknown): JournalSide {
  if (input === 1) return "debit";
  if (input === 2) return "credit";
  const normalized = text(input).trim().toUpperCase();
  if (normalized === "1" || normalized === "DEBIT" || normalized === "JOURNAL_SIDE_DEBIT" || normalized === "JOURNALSIDEDEBIT") return "debit";
  if (normalized === "2" || normalized === "CREDIT" || normalized === "JOURNAL_SIDE_CREDIT" || normalized === "JOURNALSIDECREDIT") return "credit";
  return "unknown";
}

export function journalSideLabel(side: JournalSide): string {
  return side === "debit" ? tr("gui-debit") : side === "credit" ? tr("gui-credit") : tr("ui-unknown");
}

export function journalDifference(journal: Pick<JournalPreview, "balance" | "currency">) {
  const missing = journalShortfall(journal.balance);
  if (!missing || !journal.currency) return tr("accounting-journal-balance-unknown");
  return tr(missing.side === "debit" ? "accounting-short-debit" : "accounting-short-credit",
    { amount: missing.amount, currency: journal.currency });
}

export function journalIdFromRecordResponse(response: any): string | null {
  const row = response?.row ?? response;
  const records = row?.module_records;
  if (!Array.isArray(records)) return null;
  const posting = records.find((record: any) => record.module_id === "accounting" && record.table_name === "journal_books");
  const raw = posting?.record_id;
  if (typeof raw === "number" && !Number.isSafeInteger(raw)) return null;
  const normalized = text(raw).trim();
  return /^[1-9]\d*$/.test(normalized) ? normalized : null;
}

export function recordLedgerKey(identity: Omit<RecordLedgerIdentity, "journalId">): string {
  return `${identity.profile}\0${identity.table}\0${identity.recordId}\0${identity.rowRevision}`;
}

export function canPreviewJournal(identity: RecordLedgerIdentity | null, current: Omit<RecordLedgerIdentity, "journalId">, dirty: boolean, isNew: boolean): boolean {
  return !dirty && !isNew && !!identity?.journalId && recordLedgerKey(identity) === recordLedgerKey(current);
}

export function normalizeJournalResponse(response: any): JournalPreview {
  const lines = Array.isArray(response?.lines) ? response.lines : [];
  return {
    id: text(response?.id),
    name: text(value(response, "journal_name", "journalName")),
    accountingPeriodId: text(value(response, "accounting_period_id", "accountingPeriodId")),
    periodStart: text(value(response, "period_start", "periodStart")),
    periodEnd: text(value(response, "period_end", "periodEnd")),
    currency: text(response?.currency),
    description: text(response?.description),
    totalDebit: text(value(response, "total_debit", "totalDebit")?.amount),
    totalCredit: text(value(response, "total_credit", "totalCredit")?.amount),
    balance: text(response?.balance?.amount),
    closed: response?.closed === true,
    lines: lines.filter((line: any) => line?.deleted !== true).map((line: any) => ({
      id: text(line?.id),
      lineNumber: Number(value(line, "line_number", "lineNumber")) || 0,
      side: journalSide(line?.side),
      account: text(line?.account),
      amount: text(line?.amount?.amount),
      description: text(line?.description),
      sourceTableName: text(value(line, "source_table_name", "sourceTableName")),
      sourceRecordId: text(value(line, "source_record_id", "sourceRecordId")),
      sourceRowRevision: text(value(line, "source_row_revision", "sourceRowRevision")),
      originalAmount: text(line?.original?.amount),
      postingDate: text(value(line, "posting_date", "postingDate")),
      originalCurrency: text(line?.original?.currency),
      conversionEvidenceId: text(value(line, "conversion_evidence_id", "conversionEvidenceId")),
      conversionTableDefinitionId: text(line?.conversion_table_definition_id),
    })),
  };
}
