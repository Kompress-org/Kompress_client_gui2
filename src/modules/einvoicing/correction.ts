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

// Display only. The server marks payment-sensitive changes independently of their XML paths.
export function correctionFieldLabel(path: string) {
  return /^Invoice\/cac:PaymentMeans(?:\[\d+\])?\/cac:PayeeFinancialAccount\/cac:FinancialInstitutionBranch\/cbc:ID$/.test(path)
    ? "einvoicing-correction-provider-id" : null;
}

export function paymentChanged(correction: InvoiceCorrection | null) {
  return !!correction?.changes.some(change => change.payment_sensitive);
}

// An empty token is reserved for ordinary records. Rechecking invalidates confirmation even for the same record.
export function standaloneReviewToken(check: Check, confirmed?: Check): string | null {
  if (check.correction === null) return check.review_sha256 === "" ? "" : null;
  return confirmed === check && validCorrection(check.correction) && sha256.test(check.review_sha256)
    ? check.review_sha256 : null;
}
