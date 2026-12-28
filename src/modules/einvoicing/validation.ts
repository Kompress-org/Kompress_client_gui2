import type { Check } from "./api.ts";
import type { RecordStatus } from "../../records/lib/lifecycle.ts";

export const Severity = { Error: 1, Warning: 2 } as const;
export type Severity = typeof Severity[keyof typeof Severity];
export const RowFreezeState = { Open: 1, Frozen: 2, Sealed: 3 } as const;

export async function approveInvoiceCheck(
  enabled: boolean,
  previous: Pick<Check, "can_send" | "freeze_state" | "already_sent"> | null,
  status: () => Promise<Pick<RecordStatus, "state" | "revision" | "retired"> | undefined>,
  confirm: () => Promise<boolean>,
  current: () => boolean,
) {
  if (!enabled) return current();
  const row = await status();
  if (!current()) return false;
  if (row?.state === "locked" || row?.state === "sealed" || row?.retired) return true;
  // Only a draft following another record can pass a check and still be open.
  if (previous?.can_send && !previous.already_sent && previous.freeze_state === RowFreezeState.Open) return true;
  if (!await confirm() || !current()) return false;
  if (row && row.revision !== "0" && (await status())?.revision !== row.revision) {
    throw { i18n_key: "row-status-stale" };
  }
  return current();
}

export type Findings = Pick<Check, "issues" | "provider_findings_omitted">;

export function hasFindings(check: Findings) {
  return check.issues.length > 0 || check.provider_findings_omitted > 0;
}

/** The server decides which checks are mandatory for the selected document. */
export function checkActions(
  check: Pick<Check, "can_send" | "freeze_state" | "requires_provider_validation" | "already_sent"> | null,
  channelEnabled: boolean,
) {
  const canSend = channelEnabled && check?.can_send === true && !check.already_sent
    && (check.freeze_state === RowFreezeState.Frozen || check.freeze_state === RowFreezeState.Sealed);
  return {
    canSend,
    showProviderCheck: canSend && check.requires_provider_validation,
    editableDraft: check?.freeze_state === RowFreezeState.Open && !check.already_sent,
  };
}
