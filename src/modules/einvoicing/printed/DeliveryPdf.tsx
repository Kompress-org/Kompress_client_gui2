import { useState } from "react";
import { translate as tr } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { DeliveryStatus, type Delivery } from "../api";
import { deliveryEnvironment, ProviderEnvironment } from "../postman/model";
import { useInvoiceAction } from "../useInvoiceAction";
import type { PdfEdition } from "./DocumentPdf";
import { PrintInvoice } from "./PrintInvoice";
import type { OpenTemplates } from "./TemplateChoice";

/** The company's own PDF of an accepted eFaktúra. When it was not issued with the acceptance, a person issues it here. */
export function DeliveryPdf({ profile, delivery, mayIssue, openPdf, openTemplates, reload }: {
  profile: string; delivery: Delivery; mayIssue: boolean; openPdf: (edition: PdfEdition) => void; openTemplates: OpenTemplates; reload: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { busy, error, setError, run } = useInvoiceAction();
  const { printed, number } = delivery;
  if (printed) return <Button size="sm" variant="outline" onClick={() => openPdf({ document: printed, number })}>{tr("printed-open")}</Button>;
  if (!mayIssue || delivery.status !== DeliveryStatus.Accepted || delivery.retried
    || deliveryEnvironment(delivery) === ProviderEnvironment.Sandbox) return null;
  return <>
    <Button size="sm" variant="outline" onClick={() => { setError(""); setOpen(true); }}>{tr("printed-issue")}</Button>
    <Dialog open={open} onOpenChange={visible => { if (!busy) setOpen(visible); }}>
      <DialogContent className="max-h-[94dvh] min-w-0 grid-cols-1 overflow-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{tr("printed-issue")} · <bdi>{number}</bdi></DialogTitle>
          <DialogDescription>{tr("printed-later-help")}</DialogDescription>
        </DialogHeader>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <PrintInvoice profile={profile} target={{ Delivery: delivery.id }} number={number} templates={delivery.templates}
          busy={busy} run={run} openTemplates={openTemplates} onRefused={reload} onIssued={document => {
            setOpen(false);
            openPdf({ document, number });
            reload();
          }} />
      </DialogContent>
    </Dialog>
  </>;
}
