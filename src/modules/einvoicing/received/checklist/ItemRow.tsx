import type { ReactNode } from "react";
import { Check, ExternalLink, Minus, TriangleAlert, X } from "lucide-react";
import { translate as tr, translateSystemMessage } from "@/i18n";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils/utils";
import type { ReceivedDocument } from "../../api";
import type { Item, Link, LinkTarget } from "./model";
import { differenceText, itemState, itemWords, linkQuantity, placeOf, recordName, State, togetherText } from "./state";
import { MoreMenu, TableButton } from "./TableMenu";

/** What the person may do with one item. The tables are only those they may change. */
export type ItemActions = {
  open: (link: Pick<Link, "profile_name" | "table_name" | "record">) => void;
  /** Links the one record the program found, through the same questions as the picker. */
  linkSame?: { name: string; choose: () => void };
  link: { targets: LinkTarget[]; choose: (target: LinkTarget) => void };
  create: { targets: LinkTarget[]; choose: (target: LinkTarget) => void };
  /** Missing when the person may not mark anything. */
  setNeeded?: (needed: boolean) => void;
};

const marks = {
  [State.Linked]: { icon: Check, className: "text-success-text", label: "checklist-state-linked" },
  [State.NotNeeded]: { icon: Minus, className: "text-muted-foreground", label: "checklist-state-not-needed" },
  [State.Open]: { icon: X, className: "text-warning-text", label: "checklist-state-open" },
};
const small = "block text-xs text-muted-foreground";
/** The place, its button and the menu stand below each other in every line. */
const placed = "grid min-w-0 grid-cols-[minmax(0,1fr)_auto_2rem] items-center gap-x-1.5";

/** One thing on the document, where it is in the person's tables and what can be done about it. Nothing is edited here. */
export function ItemRow({ item, kind, year, problem, actions: { open, linkSame, link, create, setNeeded } }: {
  item: Item; kind: ReceivedDocument["kind"]; year: string; problem?: ReactNode; actions: ItemActions;
}) {
  const state = itemState(item);
  const { icon: Mark, className, label } = marks[state];
  const { title, detail } = itemWords(item, kind);
  const together = togetherText(item);
  const visit = (record: Pick<Link, "profile_name" | "table_name" | "record" | "display">) =>
    <Button type="button" size="xs" variant="secondary" className="h-auto min-h-6 max-w-full border text-left whitespace-normal" onClick={() => open(record)}>
      <bdi>{recordName(record) || placeOf(record, year)}</bdi><ExternalLink aria-hidden />
    </Button>;
  return <li data-open-item={state === State.Open || undefined} className="grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-x-3 gap-y-1.5 px-4 py-3 [overflow-wrap:anywhere] @lg:grid-cols-[1.25rem_minmax(0,5fr)_minmax(0,7fr)]">
    <span className={cn("mt-0.5", className)}><Mark aria-hidden strokeWidth={3} className="size-4.5" /><span className="sr-only">{tr(label)}</span></span>
    <div className="min-w-0">
      <bdi className="font-medium">{title}</bdi>
      {detail && <bdi className={cn(small, "tabular-nums")}>{detail}</bdi>}
    </div>
    <div className="col-start-2 grid min-w-0 gap-1.5 @lg:col-start-3">
      {state === State.Linked && <>
        {item.links.map((record, index) => <div key={`${record.profile_name}/${record.table_name}/${record.record}/${index}`} className={placed}>
          <div className="min-w-0">
            {recordName(record) && <bdi className="block font-medium">{placeOf(record, year)}</bdi>}
            <div className="flex flex-wrap items-center gap-1.5">
              {visit(record)}
              {record.quantity && <bdi className={small}>{linkQuantity(record, item.unit)}</bdi>}
            </div>
          </div>
          <Button type="button" size="sm" variant="outline" aria-label={tr("checklist-open", { record: `${placeOf(record, year)} ${recordName(record)}`.trim() })} onClick={() => open(record)}>{tr("gui-open")}</Button>
          {index === 0 && <MoreMenu about={title} year={year} choices={[
            { label: tr("checklist-link-more"), ...link }, { label: tr("checklist-create-more"), ...create }]} />}
        </div>)}
        {item.linked_elsewhere && <p className="text-muted-foreground">{tr(item.links.length ? "checklist-elsewhere-too" : "checklist-elsewhere")}</p>}
        {together && <p className="text-xs text-muted-foreground tabular-nums">{together}</p>}
        {item.differences.map((difference, index) => <p key={index} className="flex items-start gap-1.5 text-xs text-warning-text tabular-nums">
          <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />{differenceText(difference, item, kind, year)}</p>)}
      </>}
      {state === State.NotNeeded && <div className={placed}>
        <div className="min-w-0 text-muted-foreground">{tr("checklist-not-needed")}
          <bdi className="block text-xs">{[item.not_needed!.marked_by, item.not_needed!.marked_at && formatLocalDateTime(item.not_needed!.marked_at, "date")].filter(Boolean).join(" · ")}</bdi></div>
        {setNeeded && <Button type="button" size="sm" variant="outline" onClick={() => setNeeded(true)}>{tr("checklist-take-back")}</Button>}
      </div>}
      {state === State.Open && <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <span className="text-warning-text">{tr("checklist-open-item")}</span>
        <div className="flex flex-wrap gap-1.5">
          {linkSame && <Button type="button" size="sm" variant="outline" className="h-auto min-h-8 max-w-full whitespace-normal" onClick={linkSame.choose}><bdi>{tr("checklist-link-record", { record: linkSame.name })}</bdi></Button>}
          <TableButton label={tr("checklist-link")} year={year} {...link} />
          <TableButton label={tr("checklist-create")} year={year} {...create} />
          {setNeeded && <Button type="button" size="sm" variant="outline" onClick={() => setNeeded(false)}>{tr("checklist-mark-not-needed")}</Button>}
        </div>
        {(item.not_certain || item.may_be) && <div className="flex basis-full flex-wrap items-center gap-1.5">
          {item.not_certain && <p className="text-xs whitespace-pre-line text-muted-foreground">{translateSystemMessage(item.not_certain)}</p>}
          {item.may_be && visit(item.may_be)}
        </div>}
      </div>}
      {problem}
    </div>
  </li>;
}
