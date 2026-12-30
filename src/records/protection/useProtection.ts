import { useLayoutEffect, useMemo, useReducer, useRef } from "react";
import { translateError } from "@/i18n";
import type { PricingChoice } from "@/modules/pricing/lib/pricing";
import { recordsApi } from "../api";
import { confirmMovePreviews, saveRecordWithReview } from "../components/OwnerMoveReview";
import type { FieldDefinition } from "../lib/state";
import { protectionApi, type Written } from "./api";
import { activeLabel, locked, type Edit, type ProtectedRecord, type Status, type Subject } from "./model";
import { askProtection } from "./questions";
import { EditSession, type Prompt } from "./write";

export function useProtection(profile: string, table: string, scope: string,
  status: (Status & { invalidate: () => void }) | undefined, setError: (message: string) => void) {
  const [, refresh] = useReducer((value: number) => value + 1, 0);
  const session = useMemo(() => new EditSession(refresh), [profile, table, scope]);
  const pending = useRef<AbortSignal | null>(null);
  const alive = useRef<EditSession | null>(null);
  useLayoutEffect(() => {
    alive.current = session;
    pending.current = null;
    return () => { alive.current = null; session.drop(); };
  }, [session]);

  async function ask(prompt: Prompt) {
    if (alive.current !== session) return null;
    const pass = await askProtection(prompt);
    if (!pass && alive.current === session && !prompt.signal?.aborted) status?.invalidate();
    return pass;
  }

  // Return synchronously for ordinary fields so a tap can still focus the native keyboard.
  function intercept(subject: Subject | null, columns: string[], resume: () => void, explainOnly = false) {
    if (!subject || !locked(subject, columns, status, explainOnly ? null : session.pass)) return false;
    const { record, kind } = subject;
    const requested = kind === "update" ? [...new Set(columns)] : [];
    const signal = session.signal;
    if (pending.current === signal) return true;
    pending.current = signal;
    void (async () => {
      try {
        if (!await session.allow({ record, kind, columns: requested, explainOnly }, ask)) return;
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
    const record = edit.kind === "insert" ? owner : { profile, table, id: edit.id };
    const subject = record && { kind: edit.kind, record };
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

  return { locked: (subject: Subject, columns: string[]) => locked(subject, columns, status, session.pass),
    intercept, write, drop: () => session.drop(), banner: session.pass && activeLabel[session.pass.kind], session };
}
