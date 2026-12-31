import { toast } from "sonner";
import { translate as tr } from "@/i18n";
import { recordsApi } from "@/records/api";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { useWorkspace } from "@/workspace/store";
import { AttachFile } from "../AttachFile";
import { attachDocument, type sharedAttachmentTarget } from "../attachments";
import type { OpenTemplates } from "../printed/TemplateChoice";
import { RecordDocumentsMenu } from "../record_documents/RecordDocumentsMenu";
import { useInvoiceAction } from "../useInvoiceAction";

/** A draft is printed and issued from the same menu as on the order it follows. */
export function DraftInvoice({ profile, table, record, attachment, openTemplates, onOpen, onIssued }: {
  profile: string; table: string; record: string; attachment: ReturnType<typeof sharedAttachmentTarget>;
  openTemplates: OpenTemplates; onOpen: (table: string, record: string) => void; onIssued: () => void;
}) {
  const { busy, run, error, setError } = useInvoiceAction();
  const guard = useGuardedAction(profile, table, record);
  const open = (table: string, record: string) => run(async () => onOpen(table, record));

  return <>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void open(table, record)}>{tr("gui-open-record")}</Button>
      <RecordDocumentsMenu outlined disabled={busy} target={{ profile, owner: "", source: { profile, table, record },
        openTemplates, onOpenDocument() {}, onOpenInvoice: (table, record) => void open(table, record), onIssued }} />
      {attachment && <AttachFile described={!!attachment.description} disabled={busy} onAttach={async (file, description) => {
        let added = false;
        await guard(null, current => run(async () => {
          const result = await attachDocument(attachment, record, file, description, current, (target, data) => recordsApi.createRecord(profile, target, data));
          if (result === "postman-attachment-added") {
            added = true;
            useWorkspace.getState().bumpRecordDataRevision();
            toast.success(tr(result, { name: file.name, column: attachment.document }));
          } else if (result) setError(tr(result));
        }));
        return added;
      }} />}
    </div>
    {busy && <LoadingStatus label={tr("common-loading")} />}
    {error && <ErrorAlert>{error}</ErrorAlert>}
  </>;
}
