import type { AccountingPeriod } from "./accounting";
import type { CarryAccounts } from "./carryAccounts";

export function yearClosingKey(profile: string, period: Pick<AccountingPeriod, "id" | "previous_period_id">) {
  return JSON.stringify([profile, period.id, period.previous_period_id]);
}

type Settings = { closing: string; opening: string; level: string };
type Mapping = { sourceRoot: string; targetRoot: string };
export type ClosingRule = { account_type: "A" | "P" } | { account_number: string };
export type YearClosingSubmission = Settings | Mapping | ClosingRule;

export function yearClosingDraft(saved: Settings = { closing: "", opening: "", level: "" }) {
  return { ...saved, saved, account: null as string | null, sourceRoot: "", targetRoot: "" };
}

type Draft = ReturnType<typeof yearClosingDraft>;

export function yearClosingDirty(draft: Draft) {
  return draft.closing !== draft.saved.closing || draft.opening !== draft.saved.opening || draft.level !== draft.saved.level
    || !!(draft.account || draft.sourceRoot || draft.targetRoot);
}

/** Adopt fresh values only for fields that still match the last saved settings. */
export function refreshYearClosingDraft(draft: Draft, settings: CarryAccounts["settings"]): Draft {
  const saved = {
    closing: settings?.closing_account ?? "",
    opening: settings?.opening_account ?? "",
    level: settings ? String(settings.root_level) : "",
  };
  return {
    ...draft, saved,
    closing: draft.closing === draft.saved.closing ? saved.closing : draft.closing,
    opening: draft.opening === draft.saved.opening ? saved.opening : draft.opening,
    level: draft.level === draft.saved.level ? saved.level : draft.level,
  };
}

/** A write can succeed even when the subsequent preview request fails. */
export function appliedYearClosingDraft(draft: Draft, submitted?: YearClosingSubmission): Draft {
  if (!submitted || "account_type" in submitted) return draft;
  if ("closing" in submitted) return { ...draft, saved: submitted };
  if ("account_number" in submitted) return draft.account === submitted.account_number ? { ...draft, account: null } : draft;
  if (draft.sourceRoot !== submitted.sourceRoot || draft.targetRoot !== submitted.targetRoot) return draft;
  return { ...draft, sourceRoot: "", targetRoot: "" };
}
