import { useState } from "react";
import { FileDown } from "lucide-react";
import { translate as tr, translateRefusal } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import type { OriginalFile } from "../api";
import { saveOriginal, storedFileLabels } from "./saveOriginal";

/** Saves the file as it is stored. */
export function OriginalDocument({ source, profile, item, name = `${source}-${item.id}` }: {
  source: OriginalFile; profile: string; item: { id: string; channel: string }; name?: string;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    setError("");
    try {
      await saveOriginal(source, { profile_name: profile, channel: item.channel, id: item.id }, name);
    } catch (cause) { setError(translateRefusal(cause)); }
    finally { setBusy(false); }
  }
  return <>
    <Button size="sm" variant="outline" disabled={busy} onClick={download}><FileDown />{tr(storedFileLabels[source])}</Button>
    {error && <ErrorAlert>{error}</ErrorAlert>}
  </>;
}
