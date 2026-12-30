import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { translate as tr } from "@/i18n";
import { formatFieldValue, formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { MoneyRounding } from "@/shared/utils/protocolEnums";
import { OverrideSource } from "../../lib/computedScripts";
import { movementDelta } from "../../lib/recordDuplicate";
import { displayRecordCell } from "../../lib/displayRecordCell";
import { LedgerMovements } from "../LedgerMovements";
import { compareMembers, matchMember, memberTitle, participantSelection, type VersionTable, type Selection, type VersionField, type VersionMember, type VersionRelation } from "./versionGraph";

type Page = { title: string; members: VersionMember[]; index?: number; moreIncoming?: boolean; overviewTooLarge?: boolean; tables?: VersionTable[] };
type Visit = (index: number, via?: VersionRelation) => void;

function memberLabel(page: Page, row: VersionMember) {
  return [
    memberTitle(row, page.tables), ...row.label,
    row.baseline && tr("version-frozen-source"),
    row.capturedAt && formatLocalDateTime(row.capturedAt),
  ].filter(Boolean).join(" · ");
}

function FieldValue({ row, field }: { row?: VersionMember; field?: VersionField }) {
  if (!row || !field) return <span className="text-muted-foreground">{tr("row-history-unavailable")}</span>;
  const meta = row.metadata[field.key];
  const manual = row.overrides.find((item) => item.column === field.name);
  return (
    <>
      {field.label != null && <div className="whitespace-pre-wrap">{field.label}</div>}
      <div className={field.label == null ? "whitespace-pre-wrap" : "whitespace-pre-wrap text-xs text-muted-foreground"}>
        {displayRecordCell(field.value, field.fieldType)}
      </div>
      {meta && field.fieldType === "money" && <div className="text-xs text-muted-foreground">
        {meta.currency} · {tr(meta.rounding === MoneyRounding.HalfUp ? "td-rounding-half-up" : "td-rounding-none")}
      </div>}
      {manual && <span className="text-xs text-muted-foreground">{tr("copied-fields-manual")}</span>}
    </>
  );
}

function MemberDetails({ page, row, visit }: { page: Page; row: VersionMember; visit: Visit }) {
  return (
    <section className="grid min-w-0 content-start gap-3 text-sm [overflow-wrap:anywhere]">
      <h3 className="font-semibold">{page.title} · {memberLabel(page, row)}</h3>
      {!page.tables && <p className="text-xs text-muted-foreground">{tr("record-inspector-revision")} {row.revision}</p>}
      {row.relations.length > 0 && <div className="grid gap-1">
        <h4 className="font-medium">{tr("version-related")}</h4>
        {row.relations.map((edge, i) => <button key={i} type="button" className="text-left text-primary hover:underline"
          onClick={() => visit(edge.index, edge)}>
          {edge.column}{edge.key !== null && " · " + tr(edge.baseline ? "version-baseline" : "version-shown")}
          {edge.incoming ? " ← " : " → "} {memberLabel(page, page.members[edge.index])}
          {edge.capturedAt && " · " + formatLocalDateTime(edge.capturedAt)}
        </button>)}
      </div>}
      {row.calculations.map((calc, i) => <details key={i} className="min-w-0 rounded-md border p-2">
        <summary className="cursor-pointer font-medium">{tr("field-tag-formula")} · {calc.column}</summary>
        <pre className="my-2 whitespace-pre-wrap text-xs">{calc.formula}</pre>
        {calc.inputs.length > 0 && <h4>{tr("version-contributors")}</h4>}
        {calc.inputs.map((index, j) => <button key={j} className="block text-left text-primary hover:underline"
          type="button" onClick={() => visit(index)}>{memberLabel(page, page.members[index])}</button>)}
      </details>)}
      {row.overrides.map((override) => {
        const field = row.fields.find((item) => item.name === override.column);
        const source = override.source === OverrideSource.Script ? "record-calculated"
          : override.source === OverrideSource.CopiedLinkedValue ? "field-tag-copied" : "builder-rate";
        const value = (text: string) => {
          if (!text) return tr("record-lookup-unset");
          const currency = field && row.metadata[field.key]?.currency;
          return field?.fieldType === "money" && currency ? text + " " + currency
            : formatFieldValue(text, field?.fieldType ?? "text");
        };
        return <div key={override.column} className="rounded-md border p-2">
          <h4 className="font-medium">{tr("copied-fields-manual")} · {override.column}</h4>
          <div>{tr(source)} · {value(override.expected)}</div>
          <div>{tr("copied-fields-manual")} · {value(override.actual)}</div>
          <div className="text-xs text-muted-foreground">{[override.by, override.at && formatLocalDateTime(override.at)].filter(Boolean).join(" · ")}</div>
        </div>;
      })}
      {row.postings.length > 0 && <section>
        <h4 className="font-medium">{tr("design-ledger-postings")}</h4>
        <ul className="divide-y">
          {row.postings.map((item, index) => <li key={index} className="flex flex-wrap justify-between gap-2 py-1">
            <span>{item.table_name}{item.target_id && " #" + item.target_id} · {item.column}</span>
            <strong className="tabular-nums">
              {"Decimal" in item.value || "Money" in item.value ? movementDelta(item.value) : displayRecordCell(item.value)}
              {item.effective_on && " · " + formatFieldValue(item.effective_on, "date")}
            </strong>
          </li>)}
        </ul>
      </section>}
      <LedgerMovements movements={row.movements} />
    </section>
  );
}

// Each side resolves links within its own snapshot. Deferred links reopen
// the saved path when the entire graph cannot fit in one response.
export function SnapshotGraph({ first, second, onDeferred }: {
  first: Page; second?: Page; onDeferred?: (side: number, row: VersionMember) => void;
}) {
  const [stack, setStack] = useState<Selection[]>(() => [participantSelection(first, second)]);
  const selection = stack[stack.length - 1];
  const pages = [first, second];
  const rows = pages.map((page, side) => {
    const index = selection[side];
    return index === undefined ? undefined : page?.members[index];
  });
  const visit = (side: number): Visit => (index, via) => {
    const other = pages[1 - side];
    const row = pages[side]!.members[index];
    if (row.deferred) return onDeferred?.(side, row);
    const match = other && matchMember(row, other.members, rows[1 - side], via);
    const next: Selection = side ? [match, index] : [index, match];
    if (selection[0] !== next[0] || selection[1] !== next[1]) setStack([...stack, next]);
  };
  const columns = second ? "grid grid-cols-2 gap-3" : "grid gap-3";
  return (
    <div className="grid min-w-0 gap-4">
      {stack.length > 1 && <Button type="button" className="justify-self-start" variant="outline" size="sm"
        onClick={() => setStack(stack.slice(0, -1))}><ArrowLeft />{tr("common-back")}</Button>}
      <div className={columns}>
        {pages.map((page, side) => page && (
          <label key={side} className="grid min-w-0 gap-1 text-xs text-muted-foreground">
            {page.title} · {tr("version-members", { count: page.members.length })}
            <select className="h-9 min-w-0 truncate rounded-md border bg-background px-2 text-sm text-foreground"
              value={selection[side] ?? ""} onChange={(event) => visit(side)(Number(event.target.value))}>
              <option value="" disabled>{tr("version-no-match")}</option>
              {page.members.map((member, index) => <option key={index} value={index}>{memberLabel(page, member)}</option>)}
            </select>
          </label>
        ))}
      </div>
      {pages.some(page => page?.overviewTooLarge) && <p className="text-sm text-muted-foreground">{tr("version-limited")}</p>}
      {pages.some(page => page?.moreIncoming) && <p className="text-sm text-muted-foreground">{tr("version-more-incoming")}</p>}
      <table className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere]">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th className="p-2">{tr("row-history-field")}</th>
            {pages.map((page, side) => page && <th className="p-2" key={side}>{page.title}</th>)}
          </tr>
        </thead>
        <tbody>
          {compareMembers(rows[0], rows[1]).map(({ key, first: left, second: right, changed }) => (
            <tr key={key} className={second && changed ? "border-b bg-primary/10" : "border-b"}>
              <th className="p-2 font-medium">
                {left?.name ?? right?.name}{left && right && left.name !== right.name && " → " + right.name}
              </th>
              <td className="p-2"><FieldValue row={rows[0]} field={left} /></td>
              {second && <td className="p-2"><FieldValue row={rows[1]} field={right} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
      <div className={columns}>
        {pages.map((page, side) => page && (rows[side]
          ? <MemberDetails key={JSON.stringify([side, selection[side]])} page={page} row={rows[side]!} visit={visit(side)} />
          : <p key={side} className="text-sm text-muted-foreground">{tr("version-no-match")}</p>))}
      </div>
    </div>
  );
}
