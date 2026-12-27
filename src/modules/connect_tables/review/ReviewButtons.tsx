import { ArrowLeftRight, Check } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { requestConfirm } from "@/shared/utils/confirmService";
import { cn } from "@/shared/utils/utils";
import { openRecord } from "./RecordButton";
import { recordHeading } from "./sourceState";
import type { SourceReview } from "./useSourceReviews";
import { rowLabel } from "./values";

const buttonClass = "h-auto min-h-8 max-w-full whitespace-normal text-left [overflow-wrap:anywhere]";
const takenClass = "px-0 font-semibold text-success-text underline";

export function ReviewButtons({ reviews, source, onOpen, onLeave, disabled, unsaved }: {
  reviews: SourceReview[]; source: string; onOpen: (route: string) => void; disabled?: boolean;
  onLeave?: (open: () => void) => void; unsaved?: boolean;
}) {
  async function leave(open: () => void) {
    if (unsaved && !await requestConfirm({ title: tr("record-buffer-unsaved"),
      description: tr("connect-review-unsaved"), confirmLabel: tr("gui-open") })) return;
    if (onLeave) onLeave(open);
    else open();
  }

  return reviews.flatMap(({ connection, states }) => {
    const state = states.get(source);
    if (!state) return [];
    const { name, profile, groups } = connection;
    const review = () => leave(() => onOpen(`/connect-tables?${new URLSearchParams({ connection: name, source })}`));
    if (state.kind === "unavailable") return <Button key={name} type="button" size="sm" variant="outline"
      className={buttonClass} disabled={disabled} onClick={review}>
      <ArrowLeftRight /><bdi>{name}</bdi>
    </Button>;

    const done = state.kind === "done";
    const records = done || state.kind === "partial" ? state.records : [];
    const label = done ? tr("connect-review-taken") : tr(state.kind === "partial" ? "connect-review-finish" : "connect-review-open");
    const action = <Button key={name} type="button" size="sm" variant={done ? "link" : "default"}
      className={cn(buttonClass, done && takenClass)} disabled={disabled} title={name} aria-label={`${label} · ${name}`}
      onClick={review}>{label}</Button>;
    if (state.kind === "waiting" && reviews.length === 1) return action;

    return <span key={name} className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-sm [overflow-wrap:anywhere]">
      {reviews.length > 1 && <bdi>{name}</bdi>}
      {state.kind === "takenBy" ? <span className="text-muted-foreground">{tr("connect-review-taken-by", { year: state.year })}</span> : <>
        {done && <Check aria-hidden className="size-4 shrink-0 text-success-text" />}
        {state.kind === "partial" && <span className="font-semibold text-warning-text tabular-nums">
          {tr("connect-review-partial", { part: state.part, total: state.total })}
        </span>}
        {(!done || !records.length) && action}
        {records.map(({ table, row, display }) => {
          const text = `${recordHeading(groups, table)} ${rowLabel(display, row)}`;
          return <Button key={`${table.id}/${row}`} type="button" size="sm" variant="link" disabled={disabled}
            className={cn(buttonClass, "px-0 underline", done && takenClass)} title={name}
            aria-label={done ? `${text} · ${label} · ${name}` : `${text} · ${name}`}
            onClick={() => leave(() => openRecord(profile, table, row, onOpen))}><bdi>{text}</bdi></Button>;
        })}
      </>}
    </span>;
  });
}
