import type { Money } from "../../shared/utils/money.ts";
import type { CurrencyConversionOptions } from "../exchange_rates/currencyConversion.ts";
import { correctionFieldLabel, paymentChanged, sameCorrection, validCorrection, type ActivePaymentNotice, type InvoiceCorrection } from "./correction.ts";
import type { OfficialValidation } from "./local_validation/report.ts";
import { Severity } from "./validation.ts";
export { Severity } from "./validation.ts";

export const ReceivedStatus = {
  Unspecified: 0, Pending: 1, Approved: 2, Rejected: 3, Journaled: 4, Blocked: 5, ClosedWithoutPosting: 6, CorrectionAccepted: 10,
} as const;
export type ReceivedStatus = typeof ReceivedStatus[keyof typeof ReceivedStatus];
export const ReceivedAccounting = { Unspecified: 0, Journal: 1, NoImpact: 2, NeedsReview: 3 } as const;
export type ReceivedAccounting = typeof ReceivedAccounting[keyof typeof ReceivedAccounting];
export const ReceivedHistoryKind = {
  Unspecified: 0, Received: 1, Refreshed: 2, Rechecked: 3, Approved: 4, Rejected: 5, Withdrawn: 6, Journaled: 7, ClosedWithoutPosting: 8,
  CorrectionAccepted: 9,
} as const;
export type ReceivedHistoryKind = typeof ReceivedHistoryKind[keyof typeof ReceivedHistoryKind];
export const ReceivedValidation = {
  Unspecified: 0, V1Passed: 1, V1Blocked: 2, UnsupportedVersion: 3, Damaged: 4,
  V2Passed: 5, V2Blocked: 6, V2VatRounding: 7,
  V3Passed: 8, V3Blocked: 9, V3Warnings: 10,
  V5Passed: 14, V5Blocked: 15, V5Warnings: 16,
} as const;
export type ReceivedValidation = typeof ReceivedValidation[keyof typeof ReceivedValidation];
export const ReceivedDecision = { Approve: 1, Reject: 2 } as const;
export type ReceivedDecision = typeof ReceivedDecision[keyof typeof ReceivedDecision];
export const ReceivedKind = { Invoice: 1, CreditNote: 2, Correction: 3 } as const;
export type ReceivedKind = typeof ReceivedKind[keyof typeof ReceivedKind];
export const AdjustmentKind = { Allowance: 1, Charge: 2 } as const;
export type AdjustmentKind = typeof AdjustmentKind[keyof typeof AdjustmentKind];
export const InvoiceRule = {
  Price: 1, Adjustment: 2, LineNet: 3, LineTotal: 4, AllowanceTotal: 5, ChargeTotal: 6,
  Net: 7, VatTaxable: 8, VatTax: 9, VatTotal: 10, Gross: 11, Payable: 12,
} as const;
export type InvoiceRule = typeof InvoiceRule[keyof typeof InvoiceRule];

export type ReceivedDiscrepancy = {
  rule: InvoiceRule; severity: Severity; path: string; line_id: string;
  declared: Money | null; calculated: Money | null; difference: Money | null;
};
export type ReceivedAddress = {
  street: string; additional_street: string; lines: string[]; city: string;
  postal_zone: string; subdivision: string; country: string;
};
export type ReceivedAdjustment = {
  kind: AdjustmentKind; amount: Money | null; base: Money | null; percentage: string;
  reason: string; reason_code: string; vat_category: string; vat_rate: string;
};

