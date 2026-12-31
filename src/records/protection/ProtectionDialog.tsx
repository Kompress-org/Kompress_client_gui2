import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { useWorkspace } from "@/workspace/store";
import { switchRecordProfile } from "@/workspace/profile_switch/profileSwitch";
import { invoke } from "@/shared/api/transport";
import { getDateOrder, subscribeDateOrder, formatLocalDateTime, formatTemporal } from "@/shared/temporal/temporal";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { accountingLocation } from "@/modules/accounting/lib/accountingWorkspace";
import { unlockWithReview } from "../components/OwnerMoveReview";
import { openRecord } from "./navigation";
import { recordViews } from "./window";
import { protectionApi } from "./api";
import { parseRecordCommandError } from "../lib/recordCommandError";
import { recordSearchProfile } from "../lib/searchProfile";
import { Cause, Outcome, matchesCode, type ProtectedRecord } from "./model";
import { listenForProtection, type Question } from "./questions";
import { useInvoiceActions } from "./useInvoiceActions";
import { causeText, reviewProtection, type Reviewed } from "./review";

export function ProtectionDialog() {
  const [question, setQuestion] = useState<Question>();
  const pending = useRef<Question | undefined>(undefined);
  const continues = useRef(false);
  useEffect(() => {
    const stop = listenForProtection(next => {
      if (pending.current || next.signal?.aborted) { next.finish(false); return; }
      pending.current = next;
      setQuestion(next);
    });
    return () => { stop(); pending.current?.finish(false); pending.current = undefined; };
  }, []);
  return question && <ProtectionReview question={question} continues={continues} close={open => {
    if (pending.current !== question) return;
    pending.current = undefined;
    continues.current = open;
    // An open dialog would take the focus back from the field the person continues in.
    if (open) flushSync(() => setQuestion(undefined));
    else setQuestion(undefined);
    question.finish(open);
  }} />;
}

