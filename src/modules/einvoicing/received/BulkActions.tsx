import { useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderDown, X } from "lucide-react";
import { translate as tr, translateRefusal } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import type { Channel, ReceivedDocument } from "../api";
import { documentName, supplierName } from "./ReceivedLine";
import { saveDocuments, type Saving } from "./saving";
import { rowKey } from "./state";

const nameOf = (item: ReceivedDocument) => `${supplierName(item)} · ${documentName(item)}`;

export type SavedFiles = { folder: string; results: Saving[] };

/** Lives in the list and not in the selection, because the selected rows may leave the view while the work goes on. */
export function useSaveFiles(profile: string, channelOf: (item: ReceivedDocument) => Channel | undefined) {
  // The work goes on only while the person is still here.
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const [done, setDone] = useState<number>();
  const [total, setTotal] = useState(0);
  const [saved, setSaved] = useState<SavedFiles>();
  const [error, setError] = useState("");

  async function save(items: ReceivedDocument[]) {
    setError("");
    setSaved(undefined);
    try {
      const folder = await open({ directory: true });
      if (typeof folder !== "string") return;
      setTotal(items.length);
      setDone(0);
      const results = await saveDocuments(profile, folder, items, { channelOf, progress: setDone, goOn: () => here.current });
      setSaved({ folder, results });
      return results;
    } catch (cause) { setError(translateRefusal(cause)); }
    finally { setDone(undefined); }
  }
  return { save, saving: done !== undefined, progress: tr("received-saving", { done: done ?? 0, total }), saved, error, dismiss: () => setSaved(undefined) };
}

export function BulkBar({ count, busy, save, clear }: { count: number; busy: boolean; save: () => void; clear: () => void }) {
  return <div className="flex min-w-0 flex-wrap items-center gap-2">
    <span className="mr-2 font-medium tabular-nums">{tr("received-selected", { count })}</span>
    <Button size="sm" variant="outline" disabled={busy} onClick={save}><FolderDown />{tr("received-save-files")}</Button>
    <Button size="sm" variant="ghost" disabled={busy} onClick={clear}><X />{tr("received-clear-selection")}</Button>
  </div>;
}

/** What was put into the folder and what was not, with the reason. */
export function SavingResult({ folder, results, dismiss }: SavedFiles & { dismiss: () => void }) {
  const files = results.reduce((count, { saved }) => count + saved.length, 0);
  const failed = results.filter(({ errors }) => errors.length);
  const withoutPdf = results.filter(({ noPdf, saved }) => noPdf && saved.length);
  const close = <Button size="sm" variant="outline" onClick={dismiss}>{tr("received-close")}</Button>;
  return <>
    {files > 0 && <FeedbackAlert tone="success" descriptionClassName="grid gap-1">
      <p>{tr("received-saved", { files, folder })}</p>
      {withoutPdf.length > 0 && <p>{tr("received-saved-without-pdf")} <bdi>{withoutPdf.map(({ item }) => nameOf(item)).join(", ")}</bdi></p>}
      {!failed.length && close}
    </FeedbackAlert>}
    {failed.length > 0 && <ErrorAlert descriptionClassName="grid gap-1">
      <p>{tr("received-not-saved")}</p>
      <ul className="max-h-[30dvh] overflow-auto">{failed.map(({ item, errors }) => <li key={rowKey(item)}><bdi>{nameOf(item)}</bdi> · {errors.join(" ")}</li>)}</ul>
      {close}
    </ErrorAlert>}
  </>;
}
