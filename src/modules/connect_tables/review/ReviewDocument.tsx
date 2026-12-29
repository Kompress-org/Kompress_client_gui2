import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, CircleCheck, CircleHelp, FileText, Table2 } from "lucide-react";
import { translate as tr } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { RowState } from "../api";
import { ReviewLine } from "./ReviewLine";
import { useReview, type DocumentProps } from "./useReview";
import { rowLabel } from "./values";
import { OpenYearButton, YearNote } from "./YearNote";

/** What the last button says, and the sentence that asks to choose it again after a new warning. */
export type AllowWords = { button: string; again: string };

/** Without `back` the page around it names the document, explains its warnings and leads away. `notice` stands right above Allow. */
export function ReviewDocument(props: DocumentProps & {
  back?: () => void; next?: boolean; openYear: (year: string) => void; notice?: ReactNode; words?: AllowWords;
  /** A readable name for a column of the source. */
  sourceName?: (column: string) => string;
  /** The page around it stays until the write is over. */
  onSaving?: (saving: boolean) => void;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const { profile, source, connection, back, next, notice, words, sourceName, onSaving } = props;
  const { dirty, leave, review, lines, fields, current, missing, saving, held, previewError, writeError, canAllow, change, reopen, allow, refresh, undo } = useReview(props);
  useEffect(() => {
    onSaving?.(saving);
    return () => onSaving?.(false);
  }, [saving]);
  const body = useRef<HTMLFieldSetElement>(null);
  const tracked = lines.filter(({ group }) => group.link_back || group.can_leave_out);
  const finished = tracked.length > 0 && tracked.every(({ row }) => row.state !== RowState.Waiting);
  const numbers = new Map<string, number>();
  const first = missing[0];

  function jump() {
    const line = body.current?.querySelectorAll<HTMLElement>("[data-review-line]")[lines.indexOf(first)];
    const field = line?.querySelector<HTMLElement>('[data-missing="choice"]')
      ?? line?.querySelector<HTMLElement>('[data-missing="question"]')
      ?? line?.querySelector<HTMLElement>('[data-missing="column"]');
    const control = field?.querySelector<HTMLElement>("input, button") ?? field;
    (field ?? line)?.scrollIntoView({ block: "center" });
    control?.focus({ preventScroll: true });
  }

  return <div data-dirty={dirty || undefined} className="@container flex min-w-0 flex-col gap-3">
    {back && <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Button variant="outline" size="sm" disabled={saving} onClick={() => leave(back)}><ArrowLeft />{tr("connect-review-documents")}</Button>
      {review && <h2 className="min-w-0 flex-[1_1_16rem] text-lg font-semibold">
        {next && <>{tr("connect-review-next")} · </>}<bdi>{rowLabel(review.display, source)}</bdi>
      </h2>}
      <span className="ml-auto flex min-w-0 flex-wrap items-center gap-2"><Table2 className="size-4" />
        {connection.name}<ArrowRight className="size-4" />{profile}</span>
    </div>}
    {review?.other_year && <FeedbackAlert descriptionClassName="flex flex-wrap items-center justify-between gap-2">
      <YearNote year={review.other_year} />
      {review.other_year.profile && <OpenYearButton year={review.other_year.profile} onOpen={year => leave(() => props.openYear(year))} disabled={saving} />}
    </FeedbackAlert>}
    {review && <fieldset ref={body} className="min-w-0 divide-y rounded-lg border" disabled={saving}>
      <div className="sticky top-0 z-10 hidden grid-cols-[32%_minmax(0,1fr)] rounded-t-lg bg-muted font-medium text-foreground @2xl:grid">
        <span className="flex items-center gap-2 px-4 py-2"><FileText className="size-4" />{tr("connect-review-supplier")}</span>
        <span className="flex items-center gap-2 px-4 py-2"><Table2 className="size-4" />{tr("connect-review-ours")}</span>
      </div>
      {lines.map(({ row, group, answer, problem }) => {
        const number = group.each ? (numbers.get(group.key) ?? 0) + 1 : undefined;
        if (number) numbers.set(group.key, number);
        return <ReviewLine key={JSON.stringify([row.group, row.source_row])} profile={profile}
          group={group} row={row} number={number} problem={problem} fields={fields} answer={answer} change={change} reopen={() => reopen(row)} sourceName={sourceName} />;
      })}
    </fieldset>}
    <div className="sticky bottom-0 z-20 mt-auto grid min-w-0 gap-2 border-t bg-background py-3 text-foreground">
      {notice}
      {review && review.warnings.length > 0 && <RecordWarnings
        profile={connection.source.global ? "global" : profile} warnings={review.warnings} compact={!back && !held} inline={!back} />}
      {writeError && <ErrorAlert>{writeError}</ErrorAlert>}
      {previewError && <ErrorAlert>{previewError}
        <div className="flex flex-wrap gap-2">
          <RefreshButton onRefresh={refresh} />
          {undo && <Button variant="outline" size="sm" onClick={undo}>{tr("connect-review-undo")}</Button>}
        </div>
      </ErrorAlert>}
      <div className="flex min-w-0 items-center justify-between gap-2" aria-live="polite">
        {saving || (!current && !previewError) ? <LoadingStatus label={tr(saving ? "connect-review-saving" : "common-loading")} />
          : current && (finished ? <span>{tr("connect-review-taken")}</span>
            : first ? <Button variant="link" className="h-auto min-w-0 shrink whitespace-normal px-0 text-left" onClick={jump}>
              <CircleHelp />{first.group.label || first.group.targets[0].table.name}
              {first.group.each && ` ${lines.filter(l => l.group === first.group).indexOf(first) + 1}`} · {first.problem}<ArrowRight />
            </Button> : canAllow ? <span className="flex items-center gap-2"><CircleCheck className="size-4 shrink-0" />
              {held ? words?.again ?? tr("connect-review-held") : tr("connect-review-ready")}</span> : <span>{tr("connect-review-incomplete")}</span>)}
        {review && !finished && <Button className="ml-auto" disabled={!canAllow} onClick={allow}><Check />{words?.button ?? tr("connect-review-allow")}</Button>}
      </div>
    </div>
  </div>;
}
