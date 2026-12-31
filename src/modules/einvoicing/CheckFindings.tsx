import { translateError } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Advanced } from "./Advanced";
import { OfficialReport } from "./local_validation/OfficialReport";
import { Severity, type Findings } from "./validation";

export function CheckFindings({ check }: { check: Findings }) {
  const technical = check.issues.filter(issue => issue.path);
  return <>
    {check.issues.map((issue, index) => <FeedbackAlert key={index} tone={issue.severity === Severity.Error ? "error" : "warning"}>
      <bdi>{translateError(issue.message)}</bdi>
    </FeedbackAlert>)}
    {technical.length > 0 && <Advanced>
      {technical.map((issue, index) => <p key={index} className="text-sm">
        <bdi>{translateError(issue.message)}</bdi> <bdi className="font-mono text-xs">{issue.path}</bdi>
      </p>)}
    </Advanced>}
    <OfficialReport report={check.official_validation ?? null} context="current" />
  </>;
}
