import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { accountingApi } from "@/modules/accounting/api";
import { MoneySum } from "@/modules/accounting/components/MoneySum";
import { RateSelectionFields } from "@/modules/exchange_rates/components/RateSelectionFields";
import { RateSource, currencyConversionOptions, defaultRateSelection, type RateSelectionDraft } from "@/modules/exchange_rates/currencyConversion";
import { AccountNumberInput } from "@/records/components/AccountNumberInput";
import { formatAccountNumberDisplay } from "@/records/lib/accountNumberInput";
import { formatTemporal, isCanonicalDate } from "@/shared/temporal/temporal";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { VatRoundingWarning } from "./VatRoundingWarning";
import { CalculationDifferences } from "./CalculationDifferences";
import { allocationLabels, canConfirmCalculations, canConfirmVat, displayMoney, initialAllocations, journalPreviewStep, journalSides,
  sameDiscrepancies, sameVatDifferences, validAllocations, type ReceivedDiscrepancy,
  type ReceivedAllocation, type ReceivedInvoice, type ReceivedJournal, type ReceivedJournalConversion, type ReceivedJournalPreview,
  type ReceivedVatDifference } from "./receivedInvoice";

type JournalProps = {
  profile: string; invoice: ReceivedInvoice; busy: boolean; differences: ReceivedVatDifference[];
  discrepancies: ReceivedDiscrepancy[];
  onCreate: (journal: ReceivedJournal, acknowledgeVatRounding: boolean, acknowledgeCalculationWarning: boolean) => void;
  onPreview: (journal: ReceivedJournal) => Promise<ReceivedJournalPreview>;
};

export function IncomingJournal(props: JournalProps) {
  const { invoice } = props;
  const sides = journalSides(invoice);
  const [open, setOpen] = useState(false);
  if (!sides) return <FeedbackAlert tone="warning">{tr("inbox-invalid-total")}</FeedbackAlert>;
  if (!open) return <Button className="justify-self-start" onClick={() => setOpen(true)}>{tr("inbox-prepare")}</Button>;
  return <JournalForm {...props} sides={sides} onCancel={() => setOpen(false)} />;
}