export type ReceivedTarget = { profile_name: string; channel: string; id: string };
export type ReceivedReview = ReceivedTarget & { xml_sha256: string; snapshot_sha256: string; review_revision: string };
export type ReceivedHistoryEvent = {
  revision: string; kind: ReceivedHistoryKind; status: ReceivedStatus; validation: ReceivedValidation;
  actor: string; occurred_at: string; reason: string; snapshot_sha256: string; review_error: string;
  vat_acknowledged: boolean; calculation_acknowledged: boolean; journal_id: string | null;
  payment_change_acknowledged: boolean; replaces_payment_correction_id: string | null;
};
export type ReceivedHistoryPage = { events: ReceivedHistoryEvent[]; next_before_revision: string };
export type ReceivedVatDifference = {
  category: string; rate: string; taxable: Money | null; declared: Money | null;
  calculated: Money | null; difference: Money | null;
};
export type ReceivedDocument = {
  id: string; channel: string; provider_document_id: string; document_id: string; document_type_id: string; process_id: string;
  sender_participant_id: string; receiver_participant_id: string; xml_sha256: string; xml_bytes: number;
  snapshot_sha256: string; validation: ReceivedValidation; review_revision: string; accounting: ReceivedAccounting;
  official_validation: OfficialValidation | null;
  correction: InvoiceCorrection | null; correction_original_id: string | null; payment_change_acknowledged: boolean;
  replaces_payment_correction_id: string | null; has_accepted_correction: boolean;
  active_payment_correction_id: string | null; active_payment_correction: InvoiceCorrection | null;
  has_vat_rounding: boolean; vat_differences: ReceivedVatDifference[];
  vat_acknowledged_by: string; vat_acknowledged_at: string;
  has_calculation_warning: boolean; discrepancies: ReceivedDiscrepancy[];
  calculation_acknowledged_by: string; calculation_acknowledged_at: string;
  refreshed_by: string; refreshed_at: string;
  archive_id: string | null; received_at: string; settled: boolean; status: ReceivedStatus;
  decided_by: string; decided_at: string; rejection_reason: string; journal_id: string | null;
  journaled_by: string; journaled_at: string; review_error: string;
};
export type ReceivedLine = {
  id: string; description: string; quantity: string; unit: string; net: Money | null; vat_rate: string;
  unit_price: Money | null; base_quantity: string; vat_category: string;
  gross_price: Money | null; price_discount: Money | null; adjustments: ReceivedAdjustment[];
};
export type ReceivedInvoice = {
  kind: ReceivedKind; number: string; issue_date: string; due_date: string;
  supplier: string; supplier_id: string; customer: string; customer_id: string; currency: string;
  supplier_vat_ids: string[]; customer_vat_ids: string[];
  supplier_address: ReceivedAddress | null; customer_address: ReceivedAddress | null;
  payee_name: string; tax_representative: string; representative_vat_ids: string[];
  representative_address: ReceivedAddress | null; delivery_address: ReceivedAddress | null;
  payments: { code: string; account_id: string; account_name: string; reference: string }[]; adjustments: ReceivedAdjustment[];
  buyer_reference: string; order_reference: string; prior_invoice_numbers: string[];
  vat_breakdown: { category: string; rate: string; taxable: Money | null; tax: Money | null }[];
  allowances: Money | null; charges: Money | null;
  net: Money | null; tax: Money | null; gross: Money | null; payable: Money | null;
  prepaid: Money | null; rounding: Money | null; lines: ReceivedLine[];
};
export type ReceivedDetail = { document: ReceivedDocument | null; xml: string; invoice: ReceivedInvoice | null };
export type ReceivedAllocation = { account: string; amount: Money; description: string };
export type ReceivedJournal = {
  journal_name: string; accounting_date: string; supplier_account: string; allocations: ReceivedAllocation[];
  conversion_options: CurrencyConversionOptions | null;
  conversion_review_sha256: string;
  rounding_account: string;
};
export type ReceivedJournalConversion = {
  source_id: string; rate_date: string;
  original_units: Money | null; accounting_units: Money | null;
  supplier_amount: Money | null; allocation_amounts: Money[]; difference: Money | null;
  review_sha256: string; rounding_account: string;
};
export type ReceivedJournalPreview = {
  accounting_currency: string; conversion: ReceivedJournalConversion | null; vat_differences: ReceivedVatDifference[];
  discrepancies: ReceivedDiscrepancy[];
};

/** Never confirm partial conversions or recalculate the server's signed difference in JavaScript. */
export function journalPreviewStep(currency: string, journal: ReceivedJournal, preview: ReceivedJournalPreview) {
  const { accounting_currency: target, conversion } = preview;
  if (!target) return "invalid";
  if (target === currency) return !conversion && !journal.conversion_options && !journal.rounding_account ? "confirm" : "invalid";
  if (!conversion) return journal.conversion_options || journal.rounding_account ? "invalid" : "select";
  if (!journal.conversion_options || conversion.supplier_amount?.currency !== target
    || conversion.difference?.currency !== target || conversion.allocation_amounts.length !== journal.allocations.length
    || conversion.allocation_amounts.some(value => value.currency !== target)
    || conversion.original_units?.currency !== currency || conversion.accounting_units?.currency !== target) return "invalid";
  if (conversion.rounding_account !== journal.rounding_account) return "invalid";
  const balanced = /^-?0(?:\.0+)?$/.test(conversion.difference.amount);
  if (balanced && journal.rounding_account) return "invalid";
  if (!balanced && !journal.rounding_account) return "imbalance";
  return conversion.review_sha256 ? "confirm" : "invalid";
}

export function sameOriginal(expected: ReceivedDocument, actual: ReceivedDocument | null): actual is ReceivedDocument {
  return actual !== null && expected.id === actual.id && expected.channel === actual.channel
    && !!expected.xml_sha256 && expected.xml_sha256 === actual.xml_sha256;
}

export function reviewTarget(profile_name: string, item: ReceivedDocument): ReceivedReview {
  const { channel, id, xml_sha256, snapshot_sha256, review_revision } = item;
  return { profile_name, channel, id, xml_sha256, snapshot_sha256, review_revision };
}

