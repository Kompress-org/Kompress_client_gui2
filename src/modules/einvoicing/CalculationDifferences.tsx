import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Severity, calculationComparison, type ReceivedDiscrepancy } from "./receivedInvoice";

export function CalculationDifferences({ discrepancies }: { discrepancies: ReceivedDiscrepancy[] }) {
  if (!discrepancies.length) return null;
  return <section className="grid min-w-0 gap-2 text-sm">
    {discrepancies.map((row, i) => {
      const { title, rule, amounts } = calculationComparison(row);
      return <FeedbackAlert key={i} tone={row.severity === Severity.Error ? "error" : "warning"} descriptionClassName="w-full gap-2">
        <h3 className="font-semibold">{tr(title)} · {tr(rule)}
          {row.line_id && <> · {tr("inbox-line")} <bdi>{row.line_id}</bdi></>}
        </h3>
        <dl className="grid w-full gap-2 sm:grid-cols-3">
          {amounts.map(([label, amount]) => <div key={label} className="min-w-0">
            <dt className="text-xs">{tr(label)}</dt>
            <dd className="font-semibold tabular-nums"><bdi>{amount}</bdi></dd>
          </div>)}
        </dl>
        <p className="font-mono text-xs"><bdi>{row.path}</bdi></p>
      </FeedbackAlert>;
    })}
    <p className="text-muted-foreground">{tr("inbox-calculation-preserved")}</p>
  </section>;
}
