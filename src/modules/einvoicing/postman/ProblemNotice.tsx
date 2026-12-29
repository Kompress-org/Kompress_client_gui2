import type { ReactNode } from "react";
import { translate as tr, translateSystemMessage } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { ProblemKind, type PostmanProblem } from "./model";

/** The connection already knows it, so nobody has to ask the postman again. */
export function activatedProblem(): PostmanProblem {
  return { kind: ProblemKind.Activated, message: tr("server-postman-activated"), until: "", since: "" };
}

/** The same words wherever the postman could not be asked. `stopped` names the work in the background that stands still. */
export function ProblemNotice({ problem, stopped, openPostman, children }: {
  problem: PostmanProblem; stopped?: string; openPostman?: () => void; children?: ReactNode;
}) {
  return <FeedbackAlert tone="warning">
    {stopped && problem.since && <p>{tr(stopped, { date: formatLocalDateTime(problem.since, "minute") })}</p>}
    <p>{translateSystemMessage(problem.message)}</p>
    {children && <p>{children}</p>}
    {openPostman && problem.kind === ProblemKind.Activated &&
      <Button variant="link" className="h-auto px-0 text-current underline" onClick={openPostman}>{tr("postman-go-live")}</Button>}
  </FeedbackAlert>;
}
