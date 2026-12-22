import type { DocumentSource } from "@/documents/lib/documentSnapshot";
import { translate as tr, translateError } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Severity, type Findings } from "./validation";

export function CheckFindings({ check, sources, onOpen, disabled }: {
  check: Findings;
  sources: DocumentSource[];
  onOpen: (source: DocumentSource) => void;
  disabled: boolean;
}) {
  return <>
    {check.provider_findings_omitted > 0 && <FeedbackAlert tone="warning">
      {tr("einvoicing-provider-omitted", { count: check.provider_findings_omitted })}
    </FeedbackAlert>}
    {check.issues.map((issue, index) => {
      const field = [issue.table_name, issue.column_name].filter(Boolean).join(" · ");
      const rows = [...new Map(sources.filter(source => source.table_name === issue.table_name)
        .map(row => [JSON.stringify([row.profile_name, row.record_id]), row])).values()];
      const link = (row: DocumentSource, label: string) => <button key={JSON.stringify([row.profile_name, row.record_id])} disabled={disabled}
        className="w-fit text-left font-semibold underline" onClick={() => onOpen(row)}>{label}</button>;
      return <FeedbackAlert key={index} tone={issue.severity === Severity.Error ? "error" : "warning"}>
        {field && (rows.length === 1 ? link(rows[0], field) : <strong>{field}</strong>)}
        <bdi>{translateError(issue.message)}</bdi>
        {rows.length > 1 && <details>
          <summary className="cursor-pointer">{tr("documents-source-records")}</summary>
          <div className="flex flex-wrap gap-2">{rows.map(row => link(row, "#" + row.record_id))}</div>
        </details>}
        {issue.path && <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">XML</summary>
          <bdi className="font-mono">{issue.path}</bdi>
        </details>}
      </FeedbackAlert>;
    })}
  </>;
}