function validRevision(value: string) {
  return typeof value === "string" && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

function nextRevision(previous: ReceivedDocument, current: ReceivedDocument) {
  return validRevision(previous.review_revision) && validRevision(current.review_revision)
    && BigInt(previous.review_revision) + 1n === BigInt(current.review_revision);
}

// Keep a paged timeline bound to the review being displayed, including repeated identical checks.
export function matchesHistory(item: ReceivedDocument, before: string, page: ReceivedHistoryPage) {
  if (!validRevision(item.review_revision) || (before !== "0" && !validRevision(before)) || !page.events.length) return false;
  const first = page.events[0];
  if (before === "0" && (first.status !== item.status || (item.snapshot_sha256 && first.snapshot_sha256 !== item.snapshot_sha256))) return false;
  if (before === "0" && item.status === ReceivedStatus.CorrectionAccepted && item.snapshot_sha256
    && (first.kind !== ReceivedHistoryKind.CorrectionAccepted || first.payment_change_acknowledged !== item.payment_change_acknowledged
      || first.replaces_payment_correction_id !== item.replaces_payment_correction_id)) return false;
  let expected = before === "0" ? BigInt(item.review_revision) : BigInt(before) - 1n;
  for (const event of page.events) {
    if (expected < 1n || event.revision !== expected.toString()) return false;
    expected--;
  }
  return page.next_before_revision === (expected === 0n ? "0" : (expected + 1n).toString());
}

function sameAmount(a: Money | null, b: Money | null) {
  return !!a && !!b && a.amount === b.amount && a.currency === b.currency;
}

export function sameVatDifferences(expected: ReceivedVatDifference[], actual: ReceivedVatDifference[]) {
  return Array.isArray(expected) && Array.isArray(actual) && expected.length === actual.length && expected.every((row, i) => {
    const other = actual[i];
    return !!row && !!other && row.category === other.category && row.rate === other.rate
      && sameAmount(row.taxable, other.taxable) && sameAmount(row.declared, other.declared)
      && sameAmount(row.calculated, other.calculated) && sameAmount(row.difference, other.difference);
  });
}

export function canConfirmVat(expected: ReceivedVatDifference[], preview: ReceivedVatDifference[], checked: boolean) {
  return sameVatDifferences(expected, preview) && checked === (expected.length > 0);
}

export function sameDiscrepancies(expected: ReceivedDiscrepancy[], actual: ReceivedDiscrepancy[]) {
  return Array.isArray(expected) && Array.isArray(actual) && expected.length === actual.length && expected.every((row, i) => {
    const other = actual[i];
    return !!row && !!other && row.severity === other.severity && row.rule === other.rule
      && row.line_id === other.line_id && row.path === other.path && sameAmount(row.declared, other.declared)
      && sameAmount(row.calculated, other.calculated) && sameAmount(row.difference, other.difference);
  });
}

export function canConfirmCalculations(expected: ReceivedDiscrepancy[], preview: ReceivedDiscrepancy[], checked: boolean) {
  return sameDiscrepancies(expected, preview) && expected.every(row => row.severity === Severity.Warning)
    && checked === (expected.length > 0);
}

/** List rows carry only the warning flag. A verified detail must include the exact supplier VAT groups. */
function validVatReview(item: ReceivedDocument, invoice: ReceivedInvoice) {
  const rows = item.vat_differences;
  if (!Array.isArray(rows)) return false;
  if (item.has_vat_rounding !== (rows.length > 0)) return false;
  if (!rows.length) return true;
  // The snapshot records affected groups in supplier order, skipping unaffected groups.
  const seen = new Set<string>();
  let next = 0;
  for (const group of invoice.vat_breakdown) {
    const key = JSON.stringify([group.category, group.rate]);
    if (seen.has(key)) return false;
    seen.add(key);
    const row = rows[next];
    if (!row || row.category !== group.category || row.rate !== group.rate) continue;
    if (!row.category || !row.rate || !row.difference || !/[1-9]/.test(row.difference.amount)) return false;
    if (!sameAmount(group.taxable, row.taxable) || !sameAmount(group.tax, row.declared)) return false;
    if (![row.taxable, row.declared, row.calculated, row.difference].every(amount =>
      !!amount && amount.currency === invoice.currency && /^-?\d+(?:\.\d+)?$/.test(amount.amount))) return false;
    next++;
  }
  return next === rows.length;
}

export function historicalReview(validation: ReceivedValidation) {
  return validation === ReceivedValidation.V1Passed || validation === ReceivedValidation.V2Passed
    || validation === ReceivedValidation.V2VatRounding;
}

export function isCorrectionReview(validation: ReceivedValidation) {
  return validation === ReceivedValidation.V5Passed || validation === ReceivedValidation.V5Warnings
    || validation === ReceivedValidation.V5Blocked;
}

function validPaymentContext(item: ReceivedDocument) {
  const { active_payment_correction: active, active_payment_correction_id: id, correction } = item;
  if (id === null) return active === null && !item.payment_change_acknowledged;
  if (!validRevision(id) || !validCorrection(active) || !active.changes.every(row => row.payment_sensitive)) return false;
  if (!correction) return item.has_accepted_correction && id !== item.id && active.original_xml_sha256 === item.xml_sha256;
  if (id === item.correction_original_id || id === item.replaces_payment_correction_id
    || active.original_xml_sha256 !== correction.original_xml_sha256 || active.original_number !== correction.original_number
    || active.original_issue_date !== correction.original_issue_date) return false;
  return id !== item.id || (item.payment_change_acknowledged
    && sameCorrection({ ...correction, changes: correction.changes.filter(row => row.payment_sensitive) }, active));
}

function validCorrectionReview(item: ReceivedDocument) {
  const { correction, correction_original_id: originalId, status, replaces_payment_correction_id: prior } = item;
  const accepted = status === ReceivedStatus.CorrectionAccepted;
  if (!validPaymentContext(item)) return false;
  if (prior !== null && (!item.payment_change_acknowledged || !validRevision(prior) || prior === item.id || prior === originalId)) return false;
  if (!isCorrectionReview(item.validation)) {
    return !accepted && correction === null && originalId === null && !item.payment_change_acknowledged;
  }
  if (item.journal_id || (!accepted && status !== ReceivedStatus.Pending && status !== ReceivedStatus.Rejected
    && status !== ReceivedStatus.Blocked)) return false;
  if (correction === null) {
    return item.validation === ReceivedValidation.V5Blocked && status === ReceivedStatus.Blocked && !!item.review_error
      && originalId === null && !item.payment_change_acknowledged;
  }
  return validCorrection(correction) && originalId !== null && validRevision(originalId)
    && originalId !== item.id && correction.original_xml_sha256 !== item.xml_sha256
    && item.payment_change_acknowledged === (accepted && paymentChanged(correction));
}

export function validReview(item: ReceivedDocument, invoice: ReceivedInvoice) {
  const rows = item.discrepancies;
  if (!Array.isArray(rows) || !validVatReview(item, invoice)) return false;
  const correction = isCorrectionReview(item.validation);
  if (!validCorrectionReview(item) || !Object.values(ReceivedKind).includes(invoice.kind)
    || correction !== (invoice.kind === ReceivedKind.Correction)) return false;
  if (item.correction && (invoice.prior_invoice_numbers.length !== 1
    || invoice.prior_invoice_numbers[0] !== item.correction.original_number
    || invoice.number === item.correction.original_number || invoice.issue_date < item.correction.original_issue_date)) return false;
  if (historicalReview(item.validation)) {
    return !rows.length && item.has_calculation_warning === false
      && item.has_vat_rounding === (item.validation === ReceivedValidation.V2VatRounding);
  }
  const errors = (correction && !item.correction) || rows.some(row => row.severity === Severity.Error);
  if (item.has_calculation_warning !== rows.some(row => row.severity === Severity.Warning)) return false;
  const warned = item.has_calculation_warning || item.has_vat_rounding;
  const [passed, warnings, blocked] = correction
    ? [ReceivedValidation.V5Passed, ReceivedValidation.V5Warnings, ReceivedValidation.V5Blocked]
    : [ReceivedValidation.V3Passed, ReceivedValidation.V3Warnings, ReceivedValidation.V3Blocked];
  if (item.validation !== (errors ? blocked : warned ? warnings : passed) || errors !== (item.status === ReceivedStatus.Blocked)) return false;
  const amount = (value: Money | null) => !!value && value.currency === invoice.currency && /^-?\d+(?:\.\d+)?$/.test(value.amount);
  const adjustments = (values: ReceivedAdjustment[]) => Array.isArray(values) && values.every(value =>
    (value.kind === AdjustmentKind.Allowance || value.kind === AdjustmentKind.Charge)
    && amount(value.amount) && (!!value.base === !!value.percentage) && (!value.base || amount(value.base)));
  if (!invoice.lines.length || !adjustments(invoice.adjustments)) return false;
  const lines = new Map<string, ReceivedLine>();
  for (const line of invoice.lines) {
    if (!line.id || lines.has(line.id) || !line.vat_category || !line.base_quantity || !amount(line.unit_price)
      || !amount(line.net) || !adjustments(line.adjustments) || (line.gross_price && !amount(line.gross_price))
      || (line.price_discount && !amount(line.price_discount))) return false;
    lines.set(line.id, line);
  }
  const seen = new Set<string>();
  const nextAdjustment = new Map<string, number>();
  for (const row of rows) {
    if (!Object.values(InvoiceRule).includes(row.rule) || !row.path || seen.has(row.path)
      || !amount(row.declared) || !amount(row.calculated) || !amount(row.difference)
      || !row.difference || !/[1-9]/.test(row.difference.amount)) return false;
    seen.add(row.path);
    if (row.severity !== Severity.Error && (row.severity !== Severity.Warning
      || (row.rule !== InvoiceRule.LineNet && row.rule !== InvoiceRule.Adjustment))) return false;
    const line = lines.get(row.line_id);
    if (row.line_id && !line) return false;
    if (row.rule === InvoiceRule.LineNet && (!line || !sameAmount(line.net, row.declared))) return false;
    if (row.rule === InvoiceRule.Price && (!line || !sameAmount(line.unit_price, row.declared))) return false;
    if (row.rule === InvoiceRule.Adjustment) {
      // The server emits differences in XML order, skipping unaffected percentages and fixed amounts.
      const entries = line?.adjustments ?? invoice.adjustments;
      let index = nextAdjustment.get(row.line_id) ?? 0;
      while (index < entries.length && (!entries[index].percentage || !sameAmount(entries[index].amount, row.declared))) index++;
      if (index === entries.length) return false;
      nextAdjustment.set(row.line_id, index + 1);
    }
  }
  return true;
}

export function sameReview(expected: ReceivedDocument, actual: ReceivedDocument | null): actual is ReceivedDocument {
  return sameOriginal(expected, actual) && !!expected.snapshot_sha256 && expected.snapshot_sha256 === actual.snapshot_sha256
    && expected.validation === actual.validation && expected.has_vat_rounding === actual.has_vat_rounding
    && expected.correction_original_id === actual.correction_original_id && sameCorrection(expected.correction, actual.correction)
    && sameVatDifferences(expected.vat_differences, actual.vat_differences)
    && expected.has_calculation_warning === actual.has_calculation_warning
    && sameDiscrepancies(expected.discrepancies, actual.discrepancies);
}

export function refreshedReview(previous: ReceivedDocument, current: ReceivedDocument) {
  const legacy = previous.status === ReceivedStatus.Pending && historicalReview(previous.validation);
  return sameOriginal(previous, current) && nextRevision(previous, current)
    && (legacy ? previous.snapshot_sha256 !== current.snapshot_sha256 : blockedReview(previous))
    && !!previous.snapshot_sha256 && !!current.snapshot_sha256
    && !!current.refreshed_by && !!current.refreshed_at && current.settled && !current.journal_id && !current.decided_at
    && validCorrectionReview(current)
    && ((current.status === ReceivedStatus.Pending
      && (current.validation === ReceivedValidation.V3Passed || current.validation === ReceivedValidation.V3Warnings
        || current.validation === ReceivedValidation.V5Passed || current.validation === ReceivedValidation.V5Warnings))
      || (current.status === ReceivedStatus.Blocked
        && (current.validation === ReceivedValidation.V3Blocked || current.validation === ReceivedValidation.V5Blocked)));
}

export function changedReview(previous: ReceivedDocument, current: ReceivedDocument, status: ReceivedStatus) {
  return sameReview(previous, current) && nextRevision(previous, current) && current.settled && current.status === status
    && validCorrectionReview(current)
    && (status !== ReceivedStatus.CorrectionAccepted || !paymentChanged(previous.correction)
      || current.replaces_payment_correction_id === previous.active_payment_correction_id)
    && (status === ReceivedStatus.Journaled ? !!current.journal_id : !current.journal_id);
}

export function matchesSelection(selected: ReceivedDocument, detail: ReceivedDocument) {
  if (!detail.snapshot_sha256 || !validRevision(detail.review_revision)) return false;
  if (selected.settled && (selected.review_revision !== detail.review_revision || selected.status !== detail.status)) return false;
  if (selected.snapshot_sha256) return sameReview(selected, detail);
  return sameOriginal(selected, detail) && (!selected.settled || (selected.has_vat_rounding === detail.has_vat_rounding
    && selected.has_calculation_warning === detail.has_calculation_warning));
}

function blockedReview(item: ReceivedDocument) {
  return item.status === ReceivedStatus.Blocked && (item.validation === ReceivedValidation.V1Blocked
    || item.validation === ReceivedValidation.V2Blocked || item.validation === ReceivedValidation.V3Blocked
    || item.validation === ReceivedValidation.V5Blocked);
}

function editableReview(item: ReceivedDocument) {
  return item.settled && !item.journal_id && !!item.xml_sha256 && !!item.snapshot_sha256 && validRevision(item.review_revision);
}

export function canRecheck(item: ReceivedDocument, invoice: ReceivedInvoice | null) {
  return editableReview(item) && blockedReview(item) && !item.decided_by && !item.decided_at
    && (invoice ? validReview(item, invoice) : !item.has_vat_rounding && !item.has_calculation_warning
      && item.discrepancies.length === 0 && item.vat_differences.length === 0);
}

export function canWithdraw(item: ReceivedDocument, invoice: ReceivedInvoice | null) {
  return editableReview(item) && !item.has_accepted_correction
    && (item.status === ReceivedStatus.Approved || item.status === ReceivedStatus.Rejected)
    && !!item.decided_by && !!item.decided_at && !!invoice && validReview(item, invoice);
}

export function validReviewReason(reason: string) {
  const length = Array.from(reason.trim()).length;
  return length > 0 && length <= 1000 && !reason.includes("\0");
}

export function canApprove(item: ReceivedDocument, invoice: ReceivedInvoice | null,
  vatAcknowledged?: ReceivedDocument, calculationsAcknowledged?: ReceivedDocument,
  paymentAcknowledged?: ReceivedDocument, replacementAcknowledged?: ReceivedDocument) {
  return nextStep(item, invoice) === "decide" && (!item.has_vat_rounding || item === vatAcknowledged)
    && (!item.has_calculation_warning || item === calculationsAcknowledged)
    && (!paymentChanged(item.correction) || (item === paymentAcknowledged
      && (!item.active_payment_correction_id || item === replacementAcknowledged)));
}

export function nextStep(item: ReceivedDocument, invoice: ReceivedInvoice | null): "refresh" | "decide" | "journal" | "close" | "review" | null {
  if (!editableReview(item) || !invoice || item.review_error) return null;
  if (!validReview(item, invoice)) return null;
  if (item.status === ReceivedStatus.Pending) return historicalReview(item.validation) ? "refresh" : "decide";
  if (item.has_vat_rounding && (!item.vat_acknowledged_by || !item.vat_acknowledged_at)) return null;
  if (item.has_calculation_warning && (!item.calculation_acknowledged_by || !item.calculation_acknowledged_at)) return null;
  if (item.status !== ReceivedStatus.Approved) return null;
  switch (item.accounting) {
    case ReceivedAccounting.Journal: return "journal";
    case ReceivedAccounting.NoImpact: return "close";
    case ReceivedAccounting.NeedsReview: return "review";
  }
  return null;
}

export function displayMoney(value: Money | null): string {
  return value ? `${value.amount} ${value.currency}` : "…";
}

function signedAmount(value: Money | null) {
  return (value && !value.amount.startsWith("-") ? "+" : "") + displayMoney(value);
}

export function vatComparison(differences: ReceivedVatDifference[]) {
  return {
    labels: ["inbox-category", "inbox-rate", "inbox-taxable", "inbox-vat-declared", "inbox-vat-calculated", "inbox-vat-difference"],
    rows: differences.map(row => [
      row.category, row.rate, displayMoney(row.taxable), displayMoney(row.declared), displayMoney(row.calculated),
      signedAmount(row.difference),
    ]),
  };
}

const ruleLabels: Record<InvoiceRule, string> = {
  [InvoiceRule.Price]: "inbox-unit-price",
  [InvoiceRule.Adjustment]: "inbox-adjustment",
  [InvoiceRule.LineNet]: "inbox-line-net",
  [InvoiceRule.LineTotal]: "inbox-line-total",
  [InvoiceRule.AllowanceTotal]: "inbox-allowances",
  [InvoiceRule.ChargeTotal]: "inbox-charges",
  [InvoiceRule.Net]: "inbox-net",
  [InvoiceRule.VatTaxable]: "inbox-taxable",
  [InvoiceRule.VatTax]: "inbox-category-tax",
  [InvoiceRule.VatTotal]: "inbox-tax",
  [InvoiceRule.Gross]: "inbox-gross",
  [InvoiceRule.Payable]: "inbox-payable",
};

export function calculationComparison(row: ReceivedDiscrepancy) {
  return {
    title: row.severity === Severity.Error ? "inbox-calculation-error" : "inbox-calculation-warning",
    rule: ruleLabels[row.rule],
    amounts: [
      ["inbox-declared", displayMoney(row.declared)],
      ["inbox-calculated", displayMoney(row.calculated)],
      ["inbox-vat-difference", signedAmount(row.difference)],
    ],
  };
}

function address(value: ReceivedAddress | null) {
  if (!value) return "";
  return [value.street, value.additional_street, ...value.lines, [value.postal_zone, value.city].filter(Boolean).join(" "),
    value.subdivision, value.country].filter(Boolean).join(", ");
}

export function invoiceFields(invoice: ReceivedInvoice, date: (value: string) => string,
  t: (key: string) => string = key => key, correction: InvoiceCorrection | null = null, activePayment: ActivePaymentNotice | null = null) {
  const isCorrection = invoice.kind === ReceivedKind.Correction;
  const fields = [
    [isCorrection ? "einvoicing-correction-title" : invoice.kind === ReceivedKind.CreditNote ? "inbox-credit-note" : "inbox-invoice", invoice.number],
    ["qr-scan-field-issue-date", date(invoice.issue_date)], ["qr-scan-field-due-date", date(invoice.due_date)],
    ["inbox-supplier", invoice.supplier], ["inbox-supplier-id", invoice.supplier_id],
    ...invoice.supplier_vat_ids.map(id => ["inbox-supplier-vat", id]),
    ["inbox-supplier-address", address(invoice.supplier_address)],
    ["inbox-customer", invoice.customer], ["inbox-customer-id", invoice.customer_id],
    ...invoice.customer_vat_ids.map(id => ["inbox-customer-vat", id]),
    ["inbox-customer-address", address(invoice.customer_address)],
    ["inbox-delivery-address", address(invoice.delivery_address)],
    ["inbox-representative", invoice.tax_representative],
    ...invoice.representative_vat_ids.map(id => ["inbox-representative-vat", id]),
    ["inbox-representative-address", address(invoice.representative_address)],
    ["inbox-payee", invoice.payee_name],
    ["inbox-buyer-reference", invoice.buyer_reference], ["inbox-order", invoice.order_reference],
    ...invoice.prior_invoice_numbers.map(number => ["inbox-prior", number]),
  ].filter(([, value]) => value);
  const payableLabel = correction ? "einvoicing-correction-payable" : "einvoicing-correction-declared";
  const totals = (["allowances", "charges", "net", "tax", "gross", "prepaid", "rounding", "payable"] as const)
    .filter(key => invoice[key]).map(key => [
      isCorrection && key === "payable" ? payableLabel : `inbox-${key}`, displayMoney(invoice[key]),
    ]);
  const priced = invoice.lines.some(line => line.unit_price);
  const adjustmentLabels = ["inbox-adjustment", "inbox-adjustment-reason", "inbox-adjustment-base",
    "inbox-percentage", "inbox-category", "inbox-rate", "accounting-amount"];
  const optional = (value: Money | null) => value ? displayMoney(value) : "";
  const adjustment = (entry: ReceivedAdjustment) => [
    t(entry.kind === AdjustmentKind.Allowance ? "inbox-allowance" : "inbox-charge"),
    [entry.reason_code, entry.reason].filter(Boolean).join(" · "), optional(entry.base), entry.percentage,
    entry.vat_category, entry.vat_rate, displayMoney(entry.amount),
  ];
  const tables = [
    { title: "inbox-payments", labels: ["inbox-payment-code", "inbox-account-name", "inbox-payment-account", "inbox-payment-reference"],
      rows: invoice.payments.map(payment => [payment.code, payment.account_name, payment.account_id, payment.reference]) },
    { title: "inbox-lines", highlightLines: true, labels: ["inbox-line", "td-col-description", "inventory-quantity",
      ...(priced ? ["inbox-unit-price", "inbox-price-base", "inbox-category"] : []), "inbox-rate", "inbox-net"],
      rows: invoice.lines.map(line => [line.id, line.description, `${line.quantity} ${line.unit}`,
        ...(priced ? [displayMoney(line.unit_price), `${line.base_quantity} ${line.unit}`, line.vat_category] : []),
        line.vat_rate, displayMoney(line.net)]) },
    { title: "inbox-price-discounts", labels: ["inbox-line", "inbox-price-before", "inbox-price-discount", "inbox-unit-price"],
      rows: invoice.lines.filter(line => line.price_discount || line.gross_price).map(line => [
        line.id, optional(line.gross_price), optional(line.price_discount), displayMoney(line.unit_price),
      ]) },
    { title: "inbox-line-adjustments", labels: ["inbox-line", ...adjustmentLabels],
      rows: invoice.lines.flatMap(line => line.adjustments.map(entry => [line.id, ...adjustment(entry)])) },
    { title: "inbox-document-adjustments", labels: adjustmentLabels, rows: invoice.adjustments.map(adjustment) },
    { title: "inbox-vat", labels: ["inbox-category", "inbox-rate", "inbox-taxable", "inbox-tax"],
      rows: invoice.vat_breakdown.map(vat => [vat.category, vat.rate, displayMoney(vat.taxable), displayMoney(vat.tax)]) },
  ].filter(table => table.rows.length);
  return { fields, totals, tables, isCorrection, correction, activePayment, originalDate: correction ? date(correction.original_issue_date) : "" };
}

// Each supplier value occupies a marked block in the plain text PDF. Only trusted labels start at column one.
export function invoicePdfText(view: ReturnType<typeof invoiceFields>, digest: string, t: (key: string) => string,
  differences: ReceivedVatDifference[] = [], discrepancies: ReceivedDiscrepancy[] = []): string {
  const lines = [t("inbox-generated"), ""];
  function field(label: string, value: string) {
    let line = label + "  | ";
    let width = line.length;
    for (const char of value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")) {
      const size = char.codePointAt(0)! > 0x2fff ? 2 : 1;
      if (width + size > 72) {
        lines.push(line);
        line = "  | ";
        width = line.length;
      }
      line += char;
      width += size;
    }
    lines.push(line);
  }
  if (view.activePayment) {
    field(t("einvoicing-correction-active"), "#" + view.activePayment.id);
    field(t("einvoicing-correction-receipt"), t(view.activePayment.message));
    lines.push("");
  }
  if (view.isCorrection) {
    const correction = view.correction;
    field(t("einvoicing-correction-title"), t(correction ? "einvoicing-correction-effect" : "einvoicing-correction-incomplete"));
    if (correction) {
      field(t("inbox-prior"), correction.original_number);
      field(t("qr-scan-field-issue-date"), view.originalDate);
      field("XML SHA-256", correction.original_xml_sha256);
      if (paymentChanged(correction)) field(t("einvoicing-correction-payment"), t("einvoicing-correction-payment-warning"));
      for (const change of correction.changes) {
        lines.push("");
        const label = correctionFieldLabel(change.path);
        if (label) lines.push(t(label));
        field(t(change.payment_sensitive ? "einvoicing-correction-payment" : "einvoicing-correction-field"), change.path);
        field(t("einvoicing-correction-before"), change.before || t("einvoicing-correction-empty"));
        field(t("einvoicing-correction-after"), change.after || t("einvoicing-correction-empty"));
      }
    }
    lines.push("");
  }
  for (const row of discrepancies) {
    const comparison = calculationComparison(row);
    lines.push(t(comparison.title));
    if (row.line_id) field(t("inbox-line"), row.line_id);
    field(t(comparison.rule), row.path);
    for (const [label, value] of comparison.amounts) field(t(label), value);
    lines.push("");
  }
  if (differences.length) {
    const comparison = vatComparison(differences);
    field(t("inbox-vat-warning"), t("inbox-vat-preserved"));
    for (const row of comparison.rows) {
      lines.push("");
      row.forEach((value, i) => field(t(comparison.labels[i]), value));
    }
    lines.push("");
  }
  for (const [label, value] of view.fields) field(t(label), value);
  field("SHA-256", digest);
  for (const table of view.tables) {
    lines.push("", t(table.title));
    for (const row of table.rows) {
      lines.push("");
      row.forEach((value, i) => field(t(table.labels[i]), value));
    }
  }
  lines.push("");
  for (const [label, value] of view.totals) field(t(label), value);
  return lines.join("\n");
}

export function journalSides(invoice: ReceivedInvoice) {
  const { gross, kind, currency } = invoice;
  if (!gross || gross.currency !== currency || !/^-?\d+(?:\.\d+)?$/.test(gross.amount) || !/[1-9]/.test(gross.amount)
    || (kind !== ReceivedKind.Invoice && kind !== ReceivedKind.CreditNote)) return null;
  // The ledger records negative movements on their original side.
  const creditSupplier = kind === ReceivedKind.Invoice;
  return {
    supplier: creditSupplier ? "accounting-credit" : "accounting-debit",
    allocation: creditSupplier ? "accounting-debit" : "accounting-credit",
    total: gross,
  };
}

export function initialAllocations(invoice: ReceivedInvoice, total: Money, expense: string, vat: string): ReceivedAllocation[] {
  const { net, tax } = invoice;
  if (!net || !tax || ![net, tax].every(value => value.currency === total.currency && /[1-9]/.test(value.amount)
    && value.amount.startsWith("-") === total.amount.startsWith("-"))) {
    return [{ account: "", description: expense, amount: total }];
  }
  return [
    { account: "", description: expense, amount: net },
    { account: "", description: vat, amount: tax },
  ];
}

/** The server pads gross to its currency precision. Compare against the shared Rust money sum. */
export function validAllocations(lines: ReceivedAllocation[], supplier: string, total: Money, sum: string): boolean {
  const decimals = total.amount.split(".")[1]?.length ?? 0;
  return lines.length > 0 && sum === total.amount && lines.every(({ amount, account }) =>
    !!account.trim() && account.trim() !== supplier.trim() && amount.currency === total.currency && /^-?\d+(?:\.\d+)?$/.test(amount.amount)
    && amount.amount.startsWith("-") === total.amount.startsWith("-")
    && /[1-9]/.test(amount.amount) && (amount.amount.split(".")[1]?.length ?? 0) <= decimals);
}

/** Format the confirmation with the shared money formatter, keeping each entered scale for posting. */
export async function allocationLabels(lines: ReceivedAllocation[], moneySum: (currency: string, amounts: string[]) => Promise<string>) {
  return Promise.all(lines.map(async ({ amount }) => {
    const padded = await moneySum(amount.currency, [amount.amount]);
    return displayMoney({ amount: padded, currency: amount.currency });
  }));
}
