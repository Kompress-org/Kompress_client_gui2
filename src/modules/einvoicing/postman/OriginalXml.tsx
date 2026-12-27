import { useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { DocumentSource, einvoicingApi } from "../api";
import { EvidenceFile } from "./EvidenceFile";

export function OriginalXml({ source, profile, item }: {
  source: DocumentSource; profile: string; item: { id: string; channel: string };
}) {
  const [xml, setXml] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    setError("");
    try {
      setXml(await einvoicingApi.originalXml(source, { profile_name: profile, channel: item.channel, id: item.id }));
    } catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }
  return <>
    <Button size="sm" variant="outline" disabled={busy} onClick={open}>{tr("inbox-original")}</Button>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {xml !== undefined && <Dialog open onOpenChange={visible => { if (!visible) setXml(undefined); }}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader><DialogTitle>{tr("inbox-original")} · <bdi>{item.channel}</bdi></DialogTitle></DialogHeader>
        <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-all text-xs">{xml}</pre>
        <EvidenceFile name={`${source}-${item.id}`} data={new TextEncoder().encode(xml)} label="einvoicing-export-xml" />
      </DialogContent>
    </Dialog>}
  </>;
}
