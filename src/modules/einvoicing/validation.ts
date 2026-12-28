import type { Check, PreparedInvoice } from "./api.ts";
import { normalizeRecordVersion } from "../../records/lib/openExactRecord.ts";
import type { RecordStatus } from "../../records/lib/lifecycle.ts";

export const Severity = { Error: 1, Warning: 2 } as const;
export type Severity = typeof Severity[keyof typeof Severity];
export const RowFreezeState = { Open: 1, Frozen: 2, Sealed: 3 } as const;

type Invoice = Pick<PreparedInvoice, "record_id" | "number" | "customer">;
type Status = Pick<RecordStatus, "state" | "revision" | "retired">;
type Result = Pick<Check, "can_send" | "freeze_state" | "already_sent">;
export type CheckedInvoice<T extends Result = Check> = { source: object; revision?: string; check: T };

export function invoiceCheckTitle(invoice: Invoice, tr: (key: string, args?: { number: string }) => string) {
  const number = invoice.number.trim();
  const title = number ? tr("einvoicing-check-lock-title", { number }) : tr("einvoicing-check");
  return [title, invoice.customer.trim()].filter(Boolean).join(" · ");
}

export async function runInvoiceCheck<T extends Result>({ source, invoice, previous, status, confirm, current, check }: {
  source: object; invoice: Invoice; previous?: CheckedInvoice<T>;
  status: () => Promise<Status | undefined>; confirm: () => Promise<boolean>;
  current: () => boolean; check: (id: number) => Promise<T>;
}): Promise<CheckedInvoice<T> | undefined> {
  const id = Number(invoice.record_id);
  if (!Number.isSafeInteger(id) || id <= 0 || String(id) !== invoice.record_id) throw { i18n_key: "einvoicing-check-invalid-id" };
  const row = await status();
  if (!current()) return;
  const revision = normalizeRecordVersion(row?.revision) ?? undefined;
  const following = row?.state === "open" && revision && previous?.source === source && previous.revision === revision
    && previous.check.can_send && !previous.check.already_sent && previous.check.freeze_state === RowFreezeState.Open;
  if (!following && row?.state !== "locked" && row?.state !== "sealed" && !row?.retired) {
    if (!await confirm() || !current()) return;
    const latest = await status();
    if (!current()) return;
    if (row?.revision !== latest?.revision || row?.state !== latest?.state || row?.retired !== latest?.retired) {
      throw { i18n_key: "row-status-stale" };
    }
  }
  const result = await check(id);
  if (current()) return { source, revision, check: result };
}

export type Findings = Pick<Check, "issues" | "provider_findings_omitted">;

export function hasFindings(check: Findings) {
  return check.issues.length > 0 || check.provider_findings_omitted > 0;
}

/** The server alone decides whether the document can be sent. An invoice that still follows its order stays open. */
export function checkActions(
  check: Pick<Check, "can_send" | "freeze_state" | "requires_provider_validation" | "already_sent"> | null,
  channelEnabled: boolean,
) {
  const canSend = channelEnabled && check?.can_send === true;
  return {
    canSend,
    showProviderCheck: canSend && check.requires_provider_validation,
    editableDraft: check?.freeze_state === RowFreezeState.Open && !check.already_sent,
  };
}
