import { useState } from "react";
import { translate as tr, translateRefusal } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { OriginalFile, einvoicingApi } from "../api";
import { EvidenceFile } from "./EvidenceFile";

export function OriginalDocument({ source, profile, item }: {
  source: OriginalFile; profile: string; item: { id: string; channel: string };
}) {
  const evidence = source === OriginalFile.Evidence;
  const label = evidence ? "postman-evidence" : source === OriginalFile.Envelope ? "postman-envelope" : "inbox-original";
  const [content, setContent] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    setError("");
    try {
      setContent(await einvoicingApi.originalFile(source, { profile_name: profile, channel: item.channel, id: item.id }));
    } catch (cause) { setError(translateRefusal(cause)); }
    finally { setBusy(false); }
  }
  return <>
    <Button size="sm" variant="outline" disabled={busy} onClick={open}>{tr(label)}</Button>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {content !== undefined && <Dialog open onOpenChange={visible => { if (!visible) setContent(undefined); }}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader><DialogTitle>{tr(label)} · <bdi>{item.channel}</bdi></DialogTitle></DialogHeader>
        {content ? <>
          <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-all text-xs">{content}</pre>
          <EvidenceFile name={`${source}-${item.id}`} data={evidence ? content : new TextEncoder().encode(content)}
            label={evidence ? "postman-json" : "einvoicing-export-xml"} />
        </> : <p>{tr("postman-no-evidence")}</p>}
      </DialogContent>
    </Dialog>}
  </>;
}
