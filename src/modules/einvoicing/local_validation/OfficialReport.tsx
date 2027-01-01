import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Severity } from "../validation";
import { maxOfficialProblems, OfficialLayer, validReport, type OfficialValidation } from "./report";

const layers = {
  [OfficialLayer.Xsd]: "UBL 2.1 XSD",
  [OfficialLayer.En16931]: "EN 16931",
  [OfficialLayer.Peppol]: "Peppol BIS",
};

const titles = {
  current: "einvoicing-official-current",
  issued: "einvoicing-official-issued",
  received: "einvoicing-official-received",
};

export function OfficialReport({ report, context }: {
  report: OfficialValidation | null; context: keyof typeof titles;
}) {
  if (!report) return null;
  if (!validReport(report)) return <FeedbackAlert tone="warning">{tr("einvoicing-official-invalid")}</FeedbackAlert>;
  return <section className="grid min-w-0 gap-2 text-sm">
    <h3 className="font-semibold">{tr(titles[context], { version: report.version })}</h3>
    {!report.problems.length ? <p className="text-muted-foreground">{tr("einvoicing-official-clear")}</p> :
      <div className="grid max-h-[32dvh] gap-2 overflow-y-auto" tabIndex={0}>
        {context !== "current" && <p className="text-muted-foreground">{tr("einvoicing-official-advice")}</p>}
        {report.problems.map((problem, index) => {
          const error = problem.severity === Severity.Error;
          return <FeedbackAlert key={index} tone={error ? "error" : "warning"}>
            <strong>{tr(error ? "einvoicing-official-error" : "einvoicing-official-warning")} · {layers[problem.layer]} · <bdi>{problem.rule_id}</bdi></strong>
            <bdi>{problem.message}</bdi>
            {problem.location && <bdi className="font-mono text-xs">{problem.location}</bdi>}
          </FeedbackAlert>;
        })}
      </div>}
    {report.problems.length === maxOfficialProblems && <p>{tr("einvoicing-official-limit")}</p>}
  </section>;
}
