import { Link } from "react-router-dom";
import { CircleCheck, ExternalLink, TriangleAlert } from "lucide-react";
import { translate as tr } from "@/i18n";
import type { SendingLookup } from "@/documents/lib/invoiceSending";
import type { Delivery } from "@/modules/einvoicing/api";
import { ProviderEnvironment } from "@/modules/einvoicing/postman/model";
import { deliveryPath, sendingView, type SendingView } from "@/modules/einvoicing/sending";
import { formatTemporal } from "@/shared/temporal/temporal";
import { cn } from "@/shared/utils/utils";

const tones = {
  success: "text-success-text",
  warning: "bg-warning-surface px-2 py-1 text-warning-surface-foreground",
  error: "text-destructive-text",
};

export function InvoiceSendingStatus({ sending, detail, expanded, explained = expanded }: {
  sending: NonNullable<SendingLookup>;
  expanded?: boolean;
  detail?: Delivery;
  /** Say what to do next, not only on hover. */
  explained?: boolean;
}) {
  if (sending === "loading") return <p className="mt-1 text-xs text-muted-foreground">{tr("gui-loading")}</p>;
  const view: SendingView | undefined = sending === "unavailable"
    ? { label: "documents-xml-status-unavailable", tone: "warning" } : sendingView(sending, detail);
  if (!view) return null;
  const sandbox = sending !== "unavailable" && sending.environment === ProviderEnvironment.Sandbox;
  const tone = sandbox && view.tone === "success" ? "warning" : view.tone;
  const help = view.help && tr(view.help);
  const delivery = sending !== "unavailable" && view.opensDelivery ? deliveryPath(sending) : null;
  const Icon = tone === "success" ? CircleCheck : TriangleAlert;
  return <div title={explained ? undefined : help} className={cn(
    "mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md text-xs", expanded && "p-2 text-sm", tones[tone])}>
    <span className="inline-flex items-center gap-1 font-medium">
      <Icon aria-hidden className="size-4 shrink-0" />
      {sandbox && tr("postman-sandbox") + " · "}{tr(view.label)}
    </span>
    {sending !== "unavailable" && sending.due_date && <span>{tr("einvoicing-due", { date: formatTemporal(sending.due_date) })}</span>}
    {explained && help && <span>{help}</span>}
    {expanded && delivery && <Link className="inline-flex items-center gap-1 underline" to={delivery}>
      <ExternalLink aria-hidden className="size-3.5 shrink-0" />{tr("documents-xml-open-delivery")}
    </Link>}
  </div>;
}
