import { useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { FileDown } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";

export function EvidenceFile({ name, data, label }: { name: string; data: string | number[] | Uint8Array; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function download() {
    setError("");
    setBusy(true);
    try {
      const ext = typeof data === "string" ? "json" : "xml";
      const path = await save({ defaultPath: `${name}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
      if (path) await writeFile(path, typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data));
    } catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }
  return <>
    <Button size="sm" variant="outline" className="justify-self-start" disabled={busy} onClick={download}>
      <FileDown />{tr(label)}
    </Button>
    {error && <ErrorAlert>{error}</ErrorAlert>}
  </>;
}
