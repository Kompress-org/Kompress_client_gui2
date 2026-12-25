import { useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { translate as tr } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { ReviewLine } from "./ReviewLine";
import { useReview, type DocumentProps } from "./useReview";
import { rowLabel } from "./values";

export function ReviewDocument(props: DocumentProps) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const { profile, source } = props;
  const { review, lines, current, missing, saving, previewError, writeError, canAllow, change, reopen, allow, refresh, undo } = useReview(props);

  return <div className="grid min-w-0 gap-3">
    {review && <>
      <h2 className="text-lg font-semibold"><bdi>{rowLabel(review.display, source)}</bdi></h2>
      <fieldset className="grid min-w-0 gap-4" disabled={saving}>
        {lines.map(({ row, group, answer }) => <ReviewLine key={JSON.stringify([row.group, row.source_row])} profile={profile}
          group={group} row={row} answer={answer} change={change} reopen={() => reopen(row)} />)}
      </fieldset>
    </>}
    <div className="sticky bottom-0 z-10 grid min-w-0 gap-2 border-t bg-background py-3">
      {writeError && <ErrorAlert>{writeError}</ErrorAlert>}
      {previewError && <ErrorAlert>{previewError}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={refresh}>{tr("common-retry")}</Button>
          {undo && <Button variant="outline" size="sm" onClick={undo}>{tr("connect-review-undo")}</Button>}
        </div>
      </ErrorAlert>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {saving || (!current && !previewError) ? <LoadingStatus label={tr(saving ? "connect-review-saving" : "common-loading")} />
          : current && missing && <p className="text-muted-foreground">{tr("connect-review-incomplete")}</p>}
        {review && <Button className="ml-auto" disabled={!canAllow} onClick={allow}><Check />{tr("connect-review-allow")}</Button>}
      </div>
    </div>
  </div>;
}
