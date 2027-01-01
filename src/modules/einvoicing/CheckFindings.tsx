import { translateError } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Advanced } from "./Advanced";
import { OfficialReport } from "./local_validation/OfficialReport";
import { Severity, type Findings } from "./validation";

export function CheckFindings({ check }: { check: Findings }) {
  const technical = check.problems.filter(problem => problem.path);
  return <>
    {check.problems.map((problem, index) => <FeedbackAlert key={index} tone={problem.severity === Severity.Error ? "error" : "warning"}>
      <bdi>{translateError(problem.message)}</bdi>
    </FeedbackAlert>)}
    {technical.length > 0 && <Advanced>
      {technical.map((problem, index) => <p key={index} className="text-sm">
        <bdi>{translateError(problem.message)}</bdi> <bdi className="font-mono text-xs">{problem.path}</bdi>
      </p>)}
    </Advanced>}
    <OfficialReport report={check.official_validation ?? null} context="current" />
  </>;
}
