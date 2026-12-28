import { useId, useState, type ReactNode } from "react";
import { translate as tr, translateSystemMessage } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Code } from "@/shared/record-warnings/RecordWarnings";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import { cn } from "@/shared/utils/utils";
import { ReceivedKind, type ReceivedDocument } from "../api";
import { ProviderEnvironment } from "../postman/model";
import { FindingPanel } from "./AnswerHistory";
import { Work } from "./exchange";
import { ChangedAccount, CopyButton, InvoiceFacts } from "./InvoiceFacts";
import { Delivery, matchesDecision, noteLimit, notices, openEntry, sideOf, stoppedBefore, View, type Submission } from "./model";
import { isCurrent, permits } from "./offers";
import { End, isFinished, needsContact, outcomeText, type Outcome } from "./outcome";
import { isChecking, type AnswersOf } from "./useAnswers";
import type { InvoiceFacts as Facts } from "./useInvoiceFacts";

export type AnswerDialogProps = {
  profile: string; item: ReceivedDocument; answers: AnswersOf; facts: Facts;
  /** Its payment is followed in the person's own tables from then on. */
  imported: boolean;
  /** The way to our own record when the document is already in the person's tables. */
  record?: ReactNode;
  /** Everything went well. The text is shown above the list or on the page. */
  done: (text: string) => void; onClose: () => void;
};

export const titleArgs = (item: ReceivedDocument) =>
  ({ number: item.document_id || tr("postman-no-number"), kind: item.kind === ReceivedKind.CreditNote ? "credit" : "invoice" });

/** Sends what the person confirmed and keeps how it ended until the next try. */
function useConfirm({ item, answers, done }: Pick<AnswerDialogProps, "item" | "answers" | "done">, after?: string) {
  const [outcome, setOutcome] = useState<Outcome>();
  async function run(work: Promise<Outcome | undefined>) {
    setOutcome(undefined);
    const result = await work;
    if (result && isFinished(result)) done([outcomeText(result, sideOf(item)), after].filter(Boolean).join(" "));
    else setOutcome(result);
  }
  return { outcome, setOutcome, run, busy: answers.work === Work.Sending };
}

/**
 * One task about one invoice. It opens at once from our own data. Only the last button waits for the state at the postman, and what was
 * typed stays here whatever happens to it.
 */