function JournalForm({ profile, invoice, differences, discrepancies, sides, busy, onPreview, onCreate, onCancel }: JournalProps & {
  sides: NonNullable<ReturnType<typeof journalSides>>; onCancel: () => void;
}) {
  const { total } = sides;
  const [name, setName] = useState("");
  const nameLength = Array.from(name.trim()).length;
  const [date, setDate] = useState(invoice.issue_date);
  const [supplier, setSupplier] = useState("");
  const nextId = useRef(0);
  const [lines, setLines] = useState(() => initialAllocations(invoice, total, tr("inbox-expense"), tr("inbox-tax"))
    .map(line => ({ key: ++nextId.current, line })));
  const [targetCurrency, setTargetCurrency] = useState("");
  const [roundingAccount, setRoundingAccount] = useState("");
  const [selection, setSelection] = useState<RateSelectionDraft>(() => ({ ...defaultRateSelection(), mode: "explicit" }));
  const [review, setReview] = useState<{
    journal: ReceivedJournal; amounts: string[]; conversion: ReceivedJournalConversion | null; balanced: boolean;
    vatDifferences: ReceivedVatDifference[]; vatAcknowledged: boolean;
    discrepancies: ReceivedDiscrepancy[]; calculationAcknowledged: boolean;
  } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const allocations = lines.map(entry => entry.line);
  function update(key: number, patch: Partial<ReceivedAllocation>) {
    setLines(current => current.map(entry => entry.key === key ? { key, line: { ...entry.line, ...patch } } : entry));
  }
  async function prepareReview(rounding = "") {
    setPreparing(true);
    setReview(null);
    setError("");
    try {
      const journal: ReceivedJournal = {
        journal_name: name.trim(), accounting_date: date, supplier_account: supplier.trim(), allocations,
        conversion_options: targetCurrency ? currencyConversionOptions(selection) : null,
        conversion_review_sha256: "", rounding_account: rounding,
      };
      const preview = await onPreview(journal);
      if (!sameVatDifferences(differences, preview.vat_differences)
        || !sameDiscrepancies(discrepancies, preview.discrepancies)) throw new Error(tr("inbox-changed"));
      const step = journalPreviewStep(total.currency, journal, preview);
      if (step === "select") {
        setTargetCurrency(preview.accounting_currency);
        return;
      }
      if (step === "invalid") throw new Error(tr("inbox-invalid-conversion"));
      const amounts = await allocationLabels(journal.allocations, accountingApi.moneySum);
      journal.conversion_review_sha256 = preview.conversion?.review_sha256 ?? "";
      setReview({ journal, amounts, conversion: preview.conversion, balanced: step === "confirm",
        vatDifferences: preview.vat_differences, vatAcknowledged: false,
        discrepancies: preview.discrepancies, calculationAcknowledged: false });
    } catch (cause) { setError(translateError(cause)); }
    finally { setPreparing(false); }
  }
  if (preparing) return <p role="status">{tr("common-loading")}</p>;
  const confirmed = review && canConfirmVat(differences, review.vatDifferences, review.vatAcknowledged)
    && canConfirmCalculations(discrepancies, review.discrepancies, review.calculationAcknowledged);
  if (review) return <section className="grid gap-3 rounded-lg border p-3 text-sm">
    <h3 className="font-semibold">{review.journal.journal_name} · {formatTemporal(review.journal.accounting_date)}</h3>
    <VatRoundingWarning differences={review.vatDifferences} />
    <CalculationDifferences discrepancies={review.discrepancies} />
    {review.conversion && <div className="grid gap-1">
      <p>{tr(selection.source === RateSource.SavedCustom ? "conversion-saved-custom" : "conversion-official")}
        {review.conversion.source_id && <> · <bdi>{review.conversion.source_id}</bdi></>}
        {review.conversion.rate_date && <> · {formatTemporal(review.conversion.rate_date)}</>}</p>
      <strong className="tabular-nums">{displayMoney(review.conversion.original_units)} = {displayMoney(review.conversion.accounting_units)}</strong>
      {selection.reason.trim() && <p className="break-words">{tr("conversion-reason")} · <bdi>{selection.reason}</bdi></p>}
    </div>}
    {review.balanced ? <p>{tr("inbox-confirm-help")}</p> : <FeedbackAlert tone="warning">
      {tr("inbox-conversion-difference", { amount: displayMoney(review.conversion?.difference ?? null) })}
    </FeedbackAlert>}
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-2 tabular-nums [overflow-wrap:anywhere]">
      <span>{tr(sides.supplier)}</span>
      <span>{formatAccountNumberDisplay(review.journal.supplier_account)} · <bdi>{invoice.supplier}</bdi></span>
      <strong className="grid text-right">{displayMoney(total)}
        {review.conversion && <span>{displayMoney(review.conversion.supplier_amount)}</span>}
      </strong>
      {review.journal.allocations.map((line, index) => <div key={index} className="contents">
        <span>{tr(sides.allocation)}</span>
        <span>{formatAccountNumberDisplay(line.account)} · {line.description}</span>
        <span className="grid text-right">{review.amounts[index]}
          {review.conversion && <strong>{displayMoney(review.conversion.allocation_amounts[index])}</strong>}
        </span>
      </div>)}
      {review.conversion?.rounding_account && <>
        <span>{tr(sides.allocation)}</span>
        <span>{formatAccountNumberDisplay(review.conversion.rounding_account)} · {tr("inbox-rounding-account")}</span>
        <strong className="text-right">{displayMoney(review.conversion.difference)}</strong>
      </>}
    </div>
    {!review.balanced && <label className="grid gap-1">{tr("inbox-rounding-account")} ({targetCurrency}) · {tr(sides.allocation)}
      <AccountNumberInput profile={profile} value={roundingAccount} onChange={setRoundingAccount} />
    </label>}
    {review.balanced && review.vatDifferences.length > 0 && <label className="flex items-start gap-2 font-medium">
      <input type="checkbox" className="mt-1" checked={review.vatAcknowledged} disabled={busy}
        onChange={event => setReview({ ...review, vatAcknowledged: event.target.checked })} />
      {tr("inbox-vat-post")}
    </label>}
    {review.balanced && review.discrepancies.length > 0 && <label className="flex items-start gap-2 font-medium">
      <input type="checkbox" className="mt-1" checked={review.calculationAcknowledged} disabled={busy}
        onChange={event => setReview({ ...review, calculationAcknowledged: event.target.checked })} />
      {tr("inbox-calculation-post")}
    </label>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="outline" disabled={busy} onClick={() => {
        setReview(null); setRoundingAccount(""); setError("");
      }}>{tr("common-back")}</Button>
      {review.balanced
        ? <Button className="h-auto whitespace-normal"
          disabled={busy || !confirmed}
          onClick={() => {
            if (busy || !confirmed) return;
            setReview({ ...review, vatAcknowledged: false, calculationAcknowledged: false });
            onCreate(review.journal, review.vatAcknowledged, review.calculationAcknowledged);
          }}>{tr("inbox-confirm")}</Button>
        : <Button disabled={busy || !roundingAccount.trim() || roundingAccount.trim() === supplier.trim()}
          onClick={() => prepareReview(roundingAccount.trim())}>{tr("inbox-review-journal")}</Button>}
    </div>
  </section>;
  return <section className="grid min-w-0 gap-3 rounded-lg border p-3 text-sm">
    <h3 className="font-semibold">{tr("inbox-prepare")}</h3>
    <VatRoundingWarning differences={differences} />
    <CalculationDifferences discrepancies={discrepancies} />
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
    {targetCurrency && <div className="grid gap-2 border-t pt-3">
      <p role="status">{tr("inbox-select-rate", { from: total.currency, to: targetCurrency })}</p>
      <RateSelectionFields value={selection} onChange={setSelection} explicitOnly />
    </div>}
    <MoneySum currency={total.currency} amounts={allocations.map(line => line.amount.amount)}>{sum => {
      const valid = validAllocations(allocations, supplier, total, sum);
      return <div className="grid gap-2">
        <p className="tabular-nums">{tr("inbox-allocated")} · {sum} {total.currency} / {displayMoney(total)}</p>
        {!valid && <p className="text-warning-text">{tr("inbox-invalid-split")}</p>}
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>{tr("common-cancel")}</Button>
          <Button disabled={!valid || !supplier.trim() || !nameLength || nameLength > 10 || !isCanonicalDate(date)}
            onClick={() => prepareReview()}>
            {tr(targetCurrency ? "conversion-preview" : "inbox-review-journal")}
          </Button>
        </div>
      </div>;
    }}</MoneySum>
  </section>;
}
