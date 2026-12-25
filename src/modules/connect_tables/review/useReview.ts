import { useEffect, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { Choice, connectApi, type Answer, type Connection, type Review, type ReviewRequest, type ReviewRow } from "../api";
import { answerFor, withAnswer } from "./answers";
import type { Receipt } from "./useDocuments";

export type DocumentProps = {
  profile: string; connection: Connection; source: number; onAllowed: (receipt: Receipt) => void;
};

function coversReview(connection: Connection, review: Review) {
  return review.rows.every(row => {
    const group = connection.groups.find(item => item.key === row.group);
    return group && row.targets.every(target => group.targets.some(item => item.key === target.key));
  });
}

export function useReview({ profile, connection, source, onAllowed }: DocumentProps) {
  const session = useWorkspaceSession();
  const [request, setRequest] = useState<ReviewRequest>({ profile, connection: connection.name, source, answers: [] });
  const [shown, setShown] = useState<{ request: ReviewRequest; review: Review; definition: Connection }>();
  const definition = useRef<Connection | null>(connection);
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
    void connectApi.preview(request).then(async review => {
      if (!active) return;
      // Another person may have added a group while this document was open.
      if (!definition.current || !coversReview(definition.current, review)) {
        const { connections } = await connectApi.list(profile);
        if (!active) return;
        const latest = connections.find(item => item.name === request.connection);
        if (!latest || !coversReview(latest, review)) throw new Error(tr("connect-review-unavailable"));
        definition.current = latest;
      }
      setShown({ request, review, definition: definition.current });
    }).catch(cause => {
      if (active) setPreviewError(translateError(cause));
    });
    return () => { active = false; };
  }, [request, profile]);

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
      if (alive.current) onAllowed({ ...result, source, display: review.display });
    } catch (cause) {
      if (!alive.current) return;
      setSaving(false);
      setWriteError(translateError(cause));
      definition.current = null;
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

  const lines = shown?.review.rows.map(row => {
    const group = shown.definition.groups.find(item => item.key === row.group)!;
    const answer = answerFor(request.answers, row) ?? {
      group: row.group, source_row: row.source_row, choice: Choice.Unspecified,
      main_rows: [], rows: {}, create: [], inputs: {}, accepted: [],
    };
    return { row, group, answer };
  }) ?? [];

  const undo = shown && shown.request.answers !== request.answers ? () => setRequest({ ...shown.request }) : undefined;
  const missing = lines.some(({ row }) => row.questions.some(q => q.missing) || row.targets.some(t => t.needs_choice));
  return { review, lines, current, missing, saving, previewError, writeError, canAllow, change, reopen, allow, refresh, undo };
}
