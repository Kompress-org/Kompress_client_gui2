import { LinkMode } from "../../tables/lib/linkMode.ts";
import { isCompanyTable } from "../lib/companies.ts";
import { hasManualValue, sameFieldValue } from "../lib/computedScripts.ts";
import type { CopiedSelection } from "../lib/copiedFields.ts";
import { acceptedLinkValues } from "../lib/linkedRowInfo.ts";
import { isSuspendedLookupLink, type FormStateShape } from "../lib/state.ts";

/** The value a field copied until now beside the one its source holds. */
export type StaleCopy = { saved: string; latest: string };

/** What can be done with a stale copy right from the record. Both open the preview of the copied values. */
export type StaleCopyAction = Extract<CopiedSelection["action"], "refresh" | "keep_as_manual">;

/** The copy a field keeps for itself, or null when its source offers no newer revision to compare with. */
function ownCopy(form: FormStateShape, index: number): StaleCopy | null {
  const field = form.fields[index];
  const source = field.linkedValue;
  if (!source || (source.mode !== LinkMode.Copied && !source.overridable)) return null;
  const linkIndex = form.fields.findIndex((candidate) => candidate.dataKey === source.linkColumn);
  const link = form.resolvedLinks?.[source.linkColumn];
  // A company is accepted as one revision, never field by field.
  if (linkIndex < 0 || isCompanyTable(form.fields[linkIndex].linkTargetTable) || isSuspendedLookupLink(form, linkIndex)) return null;
  if (!link?.available_update || !Object.hasOwn(link.available_update.data, source.sourceColumn) || !acceptedLinkValues(link, form.values[linkIndex])) return null;
  const saved = form.valueOverrides?.[field.dataKey]?.savedExpected ?? form.baselineValues?.[index];
  return saved === undefined ? null : { saved, latest: link.available_update.data[source.sourceColumn] ?? "" };
}

/** The automatic fields whose copy differs from its source. Only these can be refreshed or kept as manual. */
export function staleCopies(form: FormStateShape): Map<string, StaleCopy> {
  const stale = new Map<string, StaleCopy>();
  if (!form.id) return stale;
  form.fields.forEach((field, index) => {
    if (!field.linkedValue?.overridable || hasManualValue(form.valueOverrides?.[field.dataKey])) return;
    const copy = ownCopy(form, index);
    if (copy && !sameFieldValue(field, copy.latest, copy.saved)) stale.set(field.dataKey, copy);
  });
  return stale;
}

/** The fields that already accepted the latest value, even while other values of the same source are still newer. */
export function currentCopies(form: FormStateShape): Set<string> {
  return new Set(form.fields.flatMap((field, index) => {
    const copy = ownCopy(form, index);
    return copy && sameFieldValue(field, copy.latest, copy.saved) ? [field.dataKey] : [];
  }));
}
