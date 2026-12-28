import { useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Check, FolderDown, X } from "lucide-react";
import { translate as tr, translateRefusal } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { amountOf } from "@/shared/utils/money";
import type { Channel, ReceivedDocument } from "../api";
import type { Answers } from "../answers/model";
import { approveDocuments, leftOutTexts, splitForApproval, type Approval } from "./approval";
import { documentName, supplierName } from "./ReceivedLine";
import { saveDocuments, type Saving } from "./saving";
import { rowKey } from "./state";

const nameOf = (item: ReceivedDocument) => `${supplierName(item)} · ${documentName(item)}`;

/** The work goes on only while the person is still here. */
function useHere() {
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  return () => here.current;
}

export type SavedFiles = { folder: string; results: Saving[] };

/** Lives in the list and not in the selection, because the selected rows may leave the view while the work goes on. */
export function useSaveFiles(profile: string, channelOf: (item: ReceivedDocument) => Channel | undefined) {
  const here = useHere();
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
      const results = await saveDocuments(profile, folder, items, { channelOf, progress: setDone, goOn: here });
      setSaved({ folder, results });
      return results;
    } catch (cause) { setError(translateRefusal(cause)); }
    finally { setDone(undefined); }
  }
  return { save, saving: done !== undefined, progress: tr("received-saving", { done: done ?? 0, total }), saved, error, dismiss: () => setSaved(undefined) };
}

export function BulkBar({ count, mayAnswer, busy, approve, save, clear }: {
  count: number; mayAnswer: boolean; busy: boolean; approve: () => void; save: () => void; clear: () => void;
}) {
  return <div className="flex min-w-0 flex-wrap items-center gap-2">
    <span className="mr-2 font-medium tabular-nums">{tr("received-selected", { count })}</span>
    {mayAnswer && <Button size="sm" variant="outline" disabled={busy} onClick={approve}><Check />{tr("received-approve")}</Button>}
    <Button size="sm" variant="outline" disabled={busy} onClick={save}><FolderDown />{tr("received-save-files")}</Button>
    <Button size="sm" variant="ghost" disabled={busy} onClick={clear}><X />{tr("received-clear-selection")}</Button>
  </div>;
}

function Documents({ title, items }: { title: string; items: { item: ReceivedDocument; note?: string }[] }) {
  if (!items.length) return null;
  return <section className="grid min-w-0 gap-1">
    <h3 className="font-medium">{title}</h3>
    <ul className="max-h-[30dvh] divide-y overflow-auto rounded-md border">
      {items.map(({ item, note }) => <li key={rowKey(item)} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-2">
        <bdi>{nameOf(item)}</bdi>
        <span className="whitespace-nowrap tabular-nums">{item.total && tr("postman-money", { amount: amountOf(item.total), currency: item.total.currency })}</span>
        {note && <span className="col-span-2 whitespace-pre-wrap text-muted-foreground">{note}</span>}
      </li>)}
    </ul>
  </section>;
}

export function ApproveDialog({ profile, items, channelOf, update, onDone, onClose }: {
  profile: string; items: ReceivedDocument[]; channelOf: (item: ReceivedDocument) => Channel | undefined;
  update: (item: ReceivedDocument, view: Answers) => void; onDone: (results: Approval[]) => void; onClose: () => void;
}) {
  const here = useHere();
  const [done, setDone] = useState<number>();
  const [results, setResults] = useState<Approval[]>();
  // What the person confirmed stays the same while the list below changes.
  const [{ ready, left }] = useState(() => splitForApproval(items, channelOf));
  const busy = done !== undefined && !results;

  async function run() {
    setDone(0);
    const results = await approveDocuments(profile, ready, { progress: setDone, goOn: here, update });
    setResults(results);
    onDone(results);
  }
  const failed = results?.filter(({ error }) => error) ?? [];

  return <Dialog open onOpenChange={visible => { if (!visible && !busy) onClose(); }}>
    <DialogContent className="min-w-0 grid-cols-1 text-sm [overflow-wrap:anywhere] sm:max-w-xl" showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle>{tr("received-approve-title")}</DialogTitle>
        <DialogDescription>{tr("postman-private-decision")}</DialogDescription>
      </DialogHeader>
      {results ? <>
        {results.length > failed.length && <FeedbackAlert tone="success">{tr("received-approved-count", { count: results.length - failed.length })}</FeedbackAlert>}
        <Documents title={tr("received-not-approved")} items={failed.map(({ item, error }) => ({ item, note: error }))} />
      </> : ready.length ? <Documents title={tr("received-approve-ready", { count: ready.length })} items={ready.map(item => ({
        item, note: item.ibans.map(iban => tr("received-iban", { iban })).join("\n"),
      }))} /> : <p>{tr("received-approve-none")}</p>}
      <Documents title={tr("received-approve-left")} items={left.map(({ item, reason }) => ({ item, note: tr(leftOutTexts[reason]) }))} />
      {busy && <LoadingStatus label={tr("received-approving", { done, total: ready.length })} />}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={onClose}>{tr(results || !ready.length ? "received-close" : "common-cancel")}</Button>
        {!results && ready.length > 0 && <Button disabled={busy} onClick={run}>{tr("received-approve-count", { count: ready.length })}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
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