function ProtectionReview({ question, continues, close }: {
  question: Question; continues: RefObject<boolean>; close: Question["finish"];
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const nav = useNavigate();
  const [shown, setShown] = useState<Reviewed>();
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [restoring, setRestoring] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const code = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    setInput("");
    setShown(undefined);
    setError("");
    void reviewProtection(question, protectionApi, attempt > 0).then(result => {
      if (!active) return;
      recordViews.receive(result.record, result.status);
      if (!result.other && !result.outcome && !question.explainOnly) {
        close(true);
      } else setShown(result);
    }, cause => { if (active) setError(translateError(cause)); });
    return () => { active = false; };
  }, [question, attempt]);
  useEffect(() => {
    const cancel = () => close(false);
    if (question.signal?.aborted) cancel();
    question.signal?.addEventListener("abort", cancel);
    return () => question.signal?.removeEventListener("abort", cancel);
  }, [question, close]);
  useEffect(() => { code.current?.focus(); }, [shown, restoring]);
  const { record = question.record, reasons = [], review, outcome, other } = shown ?? {};
  const deciding = reasons[0];
  const year = recordSearchProfile(deciding?.owner?.profile ?? record.profile, question.record.profile);
  // A value filled from the record's own lines stays locked. The server gives no code for it.
  const edit = outcome === Outcome.Unlock && !question.explainOnly && !!review?.confirmation;
  const resolve = outcome === Outcome.ResolveFirst;
  const invoice = useInvoiceActions(shown, open, () => setAttempt(value => value + 1), setBusy, setError);
  const confirmation = edit || (invoice.copy && !shown?.hiddenInvoice && !question.explainOnly) ? review?.confirmation ?? null : null;
  const matches = matchesCode(input, confirmation);
  function open(target: ProtectedRecord) {
    return openRecord(target, () => { close(false); nav("/record?view=form"); })
      .catch(cause => setError(translateError(cause)));
  }
  async function resolveIn(path: string, state?: { protectedRecord: ProtectedRecord }) {
    if (!await switchRecordProfile(year)) return;
    close(false);
    nav(path, { state });
  }

  async function restore() {
    if (busy) return;
    const target = deciding.owner ?? record;
    setBusy(true);
    try {
      const { revision } = await protectionApi.status(target);
      const args = { ...target, revision, reason: input, action: "restore" };
      close(false);
      if (await unlockWithReview(target.table, target.id,
        reviewToken => invoke("change_record_status", { ...args, reviewToken }),
        () => invoke("change_record_status", { ...args, reviewToken: "" }))) {
        useWorkspace.getState().bumpRecordDataRevision();
      }
    } catch (cause) { toast.error(translateError(cause)); }
    finally { setBusy(false); }
  }

  function resolution() {
    if (!resolve || !deciding) return null;
    const { cause, source, periodId } = deciding;
    switch (cause) {
      case Cause.PeriodClosed:
      case Cause.SingleEntryPeriodClosed:
        if (!periodId) return null;
        return <Button onClick={() => void resolveIn(accountingLocation(year, periodId, "periods"))}>{tr(cause === Cause.PeriodClosed ? "protection-reopen" : "single-entry-reopen")}</Button>;
      case Cause.BankMatch:
        return <Button onClick={() => void resolveIn("/bank-reconciliation", { protectedRecord: { ...deciding.owner ?? record, profile: year } })}>
          {tr("bank-undo")}</Button>;
      case Cause.FilledFromRecord:
        return source && <Button onClick={() => void open(source)}>{tr("protection-original")}</Button>;
      case Cause.Retired:
        return <Button disabled={busy} onClick={() => restoring ? void restore() : setRestoring(true)}>{tr("row-restore")}</Button>;
      default: return null;
    }
  }

  const next = resolution();
  async function unlock(result: Reviewed) {
    if (!result.review.confirmation) return;
    setBusy(true);
    setError("");
    try {
      recordViews.unlocked(result.record, await protectionApi.unlock(result.record, result.revision,
        { ...result.review.confirmation, code: input.toUpperCase() }));
      close(true);
    } catch (cause) {
      if (parseRecordCommandError(cause)?.kind === "protection-stale") setAttempt(value => value + 1);
      else setError(translateError(cause));
    } finally { setBusy(false); }
  }

  function confirm() {
    if (busy || !matches || !review || !confirmation) return;
    if (invoice.copy) void invoice.create("copy");
    else if (edit && shown) void unlock(shown);
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) close(false); }}>
    <DialogContent onCloseAutoFocus={event => { if (continues.current) event.preventDefault(); }} className="max-h-[90dvh] overflow-y-auto" showCloseButton={false} onKeyDown={event => event.stopPropagation()}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><LockKeyhole className="size-4" aria-hidden />
          {tr("protection-title")}
        </DialogTitle>
        <DialogDescription>{record.table} #{record.id}{invoice.choice?.number && <> · <bdi>{invoice.choice.number}</bdi></>}</DialogDescription>
      </DialogHeader>
      <div role="status" aria-live="polite" className="grid gap-3 text-sm [overflow-wrap:anywhere]">
        {!shown && !error && tr("gui-working")}
        {shown?.stale && <p className="text-warning-text">{tr("protection-stale")}</p>}
        {reasons.map((reason, index) => <div key={index} className="space-y-1">
          <p>{tr(causeText[reason.cause])} {reason.source
            ? <button type="button" className="font-medium underline" disabled={busy} onClick={() => open(reason.source!)}>
                <bdi>{reason.sourceLabel || reason.source.table + " #" + reason.source.id}</bdi>
              </button> : <bdi>{reason.sourceLabel}</bdi>}
            {reason.periodStart && tr("protection-period-dates", { start: formatTemporal(reason.periodStart), end: formatTemporal(reason.periodEnd) })}</p>
          {reason.owner && <button type="button" className="underline" disabled={busy} onClick={() => open(reason.owner!)}>
            {reason.owner.table} #{reason.owner.id}
          </button>}
          <p className="text-xs text-muted-foreground">{[reason.protectedAt && formatLocalDateTime(reason.protectedAt, "minute"),
            reason.protectedBy].filter(Boolean).join(" · ")}</p>
          {reason.note && <p className="whitespace-pre-wrap"><bdi>{reason.note}</bdi></p>}
          {reason.cause === Cause.FilledFromRecord && reason.outcome === Outcome.ResolveFirst && !reason.source &&
            <p>{tr("protection-hidden-original")}</p>}
        </div>)}
        {invoice.copy && <p>{tr(shown?.hiddenInvoice ? "protection-hidden-invoice" : "protection-copy-help")}</p>}
        {other && <p>{tr("protection-other", { name: other.unlockedBy, time: formatLocalDateTime(other.locksAt, "minute") })}</p>}
        {edit && <p>{tr("protection-temporary")}</p>}
        {edit && reasons.some(reason => reason.sourceReplaces) && <p>{tr("protection-replaced")}</p>}
        {outcome === Outcome.Final && <p>{tr("protection-final")}</p>}
        {shown && !other && !outcome && <p>{tr("protection-open")}</p>}
      </div>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {confirmation && <label className="grid gap-2 text-sm">
        <span>{tr("protection-enter")} <strong className="select-all font-mono text-lg tracking-widest">{confirmation.code}</strong></span>
        <Input ref={code} autoComplete="off" autoCapitalize="characters" spellCheck={false}
          className="w-32 font-mono text-lg uppercase tracking-widest" maxLength={4} value={input} disabled={busy}
          onChange={event => setInput(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); confirm(); }
          }} />
      </label>}
      {restoring && <label className="grid gap-1 text-sm">{tr("row-reason")}
        <Input ref={code} value={input} disabled={busy} onChange={event => setInput(event.target.value)} />
      </label>}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={() => close(false)}>
          {tr(confirmation || next ? "common-cancel" : "import-progress-done-close")}
        </Button>
        {next}
        {invoice.copy && !question.explainOnly && invoice.choice?.credit &&
          <Button variant="outline" disabled={busy} onClick={() => void invoice.create("credit")}>{tr("protection-credit")}</Button>}
        {question.explainOnly && !shown?.hiddenInvoice && (outcome === Outcome.Unlock || invoice.copy) &&
          <Button onClick={() => open(record)}>{tr("protection-go")}</Button>}
        {confirmation && <Button disabled={!matches || busy} onClick={confirm}>{tr(invoice.copy ? "protection-copy" : "protection-unlock")}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
