import { useEffect, useEffectEvent, useState } from "react";
import { useInvoiceAction } from "../useInvoiceAction";

/** Reads again for every change of `inputs`, so a window shows the invoice as it is now. Only the latest read counts. */
export function useFiles<Value>(read: (isCurrent: () => boolean) => Promise<Value | undefined>, inputs: unknown[]) {
  const action = useInvoiceAction();
  const [files, setFiles] = useState<Value>();
  const [attempt, setAttempt] = useState(0);
  const again = () => setAttempt(count => count + 1);
  const load = useEffectEvent((isCurrent: () => boolean) => action.run(async () => {
    try {
      const next = await read(isCurrent);
      if (isCurrent()) setFiles(next);
    } catch (cause) { if (isCurrent()) throw cause; }
  }, again));
  useEffect(() => {
    setFiles(undefined);
    let current = true;
    void load(() => current);
    return () => { current = false; };
  }, [...inputs, attempt]);
  return { ...action, files, setFiles, again };
}
