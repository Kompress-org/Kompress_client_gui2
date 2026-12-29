import { useSyncExternalStore, type ReactNode } from "react";
import { useAuth } from "@/auth/store";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { todayDateString } from "@/records/lib/behaviour";
import { Code, RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { formatLocalDateTime, formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { amountOf } from "@/shared/utils/money";
import { ChangedAccount, ibanInFours, Since } from "../../answers/InvoiceFacts";
import type { InvoiceFacts } from "../../answers/useInvoiceFacts";
import type { ReceivedDocument } from "../../api";
import { documentName, supplierName } from "../ReceivedLine";
import { isOverdue, kindLabels } from "../state";

/** Who wants how much, until when and where. A changed bank account stands beside the earlier one in its own block. */
export function InvoiceHeader({ profile, item, facts: { account, vouched, details, error, retry }, children }: {
  profile: string; item: ReceivedDocument; facts: Omit<InvoiceFacts, "settled">;
  /** How far the invoice is. */
  children: ReactNode;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  // A rejection is already the state of the invoice.
  const warnings = item.warnings.filter(warning => !warning.kind?.RejectedDocument && !(account && warning.kind?.ProviderWarning?.code === Code.IbanChanged));
  const overdue = isOverdue(item, todayDateString(useAuth(state => state.timezone)));
  return <section className="grid min-w-0 gap-3 text-sm [overflow-wrap:anywhere]">
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
      <h2 className="min-w-0 text-lg font-semibold">{item.document_id && `${tr(kindLabels[item.kind])} `}<bdi>{documentName(item)}</bdi> · <bdi>{supplierName(item)}</bdi></h2>
      {item.total && <strong className="text-lg whitespace-nowrap tabular-nums">{tr("postman-money", { amount: amountOf(item.total), currency: item.total.currency })}</strong>}
    </div>
    <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-1">
      <Field label="received-read-issued">{item.issue_date && formatTemporal(item.issue_date)}</Field>
      {overdue ? <div className="font-medium tabular-nums text-destructive-text">{tr("received-overdue", { date: formatTemporal(item.due_date) })}</div>
        : <Field label="received-read-due">{item.due_date && formatTemporal(item.due_date)}</Field>}
      <Field label="received-page-received">{item.received_at && formatLocalDateTime(item.received_at, "date")}</Field>
      <Field label="received-read-account">{!account && item.ibans.length > 0
        && <>{item.ibans.map(iban => <bdi key={iban} className="mr-3">{ibanInFours(iban)}</bdi>)}<Since source={vouched?.since} /></>}</Field>
    </dl>
    {children}
    {account && <ChangedAccount item={item} account={account} help={{ vatId: details?.vatId }} />}
    {error && <FeedbackAlert tone="warning" descriptionClassName="grid justify-items-start gap-2">
      <p>{tr("received-page-compare-failed")} {error}</p>
      <Button type="button" size="sm" variant="outline" onClick={retry}>{tr("postman-fetch-again")}</Button>
    </FeedbackAlert>}
    {warnings.length > 0 && <RecordWarnings inline profile={profile} warnings={warnings} />}
  </section>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return children ? <div className="min-w-0">
    <dt className="inline text-muted-foreground">{tr(label)}</dt> <dd className="inline tabular-nums">{children}</dd>
  </div> : null;
}
