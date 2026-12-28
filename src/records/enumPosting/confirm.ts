import { translate as tr } from "@/i18n";
import { formatTemporal } from "@/shared/temporal/temporal";
import { calendarToday } from "@/shared/temporal/temporalCalendar";
import { requestConfirm } from "@/shared/utils/confirmService";
import type { EnumPosting } from "./save";

type PostingChoice = {
  profile: string;
  table: string;
  id: string;
  posting?: EnumPosting;
  value: string;
  option: string;
  timezone: string;
};

/** Ordinary field edits stay in the draft. Only a separate, dated posting needs consent. */
export async function confirmEnumPosting(
  { profile, table, id, posting, value, option, timezone }: PostingChoice,
  isCurrent: () => boolean,
) {
  if (!id || !posting || option === value || !posting.options.includes(option) || !isCurrent()) return false;
  const day = calendarToday(timezone);
  const approved = await requestConfirm({
    title: tr("record-enum-post-title", { option: option || "—", date: formatTemporal(day) }),
    description: tr("record-enum-post-description", { profile, table, id, ledger: posting.table }),
    confirmLabel: tr("record-enum-post-action"),
    cancelLabel: tr("common-cancel"),
    tone: "warning",
  });
  return approved && isCurrent() && day === calendarToday(timezone);
}
