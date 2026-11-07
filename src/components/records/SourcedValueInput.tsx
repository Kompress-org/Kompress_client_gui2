import { translate as tr } from "@/i18n";
import { formatFieldValue } from "@/lib/temporal";
import { RecordLinkInput } from "./RecordLinkInput";
import { ValueSourceKind, type ValueSourceOption } from "@/lib/forms/sourcedValues";

export function SourcedValueInput({ profile, source, value, type, link, display, editable, onSelect, onClear }: {
  profile: string; source?: ValueSourceOption; value: string; type: string; link: string; display?: string;
  editable: boolean; onSelect: (id: string, values: string[]) => void; onClear: () => void;
}) {
  if (!source) return <span className="text-sm text-muted-foreground">{tr("sourced-choose-first")}</span>;
  if (source.kind !== ValueSourceKind.Table) return null;
  const shown = display?.split(" · ").map((part, index) => formatFieldValue(part, source.displayTypes[index] ?? "text")).join(" · ") ?? link;
  return <div className="w-full space-y-1" data-record-field-editor>
    {editable && <RecordLinkInput key={source.linkColumn} profile={profile} targetTable={source.table}
      displayColumns={source.displayColumns} selected={!!link} selectedDisplay={shown}
      onSelect={onSelect} onClearSelection={onClear} placeholder={tr("sourced-pick-row")} />}
    {!editable && shown && <span className="block text-sm">{shown}</span>}
    <span className="text-sm text-muted-foreground">{tr("sourced-snapshot", { value: formatFieldValue(value, type) || "—" })}</span>
  </div>;
}
