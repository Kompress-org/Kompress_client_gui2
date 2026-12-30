import { useState } from "react";
import { isRendererBusy } from "@/documents/lib/documentOutput";
import { translateRefusal } from "@/i18n";

export function useInvoiceAction() {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ error: string; retryPreview?: () => void }>({ error: "" });
  function setError(error: string) { setFailure({ error }); }
  async function run<T>(work: () => Promise<T>, retryPreview?: () => void) {
    setBusy(true); setError("");
    try { return await work(); }
    catch (cause) {
      if (retryPreview && isRendererBusy(cause)) setFailure({ error: "", retryPreview });
      else setError(translateRefusal(cause));
    }
    finally { setBusy(false); }
  }
  return { busy, ...failure, setError, run };
}
