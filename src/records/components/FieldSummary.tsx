import type { FieldSummaryInfo } from "@/records/lib/fieldInfo";

/** One line naming the active column and saying what kind of column it is. */
export function FieldSummary({ name, summary, script, className }: { name: string; summary: FieldSummaryInfo; script?: string; className?: string }) {
  return (
    <span className={`record-field-summary ${className ?? ""}`}>
      <span className="shrink-0 font-medium text-foreground">{name}</span>
      <span className="shrink-0" aria-hidden>·</span>
      <span className="shrink-0">{summary.kindText}</span>
      {summary.typeText && (
        <>
          <span className="shrink-0" aria-hidden>·</span>
          <span className="shrink-0">{summary.typeText}</span>
        </>
      )}
      {summary.formulaPreview && <code className="record-field-formula" title={script ?? summary.formulaPreview}>{summary.formulaPreview}</code>}
      {summary.descriptionText && (
        <>
          <span className="shrink-0" aria-hidden>·</span>
          <span className="min-w-0 truncate" title={summary.descriptionText}>{summary.descriptionText}</span>
        </>
      )}
      {summary.note && (
        <>
          <span className="shrink-0" aria-hidden>·</span>
          <span className={`shrink-0 ${summary.noteTone === "warning" ? "text-warning-text" : ""}`}>{summary.note}</span>
        </>
      )}
    </span>
  );
}
