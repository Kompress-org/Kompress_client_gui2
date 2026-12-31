import { translate as tr } from "@/i18n";
import { formatTemporal } from "@/shared/temporal/temporal";
import { calendarToday } from "@/shared/temporal/temporalCalendar";
import { requestConfirm } from "@/shared/utils/confirmService";
import type { Permission } from "@/auth/authz";
import { canEditPosting, keepsPosting, postingDecision, type EnumPosting } from "./save";

type PostingChoice = {
  profile: string;
  table: string;
  id: string;
  posting?: EnumPosting;
  value: string;
  option: string | null;
  permissions: Permission[];
  timezone: string;
  /** Says when the posting's date is outside the accounting period. */
  dateNote?: (day: string) => Promise<string | null>;
};

function requireCurrent(current: boolean) {
  if (!current) throw new Error(tr("record-changed-after-load"));
  return true;
}

export async function reviewEnumPosting(
  choice: PostingChoice & { schemaRevision: number; currentSchemaRevision: () => number },
  isCurrent: () => boolean, setOpen: (open: boolean) => void, post: (beforeWrite: () => void) => Promise<void>,
) {
  // The field's mapping belongs to the loaded schema. Background row updates
  // can wait, but a schema change may redirect the very same state elsewhere.
  const beforeWrite = () => {
    if (choice.currentSchemaRevision() !== choice.schemaRevision) throw { i18n_key: "record-enum-schema-changed" };
    requireCurrent(isCurrent());
  };
  // A stale field must not interrupt the reload that is already replacing it.
  beforeWrite();
  setOpen(true);
  try {
    if (!await confirmEnumPosting(choice, isCurrent)) return;
    beforeWrite();
    await post(beforeWrite);
  } finally { setOpen(false); }
}

/** Ordinary field edits stay in the draft. A separate posting is written immediately. */
export async function confirmEnumPosting(
  { profile, table, id, posting, value, option, permissions, timezone, dateNote }: PostingChoice,
  isCurrent: () => boolean,
) {
  if (!id || !posting || option === value || !isCurrent() || !canEditPosting(permissions, profile, posting)) return false;
  if (keepsPosting(posting, value, option)) return false;
  const decision = postingDecision(posting, option);
  if (!decision) return false;
  const target = { profile, table, id, ledger: posting.table };
  if (decision.mode !== "dated") {
    const approved = await requestConfirm({
      title: decision.mode === "automatic" ? tr("record-enum-auto-title") : tr("record-enum-manual-title", { option: decision.value }),
      description: tr("record-enum-existing-description", target),
      confirmLabel: tr(decision.mode === "automatic" ? "record-post-reset" : "record-enum-manual-action"),
      cancelLabel: tr("common-cancel"),
      tone: "warning",
    });
    return approved && requireCurrent(isCurrent());
  }
  const day = calendarToday(timezone);
  const note = dateNote && await dateNote(day);
  requireCurrent(isCurrent());
  const approved = await requestConfirm({
    title: tr("record-enum-post-title", { option: decision.value || "—", date: formatTemporal(day) }),
    description: [tr("record-enum-post-description", target), note].filter(Boolean).join(" "),
    confirmLabel: tr("record-enum-post-action"),
    cancelLabel: tr("common-cancel"),
    tone: "warning",
  });
  return approved && requireCurrent(isCurrent() && day === calendarToday(timezone));
}
