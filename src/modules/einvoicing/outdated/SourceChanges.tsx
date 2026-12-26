import { translate as tr } from "@/i18n";
import { cellText } from "@/modules/connect_tables/review/values";
import type { SourceChange, SourceRecord } from "../api";

export const recordName = (record: SourceRecord | null) => record ? [record.table, record.display].filter(Boolean).join(" ") : "";

/** What changed in the record since the invoice was made from it. */
export function SourceChanges({ changes }: { changes: SourceChange[] }) {
  return <ul className="max-h-[40vh] list-disc space-y-1 overflow-y-auto pl-5 text-sm">
    {changes.map((change, index) => {
      const before = change.before && cellText(change.before, change.before_display);
      const after = change.after && cellText(change.after, change.after_display);
      return <li key={index} className="break-words">
        <bdi>{change.what}</bdi>{": "}
        {change.before && change.after ? <><s><bdi>{before}</bdi></s>{" → "}<strong><bdi>{after}</bdi></strong></>
          : <><bdi>{after || before}</bdi> ({tr(change.after ? "outdated-added" : "outdated-removed")})</>}
      </li>;
    })}
  </ul>;
}
