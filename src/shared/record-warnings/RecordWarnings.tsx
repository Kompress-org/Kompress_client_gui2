import { useSyncExternalStore } from "react";
import { ExternalLink, TriangleAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { amountOf, type Money } from "@/shared/utils/money";
import { useWorkspace } from "@/workspace/store";

type SimilarDocument = {
  table_name: string; record_id: string | number; number: string;
  received_at: string | null; total: Money | null;
};
export const Code = { Unknown: 0, IbanChanged: 1, NewSupplier: 2, SenderMismatch: 3 } as const;
const Severity = { Information: 0, Warning: 1 } as const;
type ProviderWarning = { severity: typeof Severity[keyof typeof Severity]; code: typeof Code[keyof typeof Code]; message: string; unknown_code: string };
export type RecordWarning = { kind: { SimilarDocument: SimilarDocument; ProviderWarning?: never; RejectedDocument?: never; UncheckedWarnings?: never }
  | { ProviderWarning: ProviderWarning; SimilarDocument?: never; RejectedDocument?: never; UncheckedWarnings?: never }
  | { RejectedDocument: Record<string, never>; SimilarDocument?: never; ProviderWarning?: never; UncheckedWarnings?: never }
  | { UncheckedWarnings: Record<string, never>; SimilarDocument?: never; ProviderWarning?: never; RejectedDocument?: never } | null };

function advisory(warning: ProviderWarning, inline?: boolean) {
  switch (warning.code) {
    case Code.IbanChanged: return tr("postman-iban-changed");
    case Code.SenderMismatch: return tr("postman-sender-differs");
    case Code.NewSupplier: return tr("postman-new-supplier");
    default: return (inline ? warning.message : warning.unknown_code) || tr("postman-provider-warning");
  }
}

export function RecordWarnings({ profile, warnings, compact, inline }: { profile: string; warnings: RecordWarning[]; compact?: boolean; inline?: boolean }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const navigate = useNavigate();
  function open(other: SimilarDocument) {
    if (useWorkspace.getState().openExactRecord(profile, other.table_name, other.record_id)) navigate("/record?view=form");
    else toast.error(tr("msg-cannot-open-the-selected-record"));
  }
  return <div className="grid w-full min-w-0 grid-cols-1 gap-1 [overflow-wrap:anywhere]">
    {warnings.slice().sort((a, b) => Number(b.kind?.ProviderWarning?.code === Code.IbanChanged)
      - Number(a.kind?.ProviderWarning?.code === Code.IbanChanged)).map((warning, index) => {
      const notice = warning.kind?.ProviderWarning;
      if (notice) {
        // Every supplier sends a first invoice, whatever weight the postman gives it.
        const urgent = notice.severity === Severity.Warning && notice.code !== Code.NewSupplier;
        const className = urgent
          ? "min-w-0 rounded border-l-2 border-red-600 bg-red-50 px-2 py-1 text-sm text-red-800 [overflow-wrap:anywhere] dark:border-red-400 dark:bg-red-950 dark:text-red-200"
          : "min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]";
        const icon = urgent && <TriangleAlert className="mr-1 inline size-4" aria-hidden="true" />;
        if (inline && notice.code === Code.Unknown) {
          return <p key={"notice-" + index} className={className}>
            {icon}<span className={urgent ? "font-semibold" : undefined}>{tr("postman-message")}</span> · <bdi>{advisory(notice, true)}</bdi>
          </p>;
        }
        if (!notice.message) return <p key={"notice-" + index} className={className}>
          {icon}<span className={urgent ? "font-semibold" : undefined}>{advisory(notice)}</span>
        </p>;
        return <details key={"notice-" + index} open={!compact} className={className}>
          <summary className={urgent ? "cursor-pointer font-semibold" : "cursor-pointer"}>
            {icon}{advisory(notice)}
          </summary>
          {notice.message && <p className="whitespace-pre-wrap">{tr("postman-message")} · <bdi>{notice.message}</bdi></p>}
        </details>;
      }
      if (warning.kind?.RejectedDocument || warning.kind?.UncheckedWarnings) {
        return <p key={"advice-" + index} className="rounded border-l-2 border-amber-600 bg-amber-50 px-2 py-1 text-sm font-medium text-amber-900 dark:border-amber-400 dark:bg-amber-950 dark:text-amber-200">
          <TriangleAlert className="mr-1 inline size-4" aria-hidden="true" />{tr(warning.kind.UncheckedWarnings ? "postman-warnings-unchecked"
            : compact || inline ? "postman-rejected-short" : "postman-rejected-review")}
        </p>;
      }
      const other = warning.kind?.SimilarDocument;
      if (!other) return null;
      if (inline) return <button type="button" key={other.record_id}
        className="min-w-0 text-left text-amber-900 underline underline-offset-2 dark:text-amber-200" onClick={() => open(other)}>
        <bdi>{tr("postman-similar-short", { number: other.number })}</bdi>
      </button>;
      return <FeedbackAlert key={other.record_id} tone="warning" descriptionClassName="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1 basis-60">
          {tr("record-similar-document", { number: other.number })}
          {other.received_at && " " + tr("record-similar-received", { date: formatLocalDateTime(other.received_at, "minute") })}
          {other.total && " " + tr("record-similar-total", { amount: amountOf(other.total), currency: other.total.currency })}
        </span>
        <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={() => open(other)}>
          {tr("gui-open-record")} #{other.record_id}<ExternalLink />
        </Button>
      </FeedbackAlert>;
    })}
  </div>;
}
