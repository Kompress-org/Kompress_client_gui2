import type { Check } from "./api.ts";

export const Severity = { Error: 1, Warning: 2 } as const;
export type Severity = typeof Severity[keyof typeof Severity];
export const RowFreezeState = { Open: 1, Frozen: 2, Sealed: 3 } as const;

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
