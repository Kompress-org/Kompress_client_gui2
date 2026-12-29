import type { ReactNode } from "react";
import { ArrowRight, Check, TriangleAlert, X } from "lucide-react";
import { translate as tr, translateSystemMessage } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils/utils";
import { decisionLine } from "../../answers/AnswerHistory";
import { wordsOf } from "../../answers/model";
import { Act } from "../../answers/offers";
import type { ReceivedDocument } from "../../api";
import { hasProblem, isApproved, isRejected } from "../state";

type Props = {
  item: ReceivedDocument;
  /** How many items are neither linked nor marked, and how many of all there are. */
  open: number; total: number;
  /** Some of it is not in the tables, because a person said that it is not needed. */
  marked: boolean;
  /** The buttons of a decision in their order. Empty for a person who may only read. */
  acts: Act[]; choose: (act: Act) => void;
  /** Something changed since the approval, so it can be approved once more. */
  again?: boolean;
  /** The approval is saved, but telling the supplier failed. */
  untold?: boolean;
  /** Tells iPoštár the same decision once more. */
  askPostman?: () => void;
  /** Missing when the program can not create anything here. */
  createMissing?: () => void;
  busy: boolean;
  /** Leads to the first item that is still open. */
  showOpen: () => void;
  /** What the last click brought, until the next one. */
  said?: string; problem?: string;
  /** It brought nothing, so it is no success. */
  nothing?: boolean;
  /** The way on, once it is decided. */
  next?: { label: string; go: () => void };
};

/** What is left and what the person decides. It stays in sight below a long list. */
export function DecisionCard({ item, open, total, marked, acts, again, untold, choose, askPostman, createMissing, busy, showOpen, said, nothing, problem, next }: Props) {
  const words = wordsOf(item);
  const approved = isApproved(item), rejected = isRejected(item), decided = approved || rejected;
  const decision = item.checklist?.decision;
  const labels: Record<Act, string> = {
    // Once it is decided so, only the message is left.
    [Act.Approve]: approved ? again ? tr("answer-approve-again") : tr("answer-tell", words) : rejected ? tr("answer-change-approved", words) : tr("received-approve"),
    [Act.Reject]: rejected ? tr("answer-tell", words) : approved ? tr("answer-change-rejected", words) : tr("postman-reject"),
  };
  const finished = !decided && !open && total > 0;
  // The most likely next step is the only filled button.
  const main = finished || !decided && !total && !hasProblem(item) ? Act.Approve : undefined;
  const button = (act: Act) => <Button key={act} type="button" variant={act === main ? "default" : "outline"} disabled={busy} className="h-auto min-h-(--control-height) whitespace-normal"
    onClick={() => choose(act)}>{labels[act]}</Button>;
  // Nobody expects a rejected invoice in the tables.
  const left = open > 0 && !rejected && <button type="button" onClick={showOpen} title={tr("checklist-show-open")}
    className="cursor-pointer justify-self-start rounded-sm text-left underline decoration-dotted underline-offset-4 outline-none hover:decoration-solid focus-visible:ring-[3px] focus-visible:ring-ring">{tr("checklist-left", { count: open })}</button>;

  return <section aria-label={tr("received-decision")} className={cn("grid min-w-0 gap-3 rounded-lg border bg-card px-4 py-3 text-sm text-card-foreground [overflow-wrap:anywhere] @5xl:sticky @5xl:bottom-0 @5xl:z-10 @5xl:shadow-sm",
    (finished || approved) && "border-success-text", rejected && "border-destructive-text")}>
    <div className="grid gap-3 empty:hidden" aria-live="polite">
      {said && !decided && <Line icon={nothing ? <TriangleAlert aria-hidden className="text-warning-text" /> : <Check aria-hidden className="text-success-text" />}>{said}</Line>}
      {problem && <ErrorAlert>{problem}</ErrorAlert>}
    </div>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="grid min-w-0 flex-[1_1_14rem] gap-0.5">
        {decided ? <>
          <Line strong icon={approved ? <Check aria-hidden className="text-success-text" /> : <X aria-hidden className="text-destructive-text" />}><bdi>{decisionLine(item)}</bdi></Line>
          {decision?.note && <p className="whitespace-pre-wrap"><bdi>{decision.note}</bdi></p>}
          {item.checklist?.changed_since_decision && <Line icon={<TriangleAlert aria-hidden className="text-warning-text" />}>{tr("received-changed-help")}</Line>}
          {left && <p className="text-muted-foreground">{left}</p>}
          {said && <p aria-live="polite" className="text-muted-foreground">{said}</p>}
          {untold && <Line icon={<TriangleAlert aria-hidden className="text-warning-text" />}>{tr("answer-end-not-sent", words)}</Line>}
          {decision?.postman_waiting && !said && <p className="text-muted-foreground">{tr("received-postman-waiting")}</p>}
          {decision?.postman_refused && <div className="grid justify-items-start gap-1">
            <Line icon={<TriangleAlert aria-hidden className="text-warning-text" />}>{translateSystemMessage(decision.postman_refused)}</Line>
            {askPostman && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={askPostman}>{tr("received-postman-ask")}</Button>}
          </div>}
        </> : finished ? <>
          <Line strong icon={<Check aria-hidden className="text-success-text" />}>{tr(marked ? "checklist-finished-marked" : "checklist-finished")}</Line>
          <p className="text-muted-foreground">{tr("received-only-you")}</p>
        </> : (left || !item.not_fetched) && <p className={cn(!left && "text-muted-foreground")}>{left || tr("received-only-you")}</p>}
        {!acts.length && <p className="text-muted-foreground">{tr("received-page-ask-right")}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {/* Rejecting is the rarer way, so it stands first and the likely one last, where every dialog has it. */}
        {(decided ? acts : [...acts].reverse()).map(button)}
        {createMissing && !rejected && <Button type="button" variant={decided ? "outline" : "default"} disabled={busy} className="h-auto min-h-(--control-height) whitespace-normal" onClick={createMissing}>{tr("checklist-create-missing")}</Button>}
        {next && <Button type="button" onClick={next.go}>{next.label}<ArrowRight aria-hidden /></Button>}
      </div>
    </div>
  </section>;
}

function Line({ icon, strong, children }: { icon: ReactNode; strong?: boolean; children: ReactNode }) {
  return <p className={cn("flex min-w-0 items-start gap-2 [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0", strong && "font-semibold")}>{icon}<span className="min-w-0">{children}</span></p>;
}