export function AnswerFrame({ title, help, label, request, missing, waiting, pointless, after, blocked, changed, copy, children, ...props }: AnswerDialogProps & {
  title: string; help?: string;
  /** What the last button says. */
  label: string;
  request: Submission;
  /** What the person still has to fill in, in words. */
  missing?: string;
  /** Our own invoices are still being asked about the account. */
  waiting?: boolean;
  /** Nothing would change, because somebody decided the same meanwhile. */
  pointless?: boolean;
  /** One more sentence once it went out. */
  after?: string;
  /** Nothing can be confirmed here and why. */
  blocked?: string;
  /** The changed account with its tick. */
  changed?: ReactNode;
  /** The message to hand over another way. */
  copy: string;
  children?: ReactNode;
}) {
  const { profile, item, imported, answers, facts, done, onClose } = props;
  const { view, work, error, current, read, send, record } = answers;
  const { outcome, setOutcome, run, busy } = useConfirm(props, after);
  const side = sideOf(item);
  const checking = isChecking(answers) || !!waiting;
  const contact = outcome && needsContact(outcome);
  const open = view && openEntry(view);
  const unknown = open?.delivery === Delivery.Unknown;
  const stopped = view && stoppedBefore(view);
  const test = (view?.summary ?? item.answer_summary)?.environment === ProviderEnvironment.Sandbox;
  const again = outcome?.end === End.NotSent;
  // Until the state is read again nobody knows whether the decision was saved.
  const uncertain = outcome?.end === End.Uncertain;
  const permitted = permits(view, request);
  const ready = !checking && !busy && permitted && !uncertain && !pointless && !missing && !blocked && !unknown;
  const reread = !work && (!!error || !!facts.error || stopped || uncertain || !permitted && !unknown && !pointless);
  async function readAgain() {
    if (facts.error) facts.retry();
    setOutcome(undefined);
    await read();
    const { view: now } = current();
    if (!uncertain || !now || stoppedBefore(now)) return;
    // The decision went through after all.
    const { status } = request.answer;
    if (matchesDecision(now.decision.approval, status)) done([outcomeText({ end: End.Untold, decision: now.decision.approval }, side), after].filter(Boolean).join(" "));
  }
  return <Dialog open onOpenChange={visible => { if (!visible && !busy) onClose(); }}>
    <DialogContent className={cn("min-w-0 grid-cols-1 text-sm [overflow-wrap:anywhere] sm:max-w-xl", facts.account && "sm:max-w-3xl")} showCloseButton={!busy}
      // A slip beside the dialog must not throw away what was typed.
      onInteractOutside={event => event.preventDefault()}
      onOpenAutoFocus={event => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
      <DialogHeader>
        <DialogTitle className="leading-snug"><bdi>{title}</bdi></DialogTitle>
        <DialogDescription className={help ? undefined : "sr-only"}>{help ?? title}</DialogDescription>
      </DialogHeader>
      {test && <FeedbackAlert tone="warning">{tr("answer-test", { side })}</FeedbackAlert>}
      <InvoiceFacts profile={profile} item={item} imported={imported} account={facts.account}>
        {changed ?? (facts.account && <ChangedAccount item={item} account={facts.account} />)}
      </InvoiceFacts>
      {contact ? <Handover outcome={outcome} copy={copy} {...props} /> : <>
        {children && !blocked && <fieldset disabled={busy} className="grid min-w-0 gap-4">{children}</fieldset>}
        {blocked && <p>{blocked}</p>}
        <div className="grid min-w-0 gap-3 empty:hidden" aria-live="polite">
          {error && <ErrorAlert>{error}</ErrorAlert>}
          {facts.error && facts.error !== error && <ErrorAlert>{facts.error}</ErrorAlert>}
          {!work && stopped ? <Stopped answers={answers} />
            : outcome && <FeedbackAlert tone="warning">{outcomeText(outcome, side)}</FeedbackAlert>}
          {view && unknown && <fieldset disabled={!!work} className="min-w-0 rounded-md border p-3">
            <FindingPanel view={view} record={finding => run(record(finding))} /></fieldset>}
        </div>
      </>}
      <DialogFooter className="items-center">
        {!contact && missing && !checking && isCurrent(view) && !blocked && <p className="mr-auto min-w-0 flex-1 basis-40 text-muted-foreground max-sm:basis-full">{missing}</p>}
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{tr(contact || blocked || outcome?.decision ? "received-close" : "common-cancel")}</Button>
        {!contact && !blocked && reread && <Button type="button" variant="outline" onClick={() => void readAgain()}>
          {tr(uncertain ? "common-refresh" : "postman-fetch-again")}</Button>}
        {!contact && !blocked && <Button type="button" className="h-auto min-h-(--control-height) whitespace-normal" disabled={!ready} onClick={() => run(send(request))}>
          {checking && !facts.error ? tr("answer-checking") : busy ? tr("postman-contacting") : again ? tr("answer-send-again") : label}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

/** Nothing was saved or sent, why, and what the person can still do. */
function Stopped({ answers: { view } }: { answers: AnswersOf }) {
  if (!view) return null;
  const why = view.problem ? translateSystemMessage(view.problem.message) : view.state === View.Offline ? "" : tr(notices[view.state]);
  return <FeedbackAlert tone="warning" descriptionClassName="grid gap-1">
    <p className="font-medium">{tr(view.state === View.Offline ? "answer-end-stopped" : "answer-end-refused")}</p>
    {why && <p>{why}</p>}
    <p>{tr("answer-still-possible")}</p>
  </FeedbackAlert>;
}

/** The supplier can not be told through Peppol. The finished message and a way to reach them. */
function Handover({ outcome, copy, item, facts }: AnswerDialogProps & { outcome: Outcome; copy: string }) {
  // Whoever changed the account or sent the invoice under another name may have written the contact too.
  const doubtful = !!facts.account || item.warnings.some(({ kind }) => kind?.ProviderWarning?.code === Code.SenderMismatch || kind?.ProviderWarning?.code === Code.IbanChanged);
  const contact = facts.details?.contact ?? [];
  return <div className="grid min-w-0 gap-3" aria-live="polite">
    <FeedbackAlert tone="warning">{outcomeText(outcome, sideOf(item))}</FeedbackAlert>
    <Quote label={tr("answer-finished")}>{copy}</Quote>
    <CopyButton text={copy} label="answer-copy" />
    {doubtful ? <p className="font-medium">{tr("answer-contact-known")}</p>
      : contact.length > 0 && <div><p className="text-muted-foreground">{tr("answer-contact")}</p>
        {contact.map((line, index) => <p key={index} className="select-all"><bdi>{line}</bdi></p>)}</div>}
  </div>;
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
