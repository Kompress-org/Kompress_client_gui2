import { useMemo } from "react";
import { Undo2 } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import type { Connection, Target } from "../../api";
import { connectionForSave } from "../editing";
import { differences, kindOf, sameConnection, type Change, type Section } from "./differences";
import { explain, partName, rowName, settingName } from "./explain";
import { missingReferences } from "./resolve";

const rowsOf = (connection: Connection) => connection.groups.flatMap(group => group.targets);

function Side({ label, text }: { label: string; text?: string }) {
  return <div className="min-w-0">
    {text !== undefined && <><span className="block text-xs text-muted-foreground">{label}</span>{text}</>}
  </div>;
}

function ChangeRow({ change, savedRows, rows }: { change: Change; savedRows: Target[]; rows: Target[] }) {
  const { before, after } = change;
  const kind = kindOf(change);
  const now = before && explain(before, savedRows);
  const next = after && explain(after, rows);
  const names = { added: tr("connect-import-added"), removed: tr("connect-import-removed"), changed: tr("connect-import-changed") };
  return <li className="grid min-w-0 gap-x-3 gap-y-1 px-3 py-2 @2xl:grid-cols-3">
    <div className="flex min-w-0 flex-wrap content-start items-start gap-2">
      <Badge variant={kind === "added" ? "default" : kind === "removed" ? "destructive" : "secondary"}>{names[kind]}</Badge>
      <span className="min-w-0 font-medium">{settingName((after ?? before)!)}</span>
    </div>
    <Side label={tr("connect-import-before")} text={now} />
    <Side label={tr("connect-import-after")} text={next} />
    {now === next && <p className="col-span-full text-xs text-muted-foreground">{tr("connect-import-internal")}</p>}
  </li>;
}

function title({ group, target }: Section) {
  if (!group) return tr("connect-import-general");
  if (!target) return partName(group);
  return `${partName(group)} · ${group.targets.length > 1 ? rowName(target) : tr("connect-setup-mapping")}`;
}

/**
 * The saved connection against what is in the editor now, so changes made after the
 * import are shown as well. Saving does exactly what is listed here.
 */
export function ImportReview({ file, saved, draft, leftOut, busy, focused, onFocusTarget, onCancel }: {
  file: string; saved: Connection; draft: Connection; leftOut: string[]; busy: boolean;
  focused?: string; onFocusTarget: (key: string) => void; onCancel: () => void;
}) {
  const next = useMemo(() => connectionForSave(draft), [draft]);
  const sections = useMemo(() => differences(saved, next), [saved, next]);
  const missing = useMemo(() => missingReferences(next), [next]);
  const [savedRows, rows] = [rowsOf(saved), rowsOf(next)];
  const isFocused = (section: Section) => !!focused && section.target?.key === focused;
  const sorted = [...sections.filter(isFocused), ...sections.filter(section => !isFocused(section))];
  const count = { added: 0, removed: 0, changed: 0 };
  for (const change of sections.flatMap(section => section.changes)) count[kindOf(change)]++;

  return <section className="min-w-0 space-y-2 rounded-lg border p-3">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="min-w-0 flex-[1_1_10rem] font-semibold">{tr("connect-import-review", { file })}</h3>
      <Button size="sm" variant="outline" disabled={busy} onClick={onCancel}><Undo2 />{tr("connect-import-cancel")}</Button>
    </div>
    <p className="text-muted-foreground">{tr("connect-import-help")}</p>
    {missing.length > 0 && <FeedbackAlert tone="warning">{tr("connect-import-missing", { names: missing.join(", ") })}</FeedbackAlert>}
    {leftOut.length > 0 && <FeedbackAlert tone="warning">{tr("connect-import-left-out", { names: leftOut.join(", ") })}</FeedbackAlert>}
    {!sections.length ? <p>{sameConnection(saved, next) ? tr("connect-import-same") : tr("connect-import-same-order")}</p>
      : <Disclosure defaultOpen>
        <DisclosureTrigger>{tr("connect-import-summary", count)}</DisclosureTrigger>
        <DisclosureContent className="max-h-[45vh] space-y-3 overflow-y-auto">
          {sorted.map(section => <div key={`${section.group?.key} ${section.target?.key}`} className="min-w-0 rounded-md border">
            <div className="flex flex-wrap items-center gap-2 border-b bg-muted px-3 py-1">
              <h4 className="mr-auto min-w-0 font-medium">{title(section)}</h4>
              {section.target && !isFocused(section) && rows.includes(section.target) && <Button size="xs" variant="link"
                onClick={() => onFocusTarget(section.target!.key)}>{tr("connect-setup-mapping")}</Button>}
            </div>
            <ul className="divide-y">
              {section.changes.map((change, i) => <ChangeRow key={i} change={change} savedRows={savedRows} rows={rows} />)}
            </ul>
          </div>)}
        </DisclosureContent>
      </Disclosure>}
  </section>;
}
