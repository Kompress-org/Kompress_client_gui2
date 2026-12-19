import type { Money } from "../../shared/utils/money.ts";
import type { CurrencyConversionOptions } from "../exchange_rates/currencyConversion.ts";

export const ReceivedStatus = { Unspecified: 0, Pending: 1, Approved: 2, Rejected: 3, Journaled: 4, Blocked: 5 } as const;
export type ReceivedStatus = typeof ReceivedStatus[keyof typeof ReceivedStatus];
export const ReceivedValidation = { Unspecified: 0, V1Passed: 1, V1Blocked: 2, UnsupportedVersion: 3, Damaged: 4 } as const;
export type ReceivedValidation = typeof ReceivedValidation[keyof typeof ReceivedValidation];
export const ReceivedDecision = { Approve: 1, Reject: 2 } as const;
export type ReceivedDecision = typeof ReceivedDecision[keyof typeof ReceivedDecision];
export const ReceivedKind = { Invoice: 1, CreditNote: 2 } as const;
export type ReceivedKind = typeof ReceivedKind[keyof typeof ReceivedKind];

export type ReceivedTarget = { profile_name: string; channel: string; id: string };
export type ReceivedDocument = {
  id: string; channel: string; provider_document_id: string; document_id: string; document_type_id: string; process_id: string;
  sender_participant_id: string; receiver_participant_id: string; xml_sha256: string; xml_bytes: number;
  snapshot_sha256: string; validation: ReceivedValidation;
  archive_id: string | null; received_at: string; settled: boolean; status: ReceivedStatus;
  decided_by: string; decided_at: string; rejection_reason: string; journal_id: string | null;
  journaled_by: string; journaled_at: string; review_error: string;
};
export type ReceivedLine = {
  id: string; description: string; quantity: string; unit: string; net: Money | null; vat_rate: string;
};
export type ReceivedInvoice = {
  kind: ReceivedKind; number: string; issue_date: string; due_date: string;
  supplier: string; supplier_id: string; customer: string; customer_id: string; currency: string;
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
export type ReceivedJournalPreview = { accounting_currency: string; conversion: ReceivedJournalConversion | null };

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

export function sameReview(expected: ReceivedDocument, actual: ReceivedDocument | null): actual is ReceivedDocument {
  return sameOriginal(expected, actual) && !!expected.snapshot_sha256
    && expected.snapshot_sha256 === actual.snapshot_sha256 && expected.validation === actual.validation;
}

export function nextStep(item: ReceivedDocument, invoice: ReceivedInvoice | null): "decide" | "journal" | null {
  if (item.validation !== ReceivedValidation.V1Passed || !item.snapshot_sha256) return null;
  if (!item.settled || !invoice || item.review_error || item.journal_id || !item.xml_sha256) return null;
  if (item.status === ReceivedStatus.Pending) return "decide";
  if (item.status === ReceivedStatus.Approved) return "journal";
  return null;
}

export function displayMoney(value: Money | null): string {
  return value ? `${value.amount} ${value.currency}` : "…";
}

export function invoiceFields(invoice: ReceivedInvoice, date: (value: string) => string) {
  const fields = [
    [invoice.kind === ReceivedKind.CreditNote ? "inbox-credit-note" : "inbox-invoice", invoice.number],
    ["qr-scan-field-issue-date", date(invoice.issue_date)], ["qr-scan-field-due-date", date(invoice.due_date)],
    ["inbox-supplier", invoice.supplier], ["inbox-supplier-id", invoice.supplier_id],
    ["inbox-customer", invoice.customer], ["inbox-customer-id", invoice.customer_id],
    ["inbox-buyer-reference", invoice.buyer_reference], ["inbox-order", invoice.order_reference],
    ...invoice.prior_invoice_numbers.map(number => ["inbox-prior", number]),
  ].filter(([, value]) => value);
  const totals = (["allowances", "charges", "net", "tax", "gross", "prepaid", "rounding", "payable"] as const)
    .filter(key => invoice[key]).map(key => [`inbox-${key}`, displayMoney(invoice[key])]);
  const tables = [
    { title: "inbox-lines", labels: ["inbox-line", "td-col-description", "inventory-quantity", "inbox-rate", "inbox-net"],
      rows: invoice.lines.map(line => [line.id, line.description, `${line.quantity} ${line.unit}`, line.vat_rate, displayMoney(line.net)]) },
    { title: "inbox-vat", labels: ["inbox-category", "inbox-rate", "inbox-taxable", "inbox-tax"],
      rows: invoice.vat_breakdown.map(vat => [vat.category, vat.rate, displayMoney(vat.taxable), displayMoney(vat.tax)]) },
  ].filter(table => table.rows.length);
  return { fields, totals, tables };
}

// Each supplier value occupies a marked block in the plain text PDF. Only trusted labels start at column one.
export function invoicePdfText(view: ReturnType<typeof invoiceFields>, digest: string, t: (key: string) => string): string {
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
