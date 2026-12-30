import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";

export function PdfRetry({ onRetry }: { onRetry: () => void }) {
  return <FeedbackAlert tone="warning">
    {tr("server-document-renderer-busy")}
    <Button type="button" className="justify-self-start" variant="outline" size="sm" onClick={onRetry}>{tr("common-retry")}</Button>
  </FeedbackAlert>;
}
