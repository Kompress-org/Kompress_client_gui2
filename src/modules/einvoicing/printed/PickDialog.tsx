import { CircleCheck } from "lucide-react";
import { translate as tr, translateSystemMessage } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import type { Channel, PreparedInvoice } from "../api";
import { ProviderEnvironment, type PostmanProblem } from "../postman/model";
import { CustomerState, mayCheckCustomers, type Customer } from "../prepared/customer";
import { CustomerNote, invoiceSummary, reachableText } from "../prepared/PreparedInvoices";
import { suggestionReason, Way, wayLabels } from "./model";

type Pick = {
  invoice: PreparedInvoice; channel?: Channel; customer?: Customer; problem?: PostmanProblem;
  maySend: boolean; mayIssue: boolean; onPick: (way: Way) => void; openPostman: () => void;
};

/** Only a connected iPoštár can ask the customer register, so this also says when nobody could. */
export function RegisterAnswer({ invoice, channel, customer, problem }: Pick) {
  if (customer?.state === CustomerState.Reachable) return <p className="flex items-center gap-1.5">
    <CircleCheck aria-hidden className="size-4 shrink-0 text-green-800 dark:text-green-300" />{reachableText(customer)}
  </p>;
  const name = invoice.customer || invoice.recipient_participant_id;
  if (customer) return <CustomerNote name={name} customer={customer}
    sandbox={channel?.account?.environment === ProviderEnvironment.Sandbox} />;
  return <div className="text-muted-foreground">
    <p>{!mayCheckCustomers(channel) ? tr("printed-register-not-asked")
      : !invoice.recipient_participant_id ? tr("printed-register-no-address") : tr("postman-customer-unknown", { name })}</p>
    {problem && <p>{translateSystemMessage(problem.message)}</p>}
  </div>;
}

/** Two equal ways with the suggestion above them. The program never picks one of them. */
export function PickWay(pick: Pick) {
  const { invoice, channel, maySend, mayIssue, onPick, openPostman } = pick;
  const sandbox = channel?.account?.environment === ProviderEnvironment.Sandbox;
  return <div className="@container/pick grid min-w-0 gap-3 text-sm [overflow-wrap:anywhere]">
    <bdi className="font-medium">{[invoice.number || tr("postman-no-number"), invoiceSummary(invoice)].filter(Boolean).join(" · ")}</bdi>
    <FeedbackAlert>{tr(suggestionReason(invoice.suggestion))}</FeedbackAlert>
    <RegisterAnswer {...pick} />
    <div className="grid gap-3 @xl/pick:grid-cols-2">
      {([
        { way: Way.Electronic, help: sandbox ? "postman-confirm-send-test" : "printed-electronic-help", choose: "printed-choose-electronic",
          refused: maySend ? undefined : "printed-no-right-send", connected: !!channel },
        { way: Way.OnlyPdf, help: "printed-only-pdf-help", choose: "printed-choose-pdf",
          refused: mayIssue ? undefined : "printed-no-right-issue", connected: true },
      ] as const).map(({ way, help, choose, refused, connected }) =>
        <section key={way} className="grid min-w-0 content-between gap-3 rounded-lg border p-3">
          <div className="grid gap-1">
            <h3 className="font-semibold">{tr(wayLabels[way])}</h3>
            <p>{tr(help)}</p>
            {refused ? <p className="text-warning-text">{tr(refused)}</p>
              : !connected && <Button variant="link" className="h-auto justify-self-start whitespace-normal px-0 text-left" onClick={openPostman}>
                {tr("postman-connect-first")}
              </Button>}
          </div>
          <Button variant="outline" className="h-auto min-h-9 whitespace-normal" disabled={!!refused || !connected} onClick={() => onPick(way)}>{tr(choose)}</Button>
        </section>)}
    </div>
  </div>;
}

export function PickDialog({ onClose, ...pick }: Pick & { onClose: () => void }) {
  return <Dialog open onOpenChange={visible => { if (!visible) onClose(); }}>
    {/* The focus stays outside both ways, so Enter alone never picks one. */}
    <DialogContent className="sm:max-w-2xl" aria-describedby={undefined}
      onOpenAutoFocus={event => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
      <DialogHeader><DialogTitle>{tr("printed-pick-title")}</DialogTitle></DialogHeader>
      <PickWay {...pick} />
    </DialogContent>
  </Dialog>;
}
