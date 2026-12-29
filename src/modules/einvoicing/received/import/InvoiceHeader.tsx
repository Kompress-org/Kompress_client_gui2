import { useSyncExternalStore, type ReactNode } from "react";
import { useAuth } from "@/auth/store";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { todayDateString } from "@/records/lib/behaviour";
import { Code, RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { formatLocalDateTime, formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { amountOf } from "@/shared/utils/money";
import { decidedBy, decisionNote } from "../../answers/AnswerHistory";
import { ChangedAccount, ibanInFours, Since } from "../../answers/InvoiceFacts";
import type { Answers } from "../../answers/model";
import { approvalOf } from "../../answers/offers";
import type { InvoiceFacts } from "../../answers/useInvoiceFacts";
import type { ReceivedDocument } from "../../api";
import { ProviderApproval } from "../../postman/model";
import { documentName, supplierName } from "../ReceivedLine";
import { StateText } from "../RowState";
import { isOverdue, isRejected, kindLabels } from "../state";

const approvals = {
  [ProviderApproval.Unspecified]: undefined, [ProviderApproval.Pending]: "approve", [ProviderApproval.Approved]: "approved", [ProviderApproval.Rejected]: "rejected",
} as const;

/** Who wants how much, until when and where. A changed bank account stands beside the earlier one in its own block. */
export function InvoiceHeader({ profile, item, imported, view, facts: { account, vouched, details, error, retry } }: {
  profile: string; item: ReceivedDocument; imported: boolean; view?: Answers; facts: Omit<InvoiceFacts, "settled">;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  // The review repeats a rejection right above Allow, here it is the state of approval.
  const warnings = item.warnings.filter(warning => !warning.kind?.RejectedDocument && !(account && warning.kind?.ProviderWarning?.code === Code.IbanChanged));
  const approval = isRejected(item) ? approvals[ProviderApproval.Rejected] : approvals[approvalOf(item, view)];
  const overdue = isOverdue(item, todayDateString(useAuth(state => state.timezone)), imported);
  // A rejection the supplier already got stays the state, whatever was decided later.
  const present = approval === approvals[approvalOf(item, view)];
  const decided = present && decidedBy(item, view);
  const note = present && decisionNote(item, view);
  return <section className="grid min-w-0 gap-3 text-sm [overflow-wrap:anywhere]">
    <div>
      <h2 className="text-lg font-semibold"><bdi>{supplierName(item)}</bdi></h2>
      <p>{item.document_id && tr(kindLabels[item.kind])} <bdi>{documentName(item)}</bdi></p>
    </div>
    <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2">
      <Field label="received-import-amount">{item.total
        && <strong className="text-base whitespace-nowrap tabular-nums">{tr("postman-money", { amount: amountOf(item.total), currency: item.total.currency })}</strong>}</Field>
      <Field label="received-read-issued">{item.issue_date && <span className="tabular-nums">{formatTemporal(item.issue_date)}</span>}</Field>
      <Field label="received-read-due">{item.due_date && (overdue ? <span className="font-medium tabular-nums text-destructive-text">{tr("received-overdue", { date: formatTemporal(item.due_date) })}</span>
        : <span className="tabular-nums">{formatTemporal(item.due_date)}</span>)}</Field>
      <Field label="received-import-received">{item.received_at && <span className="tabular-nums">{formatLocalDateTime(item.received_at, "date")}</span>}</Field>
      <Field label="received-read-account">{!account && item.ibans.length > 0
        && <span className="grid tabular-nums">{item.ibans.map(iban => <bdi key={iban}>{ibanInFours(iban)}</bdi>)}<Since source={vouched?.since} /></span>}</Field>
      <Field label="received-import-approval">{approval && <span className="flex flex-wrap items-baseline gap-x-2">
        <StateText state={{ kind: approval }} />{decided && <bdi className="text-muted-foreground">{decided}</bdi>}</span>}</Field>
    </dl>
    {note && <p className="whitespace-pre-wrap"><bdi>{note}</bdi></p>}
    {account && <ChangedAccount item={item} account={account} help={{ vatId: details?.vatId }} retry={retry} />}
    {error && <FeedbackAlert tone="warning" descriptionClassName="grid justify-items-start gap-2">
      <p>{tr("received-import-compare-failed")} {error}</p>
      <Button type="button" size="sm" variant="outline" onClick={retry}>{tr("postman-fetch-again")}</Button>
    </FeedbackAlert>}
    {warnings.length > 0 && <RecordWarnings inline profile={profile} warnings={warnings} />}
  </section>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return children ? <div className="min-w-0">
    <dt className="text-muted-foreground">{tr(label)}</dt>
    <dd>{children}</dd>
  </div> : null;
}
