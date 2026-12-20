import { translate as tr } from "@/i18n";
import { requestConfirm } from "@/shared/utils/confirmService";
import { displayedStrictValues, saveReviewed, type ScriptDisplay } from "../lib/scriptReview";
import type { FormTableScript } from "../lib/scripts";

export function saveWithScriptReview<T>(
  form: ScriptDisplay,
  scripts: readonly FormTableScript[],
  write: (reviewed: Record<string, string>) => Promise<T>,
  rowLabel?: string,
) {
  const value = (raw: string, currency: string) => raw === "" ? tr("record-calculation-blank") : [raw, currency].filter(Boolean).join(" ");
  const displayed = displayedStrictValues(form, scripts);
  return saveReviewed(displayed, async (reviewed) => ({
    response: await write(reviewed),
    values: form.fields.map((field, index) => Object.hasOwn(reviewed, field.dataKey) ? reviewed[field.dataKey] : form.values[index]),
    reviewed,
  }), (changes) => requestConfirm({
    title: tr("record-calculation-changed"),
    description: tr("record-calculation-review"),
    tone: "warning",
    children: (
      <div className="max-h-64 overflow-auto text-sm">
        {rowLabel && <p className="mb-2 font-medium">{rowLabel}</p>}
        <ul className="space-y-2">
          {changes.map(({ column, before, after, currency }) => (
            <li key={column} className="break-words">
              <strong>{form.fields.find((field) => field.dataKey === column)?.displayName || column}</strong>
              <div className="whitespace-pre-wrap tabular-nums">{value(before, currency)} → {value(after, currency)}</div>
            </li>
          ))}
        </ul>
      </div>
    ),
    confirmLabel: tr("record-calculation-save"),
    cancelLabel: tr("common-cancel"),
  }));
}
