import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { recordsApi } from "../api";
import { translateError } from "../../i18n";
import { recomputeUnsavedChanges, type FormStateShape } from "./state";
import type { FormTableScript } from "./scripts";
import type { CurrencySource } from "./moneyLayout";
import { applyScriptPreview, ComputedScriptRunner, keepCleanAfterPreview, scriptPreviewInput, type ScriptPreviewBridge } from "./computedScripts";

export const recordScriptPreviewBridge: ScriptPreviewBridge = {
  prepare: (input) => recordsApi.prepareRecordScriptPreview(input.profileName, input.tableName, input.rowId, input.rowData),
  calculate: (snapshot, rowData, overridden) => recordsApi.calculateRecordScriptPreview(snapshot, rowData, overridden),
};

export function useComputedScripts(
  form: FormStateShape | null,
  scripts: readonly FormTableScript[],
  scope: string,
  currencySources: readonly CurrencySource[],
  enabled: boolean,
  delay: number,
  setForm: Dispatch<SetStateAction<FormStateShape | null>>,
): { error: string; flush: () => void } {
  const runner = useRef<ComputedScriptRunner | null>(null);
  if (!runner.current) runner.current = new ComputedScriptRunner(recordScriptPreviewBridge);
  const [error, setError] = useState("");
  const input = form ? scriptPreviewInput(form, scripts, scope, currencySources) : null;
  const key = input?.key;
  const hydrationKey = input?.hydrationKey;
  const latestKey = useRef<string | undefined>(undefined);
  latestKey.current = enabled ? key : undefined;
  // Leaving a field changes only the delay: the calculation it flushed keeps running.
  const delayRef = useRef(delay);
  delayRef.current = delay;

  useEffect(() => {
    setError("");
    const current = runner.current!;
    if (enabled && input) {
      current.schedule(input, (updates) => {
        if (latestKey.current !== input.key) return;
        setForm((previous) => {
          if (!previous) return previous;
          const next = applyScriptPreview(previous, scripts, scope, input, updates);
          if (next !== previous) {
            keepCleanAfterPreview(previous, next, updates);
            recomputeUnsavedChanges(next);
          }
          return next;
        });
      }, (cause) => { if (latestKey.current === input.key) setError(translateError(cause)); }, delayRef.current);
    }
    return () => current.cancel();
    // Computed outputs do not change these keys and must not schedule another run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, hydrationKey, scope, enabled, setForm]);

  return { error, flush: () => runner.current?.flush() };
}
