import { calendarToday } from "../../shared/temporal/temporalCalendar.ts";
import type { recordsApi } from "../api";
import type { saveRecordWithReview } from "../components/OwnerMoveReview";
import { requireRowRevision, type RowRevision } from "../lib/rowRevision.ts";

export type EnumPosting = {
  overridable?: boolean;
  choices?: { state: string; value: string; reserved: boolean }[];
  table: string; link: string; value: string; date: string; options: string[];
};

// Only the posting is written. Its target can have an independent, unsaved draft.
// If somebody else changed the target, the shown revision stays, so the next save asks which value to keep.
export async function saveEnumPosting(
  api: Pick<typeof recordsApi, "searchTableByColumn" | "createRecord" | "getRecord">,
  update: typeof saveRecordWithReview,
  profile: string, table: string, id: string, shown: RowRevision, posting: EnumPosting, option: string | null, timezone?: string,
) {
  if (!id || (option === null ? !posting.overridable : !posting.options.includes(option))) return;
  const choice = posting.choices?.find(c => c.state === option);
  if (choice?.reserved || (option !== null && posting.choices && !choice)) return;
  const { hits, total_count } = await api.searchTableByColumn(profile, posting.table, posting.link, id, 2);
  if (hits.length > 1 || total_count !== hits.length) throw { i18n_key: "record-changed-after-load" };
  const before = requireRowRevision((await api.getRecord(profile, table, id)).data.row_revision);
  const [hit] = hits;
  // A followed posting belongs to the saved record. Never create a competing manual row.
  if (!hit && posting.overridable) throw { i18n_key: "record-changed-after-load" };
  const value = choice?.value ?? option;
  const data = posting.overridable
    ? { [posting.value]: option === null ? { mode: "automatic" } : { mode: "manual", value } }
    : { [posting.value]: value, [posting.date]: calendarToday(timezone) };
  const result = hit
    ? await update(profile, posting.table, [], hit.id, data, requireRowRevision(JSON.parse(String(hit.content_json)).row_revision))
    : await api.createRecord(profile, posting.table, { ...data, [posting.link]: id });
  if (!result) return;
  if (!result.success) throw new Error(result.message);
  const record = await api.getRecord(profile, table, id);
  return { record, revision: before === shown ? requireRowRevision(record.data.row_revision) : shown };
}
