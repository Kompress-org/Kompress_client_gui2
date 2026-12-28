import { useSyncExternalStore, type ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { Code, RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { formatLocalDateTime, formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { amountOf } from "@/shared/utils/money";
import { cn } from "@/shared/utils/utils";
import { ReceivedKind, type ReceivedDocument } from "../../api";
import { ProviderApproval } from "../../postman/model";
import { documentName, supplierName } from "../ReceivedLine";
import { StateText } from "../RowState";
import { isRejected } from "../state";

export const kindLabels: Record<ReceivedKind, string> = {
  [ReceivedKind.Unspecified]: "received-read-invoice", [ReceivedKind.Invoice]: "received-read-invoice",
  [ReceivedKind.CreditNote]: "received-read-credit-note", [ReceivedKind.SelfBilling]: "received-read-self-billing",
};

const approvals = {
  [ProviderApproval.Unspecified]: undefined, [ProviderApproval.Pending]: "approve", [ProviderApproval.Approved]: "approved", [ProviderApproval.Rejected]: "rejected",
} as const;

/** Who wants how much, until when and where. A changed bank account stands out at the account itself and in the warning below. */
export function InvoiceHeader({ profile, item }: { profile: string; item: ReceivedDocument }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const changed = item.warnings.some(warning => warning.kind?.ProviderWarning?.code === Code.IbanChanged);
  // The review repeats a rejection right above Allow, here it is the state of approval.
  const warnings = item.warnings.filter(warning => !warning.kind?.RejectedDocument);
  const approval = isRejected(item) ? approvals[ProviderApproval.Rejected] : approvals[item.provider_approval];
  return <section className="grid min-w-0 gap-3 text-sm [overflow-wrap:anywhere]">
    <div>
      <h2 className="text-lg font-semibold"><bdi>{supplierName(item)}</bdi></h2>
      <p>{item.document_id && tr(kindLabels[item.kind])} <bdi>{documentName(item)}</bdi></p>
    </div>
    <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2">
      <Field label="received-import-amount">{item.total
        && <strong className="text-base whitespace-nowrap tabular-nums">{tr("postman-money", { amount: amountOf(item.total), currency: item.total.currency })}</strong>}</Field>
      <Field label="received-read-issued">{item.issue_date && <span className="tabular-nums">{formatTemporal(item.issue_date)}</span>}</Field>
      <Field label="received-read-due">{item.due_date && <span className="tabular-nums">{formatTemporal(item.due_date)}</span>}</Field>
      <Field label="received-import-received">{item.received_at && <span className="tabular-nums">{formatLocalDateTime(item.received_at, "date")}</span>}</Field>
      <Field label="received-read-account">{item.ibans.length > 0
        && <span className={cn("grid tabular-nums", changed && "rounded border-2 border-red-600 bg-red-50 px-2 font-semibold text-red-800 dark:border-red-400 dark:bg-red-950 dark:text-red-200")}>
          {item.ibans.map(iban => <bdi key={iban}>{iban}</bdi>)}
        </span>}</Field>
      <Field label="received-import-approval">{approval && <StateText state={{ kind: approval }} />}</Field>
    </dl>
    {warnings.length > 0 && <RecordWarnings inline profile={profile} warnings={warnings} />}
  </section>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return children ? <div className="min-w-0">
    <dt className="text-muted-foreground">{tr(label)}</dt>
    <dd>{children}</dd>
  </div> : null;
}
