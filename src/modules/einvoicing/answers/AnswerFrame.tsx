import { useId, useState, type ReactNode } from "react";
import { translate as tr, translateRefusal } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import { cn } from "@/shared/utils/utils";
import type { ReceivedDocument } from "../api";
import { ProviderEnvironment } from "../postman/model";
import type { Deciding } from "./decisions";
import { ChangedAccount, InvoiceFacts } from "./InvoiceFacts";
import { noteLimit, wordsOf, type Answers } from "./model";
import { decidedOutcome, outcomeText } from "./outcome";
import type { InvoiceFacts as Facts } from "./useInvoiceFacts";

export type AnswerDialogProps = {
  profile: string; item: ReceivedDocument; facts: Facts;
  /** What the postman said last. The decision does not wait for it. */
  view?: Answers;
  /** How many things of the document are neither linked nor marked as not needed. */
  open: number;
  /** Saves the decision with us and throws the reason when it could not be saved. */
  decide: (request: Deciding) => Promise<void>;
  /** Everything went well. The text is shown on the page. */
  done: (text: string) => void; onClose: () => void;
};

export const titleArgs = (item: ReceivedDocument) => ({ ...wordsOf(item), number: item.document_id || tr("postman-no-number") });

/**
 * One task about one invoice. It opens at once from our own data and waits for no postman. What was typed stays here whatever happens
 * to it.
 */
export function AnswerFrame({ title, help, label, request, missing, waiting, pointless, changed, children, ...props }: AnswerDialogProps & {
  title: string; help: string;
  /** What the last button says. */
  label: string;
  request: Deciding;
  /** What the person still has to fill in, in words. */
  missing?: string;
  /** Our own invoices are still being asked about the account. */
  waiting?: boolean;
  /** Nothing would change, because it is decided so already and nobody is told. */
  pointless?: boolean;
  /** The changed account with its tick. */
  changed?: ReactNode;
  children?: ReactNode;
}) {
  const { profile, item, view, facts, decide, done, onClose } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const words = wordsOf(item);
  const test = (view?.summary ?? item.answer_summary)?.environment === ProviderEnvironment.Sandbox;
  async function confirm() {
    setBusy(true);
    setError("");
    try {
      await decide(request);
      done(outcomeText(decidedOutcome(request), words));
    } catch (cause) {
      setError(translateRefusal(cause));
      setBusy(false);
    }
  }
  return <Dialog open onOpenChange={visible => { if (!visible && !busy) onClose(); }}>
    <DialogContent className={cn("min-w-0 grid-cols-1 text-sm [overflow-wrap:anywhere] sm:max-w-xl", facts.account && "sm:max-w-3xl")} showCloseButton={!busy}
      // A slip beside the dialog must not throw away what was typed.
      onInteractOutside={event => event.preventDefault()}
      onOpenAutoFocus={event => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
      <DialogHeader>
        <DialogTitle className="leading-snug"><bdi>{title}</bdi></DialogTitle>
        <DialogDescription>{help}</DialogDescription>
      </DialogHeader>
      {test && <FeedbackAlert tone="warning">{tr("answer-test", words)}</FeedbackAlert>}
      <InvoiceFacts profile={profile} item={item} account={facts.account} vouched={facts.vouched}>
        {changed ?? (facts.account && <ChangedAccount item={item} account={facts.account} />)}
      </InvoiceFacts>
      <fieldset disabled={busy} className="grid min-w-0 gap-4 empty:hidden">{children}</fieldset>
      <div className="grid min-w-0 gap-3 empty:hidden" aria-live="polite">
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {facts.error && <ErrorAlert descriptionClassName="grid justify-items-start gap-2">
          <p>{tr("received-page-compare-failed")} {facts.error}</p>
          <Button type="button" size="sm" variant="outline" onClick={facts.retry}>{tr("postman-fetch-again")}</Button>
        </ErrorAlert>}
      </div>
      <DialogFooter className="items-center">
        {missing && <p className="mr-auto min-w-0 flex-1 basis-40 text-muted-foreground max-sm:basis-full">{missing}</p>}
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{tr("common-cancel")}</Button>
        <Button type="button" className="h-auto min-h-(--control-height) whitespace-normal" disabled={busy || waiting || pointless || !!missing} onClick={() => void confirm()}>
          {busy ? tr("answer-saving") : waiting && !facts.error ? tr("answer-comparing") : label}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function Quote({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grid min-w-0 gap-1">
    <p className="font-medium">{label}</p>
    <blockquote className="border-l-2 pl-3 whitespace-pre-wrap"><bdi>{children}</bdi></blockquote>
  </div>;
}

export function TextField({ label, value, onChange, required }: { label: string; value: string; onChange: (value: string) => void; required?: boolean }) {
  const id = useId();
  return <div className="grid min-w-0 gap-2">
    <Label htmlFor={id} className="leading-snug">{label}</Label>
    <Textarea id={id} value={value} maxLength={noteLimit} required={required} onChange={event => onChange(event.target.value)} />
  </div>;
}
