import { useSyncExternalStore } from "react";
import { ExternalLink } from "lucide-react";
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
export type RecordWarning = { kind: { SimilarDocument: SimilarDocument } | null };

export function RecordWarnings({ profile, warnings }: { profile: string; warnings: RecordWarning[] }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const navigate = useNavigate();
  function open(other: SimilarDocument) {
    if (useWorkspace.getState().openExactRecord(profile, other.table_name, other.record_id)) navigate("/record?view=form");
    else toast.error(tr("msg-cannot-open-the-selected-record"));
  }
  return <div className="grid max-h-48 w-full min-w-0 gap-1 overflow-auto">
    {warnings.map(warning => {
      const other = warning.kind?.SimilarDocument;
      if (!other) return null;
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
