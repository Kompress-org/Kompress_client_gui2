import { permitsTable, type Permission } from "../../auth/authz.ts";
import { calendarToday } from "../../shared/temporal/temporalCalendar.ts";
import type { recordsApi } from "../api";
import type { saveRecordWithReview } from "../components/OwnerMoveReview";
import { requireRowRevision, type RowRevision } from "../lib/rowRevision.ts";

export type EnumPosting = {
  overridable?: boolean;
  choices?: { state: string; value: string; reserved: boolean }[];
  finalOptions?: string[];
  table: string; link: string; value: string; date: string; options: string[];
};

/**
 * What a state the program set by itself still allows. A final one closes the record. From any other
 * one a person can move on by hand, but going back to the automatic value would undo the program.
 */
export function postingProtection(posting: EnumPosting | undefined, state: string): "closed" | "manual" | undefined {
  if (!posting?.choices?.some(c => c.state === state && c.reserved)) return undefined;
  return posting.finalOptions && !posting.finalOptions.includes(state) ? "manual" : "closed";
}

export function keepsPosting(posting: EnumPosting, state: string, option: string | null) {
  const protection = postingProtection(posting, state);
  return protection === "closed" || protection === "manual" && option === null;
}

export function canEditPosting(permissions: Permission[], profile: string, posting: EnumPosting) {
  return permitsTable(permissions, profile, posting.table, "read")
    && permitsTable(permissions, profile, posting.table, "update");
}

export function postingMenu(posting: EnumPosting, automatic: string) {
  const menu = new Map<string, string | null>();
  for (const state of posting.options) {
    const choice = posting.choices?.find(c => c.state === state);
    if (!choice?.reserved) menu.set(choice?.value ?? state, state);
  }
  if (posting.overridable) {
    while (menu.has(automatic)) automatic += " ↺";
    menu.set(automatic, null);
  }
  return menu;
}

export function postingDecision(posting: EnumPosting, option: string | null) {
  if (option === null) return posting.overridable ? { mode: "automatic" as const } : null;
  if (!posting.options.includes(option)) return null;
  const choice = posting.choices?.find(c => c.state === option);
  if (choice?.reserved || (posting.choices && !choice)) return null;
  const value = choice?.value ?? option;
  return posting.overridable ? { mode: "manual" as const, value } : { mode: "dated" as const, value };
}

// Only the posting is written. Its target can have an independent, unsaved draft.
// If somebody else changed the target, the shown revision stays, so the next save asks which value to keep.
export async function saveEnumPosting(
  api: Pick<typeof recordsApi, "searchTableByColumn" | "createRecord" | "getRecord">,
  update: typeof saveRecordWithReview,
  profile: string, table: string, id: string, shown: RowRevision,
  displayed: { column: string; state: string; beforeWrite: () => void }, posting: EnumPosting, option: string | null, timezone?: string,
) {
  const decision = postingDecision(posting, option);
  if (!id || !decision || keepsPosting(posting, displayed.state, option)) return;
  displayed.beforeWrite();
  // Keep the confirmed date even if the lookup crosses midnight.
  const data = decision.mode === "dated"
    ? { [posting.value]: decision.value, [posting.date]: calendarToday(timezone) }
    : { [posting.value]: decision };
  const { hits, total_count } = await api.searchTableByColumn(profile, posting.table, posting.link, id, 2);
  displayed.beforeWrite();
  if (hits.length > 1 || total_count !== hits.length) throw { i18n_key: "record-changed-after-load" };
  const { data: current } = await api.getRecord(profile, table, id);
  displayed.beforeWrite();
  if ((current[displayed.column] ?? "") !== displayed.state) throw { i18n_key: "record-changed-after-load" };
  const before = requireRowRevision(current.row_revision);
  const [hit] = hits;
  const previous = hit && JSON.parse(String(hit.content_json));
  const shownChoice = posting.choices?.find(c => c.state === displayed.state)?.value ?? displayed.state;
  if (previous?.[posting.value] && previous[posting.value] !== shownChoice) {
    throw { i18n_key: "record-changed-after-load" };
  }
  // A followed posting belongs to the saved record. Never create a competing manual row.
  if (!hit && posting.overridable) throw { i18n_key: "record-save-before-state" };
  const result = hit
    ? await update(profile, posting.table, [], hit.id, data, requireRowRevision(previous.row_revision), null, null, displayed.beforeWrite)
    : await api.createRecord(profile, posting.table, { ...data, [posting.link]: id });
  if (!result) return;
  if (!result.success) throw new Error(result.message);
  const record = await api.getRecord(profile, table, id);
  return { record, revision: before === shown ? requireRowRevision(record.data.row_revision) : shown };
}
