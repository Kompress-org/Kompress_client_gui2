import { useSyncExternalStore, type ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { Code, RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { formatLocalDateTime, formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { amountOf } from "@/shared/utils/money";
import { approvalLine } from "../../answers/AnswerHistory";
import { ChangedAccount, ibanInFours } from "../../answers/InvoiceFacts";
import type { Answers } from "../../answers/model";
import type { InvoiceFacts } from "../../answers/useInvoiceFacts";
import type { ReceivedDocument } from "../../api";
import { kindLabels } from "../state";

/** Who wants how much, until when and where. A changed bank account stands beside the earlier one in its own block. */
export function InvoiceHeader({ profile, item, view, facts: { account, details } }: { profile: string; item: ReceivedDocument; view?: Answers; facts: Pick<InvoiceFacts, "account" | "details"> }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  // The review repeats a rejection right above Allow, here it is the state of approval.
  const warnings = item.warnings.filter(warning => !warning.kind?.RejectedDocument && !(account && warning.kind?.ProviderWarning?.code === Code.IbanChanged));
  return <section className="grid min-w-0 gap-3 text-sm [overflow-wrap:anywhere]">
    <div>
      <h2 className="text-lg font-semibold"><bdi>{item.supplier_name || item.sender_participant_id || tr("postman-no-supplier")}</bdi></h2>
      <p>{tr(kindLabels[item.kind])} <bdi>{item.document_id || tr("postman-no-number")}</bdi></p>
    </div>
    <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2">
      <Field label="received-import-amount">{item.total
        && <strong className="text-base whitespace-nowrap tabular-nums">{tr("postman-money", { amount: amountOf(item.total), currency: item.total.currency })}</strong>}</Field>
      <Field label="received-read-issued">{item.issue_date && <span className="tabular-nums">{formatTemporal(item.issue_date)}</span>}</Field>
      <Field label="received-read-due">{item.due_date && <span className="tabular-nums">{formatTemporal(item.due_date)}</span>}</Field>
      <Field label="received-import-received">{item.received_at && <span className="tabular-nums">{formatLocalDateTime(item.received_at, "date")}</span>}</Field>
      <Field label="received-read-account">{!account && item.ibans.length > 0
        && <span className="grid tabular-nums">{item.ibans.map(iban => <bdi key={iban}>{ibanInFours(iban)}</bdi>)}</span>}</Field>
      <Field label="received-import-approval">{approvalLine(item, view)}</Field>
    </dl>
    {account && <ChangedAccount item={item} account={account} help={{ vatId: details?.vatId }} />}
    {warnings.length > 0 && <RecordWarnings compact inline profile={profile} warnings={warnings} />}
  </section>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return children ? <div className="min-w-0">
    <dt className="text-muted-foreground">{tr(label)}</dt>
    <dd>{children}</dd>
  </div> : null;
}
