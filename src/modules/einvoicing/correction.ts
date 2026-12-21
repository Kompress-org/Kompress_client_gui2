import { isCanonicalDate } from "../../shared/temporal/temporalCalendar.ts";
import type { Check } from "./api.ts";

export type InvoiceCorrection = {
  original_number: string;
  original_issue_date: string;
  original_xml_sha256: string;
  changes: { path: string; before: string; after: string; payment_sensitive: boolean }[];
};

const sha256 = /^[0-9a-f]{64}$/;

export function validCorrection(value: InvoiceCorrection | null): value is InvoiceCorrection {
  return !!value && typeof value.original_number === "string" && !!value.original_number.trim()
    && isCanonicalDate(value.original_issue_date) && sha256.test(value.original_xml_sha256)
    && Array.isArray(value.changes) && value.changes.length > 0
    && value.changes.every(row => !!row && typeof row.path === "string" && !!row.path.trim()
      && typeof row.before === "string" && typeof row.after === "string" && row.before !== row.after
      && typeof row.payment_sensitive === "boolean");
}

export function sameCorrection(expected: InvoiceCorrection | null, actual: InvoiceCorrection | null) {
  if (expected === null) return actual === null;
  return validCorrection(expected) && validCorrection(actual)
    && expected.original_number === actual.original_number && expected.original_issue_date === actual.original_issue_date
    && expected.original_xml_sha256 === actual.original_xml_sha256 && expected.changes.length === actual.changes.length
    && expected.changes.every((row, i) => {
      const other = actual.changes[i];
      return row.path === other.path && row.before === other.before && row.after === other.after
        && row.payment_sensitive === other.payment_sensitive;
    });
}

// Display only. The server marks payment-sensitive changes independently of their XML paths.
export function correctionFieldLabel(path: string) {
  return /^Invoice\/cac:PaymentMeans(?:\[\d+\])?\/cac:PayeeFinancialAccount\/cac:FinancialInstitutionBranch\/cbc:ID$/.test(path)
    ? "einvoicing-correction-provider-id" : null;
}

export function paymentChanged(correction: InvoiceCorrection | null) {
  return !!correction?.changes.some(change => change.payment_sensitive);
}

export type ActivePaymentNotice = { id: string; message: string };

export function activePaymentNotice(receiptId: string, activeId: string): ActivePaymentNotice {
  return { id: activeId, message: receiptId === activeId ? "einvoicing-correction-active-here" : "einvoicing-correction-source" };
}

// Both comparisons start at the same 380. A field absent from the replacement returns to its original value.
export function paymentComparison(active: InvoiceCorrection, replacement: InvoiceCorrection | null) {
  const payments = (value: InvoiceCorrection) => new Map(value.changes.filter(row => row.payment_sensitive)
    .map(row => [row.path, row] as const));
  const current = payments(active);
  const proposed = replacement && payments(replacement);
  const rows = [...current.values()].map(row => ({
    path: row.path, current: row.after, proposed: proposed?.get(row.path)?.after ?? row.before,
    restored: !!proposed && !proposed.has(row.path),
  }));
  for (const row of proposed?.values() ?? []) {
    if (!current.has(row.path)) rows.push({ path: row.path, current: row.before, proposed: row.after, restored: false });
  }
  return rows;
}

// An empty token is reserved for ordinary records. Rechecking invalidates confirmation even for the same record.
export function standaloneReviewToken(check: Check, confirmed?: Check): string | null {
  if (check.correction === null) return check.review_sha256 === "" ? "" : null;
  return confirmed === check && validCorrection(check.correction) && sha256.test(check.review_sha256)
    ? check.review_sha256 : null;
}
