import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { accountingApi } from "@/modules/accounting/api";
import { MoneySum } from "@/modules/accounting/components/MoneySum";
import { AccountNumberInput } from "@/records/components/AccountNumberInput";
import { formatAccountNumberDisplay } from "@/records/lib/accountNumberInput";
import { formatTemporal, isCanonicalDate } from "@/shared/temporal/temporal";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { allocationLabels, displayMoney, initialAllocations, journalSides, validAllocations,
  type ReceivedAllocation, type ReceivedInvoice, type ReceivedJournal } from "./receivedInvoice";

export function IncomingJournal({ profile, invoice, busy, onCreate }: {
  profile: string; invoice: ReceivedInvoice; busy: boolean; onCreate: (journal: ReceivedJournal) => void;
}) {
  const sides = journalSides(invoice);
  const [open, setOpen] = useState(false);
  if (!sides) return <FeedbackAlert tone="warning">{tr("inbox-invalid-total")}</FeedbackAlert>;
  if (!open) return <Button className="justify-self-start" onClick={() => setOpen(true)}>{tr("inbox-prepare")}</Button>;
  return <JournalForm profile={profile} invoice={invoice} sides={sides} busy={busy} onCreate={onCreate} onCancel={() => setOpen(false)} />;
}

function JournalForm({ profile, invoice, sides, busy, onCreate, onCancel }: {
  profile: string; invoice: ReceivedInvoice; sides: NonNullable<ReturnType<typeof journalSides>>;
  busy: boolean; onCreate: (journal: ReceivedJournal) => void; onCancel: () => void;
}) {
  const { total } = sides;
  const [name, setName] = useState("");
  const nameLength = Array.from(name.trim()).length;
  const [date, setDate] = useState(invoice.issue_date);
  const [supplier, setSupplier] = useState("");
  const nextId = useRef(0);
  const [lines, setLines] = useState(() => initialAllocations(invoice, total, tr("inbox-expense"), tr("inbox-tax"))
    .map(line => ({ key: ++nextId.current, line })));
  const [review, setReview] = useState<{ journal: ReceivedJournal; amounts: string[] } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const allocations = lines.map(entry => entry.line);
  function update(key: number, patch: Partial<ReceivedAllocation>) {
    setLines(current => current.map(entry => entry.key === key ? { key, line: { ...entry.line, ...patch } } : entry));
  }
  async function prepareReview() {
    const journal = { journal_name: name.trim(), accounting_date: date, supplier_account: supplier.trim(), allocations };
    setPreparing(true);
    setError("");
    try {
      const amounts = await allocationLabels(journal.allocations, accountingApi.moneySum);
      setReview({ journal, amounts });
    } catch (cause) { setError(translateError(cause)); }
    finally { setPreparing(false); }
  }
  if (preparing) return <p role="status">{tr("common-loading")}</p>;
  if (review) return <section className="grid gap-3 rounded-lg border p-3 text-sm">
    <h3 className="font-semibold">{review.journal.journal_name} · {formatTemporal(review.journal.accounting_date)}</h3>
    <p>{tr("inbox-confirm-help")}</p>
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-2 tabular-nums [overflow-wrap:anywhere]">
      <span>{tr(sides.supplier)}</span>
      <span>{formatAccountNumberDisplay(review.journal.supplier_account)} · <bdi>{invoice.supplier}</bdi></span>
      <strong className="text-right">{displayMoney(total)}</strong>
      {review.journal.allocations.map((line, index) => <div key={index} className="contents">
        <span>{tr(sides.allocation)}</span>
        <span>{formatAccountNumberDisplay(line.account)} · {line.description}</span>
        <span className="text-right">{review.amounts[index]}</span>
      </div>)}
    </div>
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="outline" disabled={busy} onClick={() => setReview(null)}>{tr("common-back")}</Button>
      <Button className="h-auto whitespace-normal" disabled={busy} onClick={() => onCreate(review.journal)}>{tr("inbox-confirm")}</Button>
    </div>
  </section>;
  return <section className="grid min-w-0 gap-3 rounded-lg border p-3 text-sm">
    <h3 className="font-semibold">{tr("inbox-prepare")}</h3>
    <p className="text-muted-foreground">{tr("inbox-allocate-help")}</p>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1">{tr("inbox-journal-name")} ({nameLength}/10)
        <Input value={name} aria-invalid={nameLength > 10} onChange={event => setName(event.target.value)} />
      </label>
      <label className="grid gap-1">{tr("gui-accounting-date")}<Input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
    </div>
    <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
      <label className="grid gap-1">{tr("inbox-supplier-account")} · {tr(sides.supplier)}
        <AccountNumberInput profile={profile} value={supplier} onChange={setSupplier} />
      </label>
      <strong className="py-2 tabular-nums">{displayMoney(total)}</strong>
    </div>
    {lines.map(({ key, line }) => <div key={key} className="grid gap-2 border-t pt-2 sm:grid-cols-[1fr_1.2fr_1fr_auto] sm:items-end">
      <label className="grid gap-1">{tr("accounting-account")} · {tr(sides.allocation)}
        <AccountNumberInput profile={profile} value={line.account} onChange={account => update(key, { account })} />
      </label>
      <label className="grid gap-1">{tr("td-col-description")}
        <Input value={line.description} onChange={event => update(key, { description: event.target.value })} />
      </label>
      <label className="grid gap-1">{tr("accounting-amount")} ({total.currency})
        <Input inputMode="decimal" value={line.amount.amount} onChange={event => update(key, {
          amount: { currency: total.currency, amount: event.target.value.replace(",", ".") },
        })} />
      </label>
      <Button variant="ghost" disabled={lines.length === 1} onClick={() => setLines(lines.filter(entry => entry.key !== key))}>{tr("common-remove")}</Button>
    </div>)}
    <Button size="sm" className="justify-self-start" variant="outline" onClick={() => setLines([...lines, {
      key: ++nextId.current, line: { account: "", description: "", amount: { amount: total.amount.startsWith("-") ? "-" : "", currency: total.currency } },
    }])}><Plus />{tr("inbox-add")}</Button>
    <MoneySum currency={total.currency} amounts={allocations.map(line => line.amount.amount)}>{sum => {
      const valid = validAllocations(allocations, supplier, total, sum);
      return <div className="grid gap-2">
        <p className="tabular-nums">{tr("inbox-allocated")} · {sum} {total.currency} / {displayMoney(total)}</p>
        {!valid && <p className="text-warning-text">{tr("inbox-invalid-split")}</p>}
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>{tr("common-cancel")}</Button>
          <Button disabled={!valid || !supplier.trim() || !nameLength || nameLength > 10 || !isCanonicalDate(date)}
            onClick={prepareReview}>
            {tr("inbox-review-journal")}
          </Button>
        </div>
      </div>;
    }}</MoneySum>
  </section>;
}
