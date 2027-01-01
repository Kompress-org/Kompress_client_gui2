import { useMemo } from "react";
import { ArrowRightLeft, Minus, Plus, Undo2 } from "lucide-react";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import type { Column, Connection, Group, Target } from "../../api";
import { connectionForSave, mainRow } from "../editing";
import { describe, describeConditions, describeMatches } from "../Mapping";
import { differences, type Change, type Section } from "./differences";

const LABELS: Record<string, string> = {
  name: "connect-setup-name", source: "connect-setup-source", conditions: "connect-setup-types", year_dates: "connect-setup-year-dates",
  follow: "connect-setup-follow", seal_source: "connect-setup-seal-source", button: "connect-import-button",
  each: "connect-import-path", each_of: "connect-import-path", through: "connect-import-path", main: "connect-setup-main",
  link_back: "connect-import-link-back", can_leave_out: "connect-setup-leave-out", table: "connect-import-table",
  find: "connect-setup-find", suggest_last: "connect-setup-suggest-last", can_create: "connect-setup-create",
  on_seal: "connect-setup-on-seal", on_issue: "connect-import-on-issue", seal_date: "connect-setup-seal-date",
  remember: "connect-setup-remember", reached_by: "connect-setup-reached", order: "connect-import-order",
};

const rowName = (row?: Target) => row?.label || row?.table.name || tr("connect-setup-new-row");
const partName = (part: Group) => part.label || rowName(mainRow(part));
const rowsOf = (connection: Connection) => connection.groups.flatMap(part => part.targets);

function label({ target }: Section, { field, before, after }: Change) {
  if (field === "pairs") return (after ?? before).column.name || tr("connect-setup-column");
  if (field === "label") return target ? tr("connect-setup-row-name") : tr("connect-setup-part-name");
  const column = field.startsWith("on_") ? ` · ${(after ?? before).column.name}` : "";
  return tr(LABELS[field]) + column;
}

function text(field: string, value: any, rows: Target[]): string {
  if (value === true) return tr("common-yes");
  switch (field) {
    case "name": case "label": return value;
    case "source": case "table": return value.name;
    case "button": return value.label;
    case "main": return describe({ kind: { Row: value } }, rows);
    case "conditions": return describeConditions([value]);
    case "find": return describeMatches([value], rows);
    case "remember": return `${value.table.name}: ${describeMatches([{ pairs: value.keys, only_when: [] }], rows)}`;
    case "pairs": case "on_seal": case "on_issue": return describe(value.value, rows, true);
    case "year_dates": case "through": return value.map((column: Column) => column.name).join(" → ");
    case "order": return value.map((item: Group | Target) => "targets" in item ? partName(item) : rowName(item)).join(" → ");
    default: return describe({ kind: { Source: value } }, rows, true);
  }
}

function title({ group, target }: Section) {
  if (!group) return tr("connect-import-general");
  return target ? `${partName(group)} · ${group.targets.length > 1 ? rowName(target) : tr("connect-setup-mapping")}` : partName(group);
}

/**
 * The saved connection against what is in the editor now, so changes made after the
 * import are shown as well. Saving does exactly what is listed here.
 */
export function ImportReview({ file, missing, saved, draft, busy, focused, onFocusTarget, onCancel }: {
  file: string; missing: string[]; saved: Connection; draft: Connection; busy: boolean;
  focused?: string; onFocusTarget: (key: string) => void; onCancel: () => void;
}) {
  const next = useMemo(() => connectionForSave(draft), [draft]);
  const sections = useMemo(() => differences(saved, next), [saved, next]);
  const [savedRows, rows] = [rowsOf(saved), rowsOf(next)];
  const isFocused = ({ target }: Section) => !!target && target.key === focused;
  const kindOf = ({ before, after }: Change) => !before ? "added" : !after ? "removed" : "changed";
  const count = { added: 0, removed: 0, changed: 0 };
  for (const change of sections.flatMap(section => section.changes)) count[kindOf(change)]++;
  const empty = <span className="text-xs italic text-muted-foreground">{tr("connect-import-no-value")}</span>;
  const statuses = {
    added: <Plus className="size-4 text-success-text" aria-label={tr("connect-import-added")} />,
    removed: <Minus className="size-4 text-destructive-text" aria-label={tr("connect-import-removed")} />,
    changed: <ArrowRightLeft className="size-4 text-muted-foreground" aria-label={tr("connect-import-changed")} />,
  };

  return <section className="min-w-0 rounded-lg border">
    <div className="flex flex-wrap items-center gap-x-3 px-3 py-2">
      <div className="min-w-0 flex-[1_1_12rem]">
        <h3 className="font-semibold">{tr("connect-import-review", { file })}</h3>
        <p className="text-xs text-muted-foreground">{tr(sections.length ? "connect-import-help" : "connect-import-same")}</p>
      </div>
      <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}><Undo2 />{tr("connect-import-cancel")}</Button>
    </div>
    {missing.length > 0 && <FeedbackAlert tone="warning">{tr("connect-import-missing", { names: missing.join(", ") })}</FeedbackAlert>}
    {sections.length > 0 && <details open className="border-t">
      <summary className="cursor-pointer px-3 py-2 text-xs font-medium hover:bg-muted">{tr("connect-import-summary", count)}</summary>
      <div className="max-h-[38dvh] overflow-y-auto">
        {/* The row whose mapping is open comes first. */}
        {[...sections].sort((a, b) => Number(isFocused(b)) - Number(isFocused(a))).map(section => (
          <div key={`${section.group?.key} ${section.target?.key}`} className="min-w-0">
            <div className="sticky top-0 grid items-center gap-x-3 border-y bg-muted px-3 py-1.5 text-xs @xl:grid-cols-3">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                <h4 className="font-semibold">{title(section)}</h4>
                {section.target && !isFocused(section) && rows.includes(section.target) && <Button size="xs" variant="link"
                  onClick={() => onFocusTarget(section.target!.key)}>{tr("connect-setup-mapping")}</Button>}
              </div>
              <span className="hidden text-muted-foreground @xl:block">{tr("connect-import-before")}</span>
              <span className="hidden font-medium @xl:block">{tr("connect-import-after")}</span>
            </div>
            <ul className="divide-y">
              {section.changes.map((change, i) => {
                const now = change.before && text(change.field, change.before, savedRows);
                const then = change.after && text(change.field, change.after, rows);
                return <li key={i} className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-1 px-3 py-2 @xl:grid-cols-3">
                  <div className="col-span-2 flex min-w-0 items-start gap-2 font-medium @xl:col-span-1">
                    <span className="mt-0.5 shrink-0">{statuses[kindOf(change)]}</span>{label(section, change)}
                  </div>
                  <div className="min-w-0 text-muted-foreground">
                    <span className="block text-xs @xl:sr-only">{tr("connect-import-before")}</span>{now || empty}
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs text-muted-foreground @xl:sr-only">{tr("connect-import-after")}</span>{then || empty}
                  </div>
                  {now === then && <p className="col-span-full text-xs text-muted-foreground">{tr("connect-import-internal")}</p>}
                </li>;
              })}
            </ul>
          </div>))}
      </div>
    </details>}
  </section>;
}
