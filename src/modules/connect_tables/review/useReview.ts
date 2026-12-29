import { useEffect, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import type { RecordWarning } from "@/shared/record-warnings/RecordWarnings";
import type { ConfirmRequest } from "@/shared/utils/confirmService";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { tablesApi } from "@/tables/api";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { fieldsOf, type Field } from "../setup/tables";
import { CellState, Choice, connectApi, type Answer, type Connection, type Review, type ReviewRequest, type ReviewRow, type Table } from "../api";
import { answerFor, clearsReviewValues, hasReviewAnswers, withAnswer } from "./answers";
import { hasNew, unchecked } from "./recheck";
import type { Receipt } from "./useDocuments";

export type DocumentProps = {
  profile: string; connection: Connection; source: number; onAllowed: (receipt: Receipt) => void;
  /** What Allow asks first, if anything. */
  confirmAllow?: (warnings: RecordWarning[]) => ConfirmRequest | null;
};

function coversReview(connection: Connection, review: Review) {
  return review.rows.every(row => {
    const group = connection.groups.find(item => item.key === row.group);
    return group && row.targets.every(target => group.targets.some(item => item.key === target.key));
  });
}

export function useReview({ profile, connection, source, onAllowed, confirmAllow }: DocumentProps) {
  const session = useWorkspaceSession();
  const [request, setRequest] = useState<ReviewRequest>({ profile, connection: connection.name, source, answers: [] });
  const initialRows = useRef<ReviewRow[]>([]);
  const [shown, setShown] = useState<{ request: ReviewRequest; review: Review; definition: Connection }>();
  const fields = useRef(new Map<number, Field[]>());
  const definition = useRef<Connection | null>(connection);
  const [previewError, setPreviewError] = useState("");
  const [writeError, setWriteError] = useState("");
  const [saving, setSaving] = useState(false);
  const [held, setHeld] = useState(false);
  const guard = useDraftAction([profile, connection, source, request, saving]);
  const dirty = hasReviewAnswers(request.answers, initialRows.current);
  useEffect(() => registerUnsavedDiscardHandler(() => {
    if (dirty) setRequest(previous => ({ ...previous, answers: [] }));
  }), [dirty]);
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
        fields.current.clear();
        definition.current = latest;
      }
      // Empty cells and links to other new rows have no value to infer a type from.
      const tables = new Map<number, Table>();
      for (const row of review.rows) {
        for (const target of row.targets) {
          const table = target.cells.find(cell => cell.state === CellState.New)?.column.table;
          if (table && !fields.current.has(table.id)) tables.set(table.id, table);
        }
      }
      await Promise.all([...tables.values()].map(async table => {
        const structure = await tablesApi.getTableStructure(table.global ? "global" : profile, table.name);
        if (active) fields.current.set(table.id, fieldsOf(table, structure.columns));
      }));
      if (!active) return;
      if (!request.answers.length) initialRows.current = review.rows;
      setShown({ request, review, definition: definition.current });
    }).catch(cause => {
      if (active) setPreviewError(translateError(cause));
    });
    return () => { active = false; };
  }, [request, profile]);

  function confirmDiscard() {
    return {
      title: tr("connect-confirm-answers", { name: connection.name, source: String(source) }),
      description: tr("connect-confirm-answers-warning"),
      confirmLabel: tr("common-discard"), destructive: true,
    };
  }
  function change(answer: Answer) {
    if (saving) return;
    const warning = clearsReviewValues(answerFor(request.answers, answer), answer);
    void guard(warning ? confirmDiscard() : null, () => {
      setWriteError("");
      setHeld(false);
      setRequest(current => ({ ...current, answers: withAnswer(current.answers, answer) }));
    });
  }
  function leave(action: () => void) {
    if (!saving) void guard(dirty ? confirmDiscard() : null, action);
  }

  // Keep the last review mounted during editing. Only the exact request that produced it can be allowed.
  const review = shown?.review;
  const current = shown?.request === request;
  const canAllow = current && review?.complete && !!review.digest && !saving;
  function refresh() {
    setRequest(previous => ({ ...previous }));
  }

  async function allow() {
    if (!canAllow || !shown || !review) return;
    setSaving(true);
    setWriteError("");
    setHeld(false);
    try {
      // A postman can find a changed bank account only after the invoice arrived. It is asked once more,
      // and the person reads what is new before anything is written. If it did not answer the first time,
      // only what the server has learned since is read.
      const { warnings } = await connectApi.preview({ ...request, recheck_warnings: !unchecked(review.warnings) });
      if (hasNew(review.warnings, warnings)) {
        if (!alive.current) return;
        setShown({ ...shown, review: { ...review, warnings } });
        setHeld(true);
        setSaving(false);
        return;
      }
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

  function allowConfirmed() {
    const question = canAllow && review && confirmAllow?.(review.warnings);
    return question ? guard(question, allow) : allow();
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
    const missing = row.targets.find(t => t.needs_choice);
    const column = row.targets.flatMap(t => t.cells).find(c => c.missing);
    const label = missing && group.targets.find(t => t.key === missing.key);
    const problem = label?.label || label?.table.name || row.questions.find(q => q.missing)?.label || column?.column.name;
    return { row, group, answer, problem };
  }) ?? [];

  const undo = shown && shown.request.answers !== request.answers ? () => {
    void guard(dirty ? { ...confirmDiscard(), confirmLabel: tr("connect-review-undo") } : null, () => setRequest({ ...shown.request }));
  } : undefined;
  const missing = lines.filter(line => line.problem);
  return { dirty, leave, review, lines, fields: fields.current, current, missing, saving, held, previewError, writeError, canAllow, change, reopen, allow: allowConfirmed, refresh, undo };
}
