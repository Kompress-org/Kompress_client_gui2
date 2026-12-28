import { useState } from "react";
import { ChevronDown, FileDown } from "lucide-react";
import { translate as tr, translateRefusal } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { CopyKind, CopyState, type ReceivedDocument } from "../../api";
import { saveOriginal, StoredFile, storedFileLabels } from "../../postman/saveOriginal";
import { storedName } from "../saving";

/** The files the invoice has. One that is at the postman only is asked for there. */
export function storedFiles({ copies, provider_document_id }: Pick<ReceivedDocument, "copies" | "provider_document_id">): StoredFile[] {
  const has = (kind: CopyKind) => copies.some(copy => copy.kind === kind && (copy.state === CopyState.Saved || copy.state === CopyState.Waiting));
  return [
    ...has(CopyKind.Pdf) ? [StoredFile.Pdf] : [], StoredFile.Inbox,
    ...provider_document_id ? [StoredFile.Evidence] : [], ...has(CopyKind.Envelope) ? [StoredFile.Envelope] : [],
  ];
}

export function SaveFiles({ profile, item }: { profile: string; item: ReceivedDocument }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(file: StoredFile) {
    setBusy(true);
    setError("");
    try {
      await saveOriginal(file, { profile_name: profile, channel: item.channel, id: item.id }, storedName(item, file));
    } catch (cause) { setError(translateRefusal(cause)); }
    finally { setBusy(false); }
  }
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="sm" variant="outline" disabled={busy}><FileDown />{tr("received-import-save")}<ChevronDown /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {storedFiles(item).map(file => <DropdownMenuItem key={file} onSelect={() => void run(file)}>{tr(storedFileLabels[file])}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
    {error && <ErrorAlert className="basis-full">{error}</ErrorAlert>}
  </>;
}
