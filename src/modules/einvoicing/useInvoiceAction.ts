import { useState } from "react";
import { translateRefusal } from "@/i18n";

export function useInvoiceAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run<T>(work: () => Promise<T>) {
    setBusy(true); setError("");
    try { return await work(); }
    catch (cause) { setError(translateRefusal(cause)); }
    finally { setBusy(false); }
  }
  return { busy, error, setError, run };
}

export type RunInvoiceAction = ReturnType<typeof useInvoiceAction>["run"];
