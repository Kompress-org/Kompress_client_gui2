import { useLayoutEffect, useMemo, useReducer, useRef } from "react";
import { translateError } from "@/i18n";
import type { PricingChoice } from "@/modules/pricing/lib/pricing";
import { recordsApi } from "../api";
import { confirmMovePreviews, saveRecordWithReview } from "../components/OwnerMoveReview";
import type { RecordStatus } from "../lib/lifecycle";
import type { FieldDefinition } from "../lib/state";
import { protectionApi, type Written } from "./api";
import { covers, outcomeFor, Outcome, sameRecord, type Edit, type ProtectedRecord, type Subject } from "./model";
import { askProtection } from "./questions";
import { EditSession } from "./write";

export function useProtection(profile: string, table: string, scope: string, setError: (message: string) => void) {
  const [, refresh] = useReducer((value: number) => value + 1, 0);
  const session = useMemo(() => new EditSession(refresh), [profile, table, scope]);
  const pending = useRef<AbortSignal | null>(null);
  const alive = useRef<EditSession | null>(null);
  const checked = useRef<{ record: ProtectedRecord; status: RecordStatus } | null>(null);
  useLayoutEffect(() => {
    alive.current = session;
    pending.current = null;
    checked.current = null;
    return () => { alive.current = null; session.drop(); };
  }, [session]);

  function locked(subject: Subject, columns: string[], status?: RecordStatus) {
    const cached = checked.current;
    const row = status ?? (cached && sameRecord(cached.record, subject.record) ? cached.status : undefined);
    if (!row) return false;
    const requested = subject.kind === "update" ? columns : [];
    const outcome = outcomeFor(row.protections, requested);
    return outcome !== Outcome.Open && (outcome !== Outcome.EditOnce || !covers(session.pass, subject, requested));
  }

  // Return synchronously for ordinary fields so a tap can still focus the native keyboard.
  function intercept(subject: Subject | null, columns: string[], status: RecordStatus | undefined,
    resume: () => void, explainOnly = false) {
    if (!subject) return false;
    const { record, kind } = subject;
    const requested = kind === "update" ? [...new Set(columns)] : [];
    const cached = checked.current;
    const known = status ?? (cached && sameRecord(cached.record, record) ? cached.status : undefined);
    if (known && (explainOnly ? outcomeFor(known.protections, requested) === Outcome.Open : !locked(subject, requested, known))) return false;
    const signal = session.signal;
    if (pending.current === signal) return true;
    pending.current = signal;
    void (async () => {
      try {
        const row = known ?? await protectionApi.status(record);
        if (alive.current !== session || signal.aborted) return;
        checked.current = { record, status: row };
        if (!known && row.protections.length) refresh();
        if (explainOnly ? outcomeFor(row.protections, requested) !== Outcome.Open : locked(subject, requested, row)) {
          if (!await session.allow({ record, kind, columns: requested, explainOnly }, askProtection)) return;
        }
        if (alive.current === session && !signal.aborted) resume();
      } catch (error) {
        if (alive.current === session && !signal.aborted) setError(translateError(error));
      } finally {
        if (pending.current === signal) pending.current = null;
      }
    })();
    return true;
  }

  async function write(edit: Edit, fields: readonly FieldDefinition[], owner: ProtectedRecord | null = null,
    pricing: PricingChoice[] | null = null, bulk = false): Promise<Written | null> {
    if (alive.current !== session) return null;
    const record = edit.kind === "insert" ? owner : { profile, table, id: edit.id };
    const subject = record && { kind: edit.kind, record };
    const ask = async (prompt: Parameters<typeof askProtection>[0]) => {
      if (alive.current !== session) return null;
      return askProtection(prompt);
    };
    return session.write<Written>({
      subject, edit, bulk, ask,
      normal: () => {
        switch (edit.kind) {
          case "update": return saveRecordWithReview(profile, table, fields, edit.id, edit.data, edit.revision, pricing, undefined, "editor");
          case "insert": return recordsApi.createRecord(profile, table, edit.data, pricing, edit.operation, "editor");
          case "delete": return recordsApi.deleteRecord(profile, table, edit.id, edit.revision, "editor");
        }
      },
      apply: (change, confirmation, token) => {
        if (pricing?.length) throw { i18n_key: "protection-pricing" };
        return protectionApi.change(profile, table, change, confirmation, token);
      },
      preview: (change, confirmation) => protectionApi.preview(profile, table, change, confirmation),
      confirm: preview => confirmMovePreviews(table, [{ ...preview, id: record?.id ?? "" }]),
    });
  }

  function drop() {
    checked.current = null;
    session.drop();
  }
  return { locked, intercept, write, drop, allowed: !!session.pass, session };
}
