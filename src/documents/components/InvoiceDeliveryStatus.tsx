import { CircleCheck, TriangleAlert } from "lucide-react";
import { translate as tr } from "@/i18n";
import type { InvoiceDelivery } from "@/documents/lib/invoiceDelivery";
import { formatTemporal } from "@/shared/temporal/temporal";
import { cn } from "@/shared/utils/utils";

const labels = {
  loading: "gui-loading",
  unavailable: "documents-xml-status-unavailable",
  unsent: "documents-xml-issued-unsent",
  sending: "postman-sending",
  unconfirmed: "einvoicing-unconfirmed",
  sent: "documents-xml-sent",
  rejected: "einvoicing-rejected",
  failed: "einvoicing-failed",
  noTransfer: "postman-issued",
} as const;

export function InvoiceDeliveryStatus({ delivery, expanded }: {
  delivery: InvoiceDelivery;
  expanded?: boolean;
}) {
  const { status, sandbox, deadline } = delivery;
  const sent = status === "sent" && !sandbox;
  const problem = status === "rejected" || status === "failed";
  const verify = status === "sending" || status === "unconfirmed" || status === "failed" || status === "unavailable";
  const Icon = sent ? CircleCheck : TriangleAlert;
  return <div title={verify && !expanded ? tr("documents-xml-verify") : undefined} className={cn("mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md text-xs",
    expanded && "p-2 text-sm", status === "loading" ? "text-muted-foreground" : sent ? "text-success-text"
      : problem ? "text-destructive-text" : "bg-warning-surface px-2 py-1 text-warning-surface-foreground")}>
    <span className="inline-flex items-center gap-1 font-medium">
      {status !== "loading" && <Icon aria-hidden className="size-4 shrink-0" />}
      {sandbox && tr("postman-sandbox") + " · "}{tr(labels[status])}
    </span>
    {deadline && <span>{tr("einvoicing-due", { date: formatTemporal(deadline) })}</span>}
    {expanded && verify && <span>{tr("documents-xml-verify")}</span>}
  </div>;
}
