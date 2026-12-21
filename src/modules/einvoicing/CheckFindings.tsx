import { translate as tr, translateError } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Severity, type Findings } from "./validation";

export function CheckFindings({ check }: { check: Findings }) {
  return <>
    {check.provider_findings_omitted > 0 && <FeedbackAlert tone="warning">
      {tr("einvoicing-provider-omitted", { count: check.provider_findings_omitted })}
    </FeedbackAlert>}
    {check.issues.map((issue, index) => <FeedbackAlert key={index} tone={issue.severity === Severity.Error ? "error" : "warning"}>
      <bdi className="font-mono text-xs">{issue.path}</bdi>
      <bdi>{translateError(issue.message)}</bdi>
    </FeedbackAlert>)}
  </>;
}
