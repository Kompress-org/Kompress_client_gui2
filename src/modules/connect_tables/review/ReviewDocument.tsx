import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { Choice, connectApi, type Allowed, type Answer, type Connection, type Review, type ReviewRequest, type ReviewRow } from "../api";
import { answerFor, withAnswer } from "./answers";
import { ReviewLine } from "./ReviewLine";

export function ReviewDocument({ profile, connection, source, onAllowed }: {
  profile: string; connection: Connection; source: number; onAllowed: (receipt: Allowed & { display: string }) => void;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const session = useWorkspaceSession();
  const [request, setRequest] = useState<ReviewRequest>({ profile, connection: connection.name, source, answers: [] });
  const [shown, setShown] = useState<{ request: ReviewRequest; review: Review }>();
  const [previewError, setPreviewError] = useState("");
  const [writeError, setWriteError] = useState("");
  const [saving, setSaving] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setPreviewError("");
    void connectApi.preview(request).then(review => {
      if (active) setShown({ request, review });
    }, cause => {
      if (active) setPreviewError(translateError(cause));
    });
    return () => { active = false; };
  }, [request]);

  function change(answer: Answer) {
    setWriteError("");
    setRequest(current => ({ ...current, answers: withAnswer(current.answers, answer) }));
  }

  // Keep the last review mounted during editing. Only the exact request that produced it can be allowed.
  const review = shown?.review;
  const current = shown?.request === request;
  const canAllow = current && review?.complete && !!review.digest && !saving;
  function refresh() {
    setRequest(previous => ({ ...previous }));
  }

  async function allow() {
    if (!canAllow || !review) return;
    setSaving(true);
    setWriteError("");
    try {
      const result = await connectApi.allow(request, review.digest);
      session?.invalidateCounts();
      useWorkspace.getState().bumpRecordDataRevision();
      if (alive.current) onAllowed({ ...result, display: review.display });
    } catch (cause) {
      if (!alive.current) return;
      setSaving(false);
      setWriteError(translateError(cause));
      refresh();
    }
  }

  async function reopen(row: ReviewRow) {
    if (saving) return;
    setSaving(true);
    setWriteError("");
    try {
      await connectApi.reopen(profile, connection.name, row.group, row.source_row);
      refresh();
    } catch (cause) {
      setWriteError(translateError(cause));
    } finally {
      setSaving(false);
    }
  }

  return <div className="grid min-w-0 gap-3">
    {review && <>
      <h2 className="text-lg font-semibold"><bdi>{review.display}</bdi></h2>
      <fieldset className="grid min-w-0 gap-4" disabled={saving}>
        {review.rows.map(row => {
          const group = connection.groups.find(item => item.key === row.group);
          const answer = answerFor(request.answers, row) ?? {
            group: row.group, source_row: row.source_row, choice: Choice.Unspecified,
            main_rows: [], rows: {}, create: [], inputs: {}, accepted: [],
          };
          return group && <ReviewLine key={JSON.stringify([row.group, row.source_row])} profile={profile}
            group={group} row={row} answer={answer} change={change} reopen={() => reopen(row)} />;
        })}
      </fieldset>
    </>}
    <div className="sticky bottom-0 z-10 grid min-w-0 gap-2 border-t bg-background py-3">
      {writeError && <ErrorAlert>{writeError}</ErrorAlert>}
      {previewError && <ErrorAlert>{previewError}<Button variant="outline" size="sm" onClick={refresh}>{tr("common-retry")}</Button></ErrorAlert>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {saving || (!current && !previewError) ? <LoadingStatus label={tr(saving ? "connect-review-saving" : "common-loading")} />
          : current && !review?.complete && <p className="text-muted-foreground">{tr("connect-review-incomplete")}</p>}
        {review && <Button className="ml-auto" disabled={!canAllow} onClick={allow}><Check />{tr("connect-review-allow")}</Button>}
      </div>
    </div>
  </div>;
}
