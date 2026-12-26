import { calendarToday } from "../../shared/temporal/temporalCalendar.ts";
import type { recordsApi } from "../api";
import type { saveRecordWithReview } from "../components/OwnerMoveReview";
import { requireRowRevision } from "../lib/rowRevision.ts";

export type EnumPosting = {
  table: string; link: string; value: string; date: string; options: string[];
};

// Only the posting is written. Its target can have an independent, unsaved draft.
export async function saveEnumPosting(
  api: Pick<typeof recordsApi, "searchTableByColumn" | "createRecord" | "getRecord">,
  update: typeof saveRecordWithReview,
  profile: string, table: string, id: string, posting: EnumPosting, option: string, timezone?: string,
) {
  if (!id || !posting.options.includes(option)) return;
  const { hits, total_count } = await api.searchTableByColumn(profile, posting.table, posting.link, id, 2);
  if (hits.length > 1 || total_count !== hits.length) throw { i18n_key: "record-changed-after-load" };
  const data = { [posting.value]: option, [posting.date]: calendarToday(timezone) };
  const [hit] = hits;
  const result = hit
    ? await update(profile, posting.table, [], hit.id, data, requireRowRevision(JSON.parse(String(hit.content_json)).row_revision))
    : await api.createRecord(profile, posting.table, { ...data, [posting.link]: id });
  if (!result) return;
  if (!result.success) throw new Error(result.message);
  const record = await api.getRecord(profile, table, id);
  return { record, revision: requireRowRevision(record.data.row_revision) };
}
