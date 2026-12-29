import { translate as tr, translateError } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Advanced } from "./Advanced";
import { Severity, type Findings } from "./validation";

export function ConfirmationWarnings({ issues }: Pick<Findings, "issues">) {
  const warnings = issues.filter(issue => issue.severity === Severity.Warning && (
    issue.path === "cac:AccountingSupplierParty/cac:Party/cac:PartyTaxScheme/cbc:CompanyID"
    || issue.path === "cac:AccountingCustomerParty/cac:Party/cac:PartyTaxScheme/cbc:CompanyID"
  ));
  if (!warnings.length) return null;
  return <div className="grid max-h-[35vh] gap-2 overflow-y-auto">
    {warnings.map((issue, index) => <FeedbackAlert key={index} tone="warning">
      <bdi>{translateError(issue.message)}</bdi>
    </FeedbackAlert>)}
  </div>;
}

export function CheckFindings({ check }: { check: Findings }) {
  const technical = check.issues.filter(issue => issue.path);
  return <>
    {check.provider_findings_omitted > 0 && <FeedbackAlert tone="warning">
      {tr("einvoicing-provider-omitted", { count: check.provider_findings_omitted })}
    </FeedbackAlert>}
    {check.issues.map((issue, index) => <FeedbackAlert key={index} tone={issue.severity === Severity.Error ? "error" : "warning"}>
      <bdi>{translateError(issue.message)}</bdi>
    </FeedbackAlert>)}
    {technical.length > 0 && <Advanced>
      {technical.map((issue, index) => <p key={index} className="text-sm">
        <bdi>{translateError(issue.message)}</bdi> <bdi className="font-mono text-xs">{issue.path}</bdi>
      </p>)}
    </Advanced>}
  </>;
}
