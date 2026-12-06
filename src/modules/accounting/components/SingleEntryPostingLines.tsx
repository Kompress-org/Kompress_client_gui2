import { amountOf, moneyIn, type Money } from "@/shared/utils/money";
import { useEffect, useState } from "react";
import { accountingApi } from "@/modules/accounting/api";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { LineTarget, type PostingLine, type Workspace } from "@/modules/accounting/lib/singleEntryAccounting";
import { lineCurrency, newLine, selectedChoice } from "@/modules/accounting/lib/singleEntryDrafts";
import { Hint } from "@/shared/ui/hint";

const selectClass = "h-9 rounded-md border bg-background px-2 text-sm";

function AmountInput({ value, currency, onChange }: { value: Money | null; currency: string; onChange: (value: Money | null) => void }) {
  const [text, setText] = useState(() => amountOf(value));
  useEffect(() => { setText(text => text.trim() === amountOf(value) ? text : amountOf(value)); }, [value]);
  return <Input required className="w-36" inputMode="decimal" value={text} onChange={event => {
    setText(event.target.value); onChange(moneyIn(event.target.value, currency));
  }} />;
}

/** Signed lines of one posting. A positive amount increases the book item or category.
 * `newObligation` is the currency of an obligation saved with the posting; its lines leave the item empty. */
export function SingleEntryPostingLines({ lines, workspace, newObligation, onChange }: {
  lines: PostingLine[]; workspace: Workspace; newObligation?: string; onChange: (lines: PostingLine[]) => void;
}) {
  const update = (index: number, patch: Partial<PostingLine>) => onChange(lines.map((line, i) => i === index ? { ...line, ...patch } : line));
  const [difference, setDifference] = useState("");
  const accounting = workspace.accounting_currency;
  useEffect(() => {
    let current = true;
    accountingApi.singleEntryUnclassified(lines, workspace.categories, accounting)
      .then(value => { if (current) setDifference(value); }, () => { if (current) setDifference(""); });
    return () => { current = false; };
  }, [lines, workspace.categories, accounting]);
  function item(line: PostingLine, index: number) {
    const select = (options: { id: string; label: string }[], empty?: string) => <select required={!empty} className={selectClass} aria-label={tr("single-entry-book-item")} value={line.item_id}
      onChange={event => update(index, { item_id: event.target.value, amount: null })}>
      <option value="" disabled={!empty}>{empty ?? tr("single-entry-select")}</option>
      {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>;
    switch (line.target) {
      case LineTarget.CashAccount: return select(workspace.cash_accounts.map(account => ({ id: account.id, label: `${account.name} · ${account.currency}` })));
      case LineTarget.Obligation: return select(workspace.obligations.map(obligation => ({ id: obligation.id, label: `${obligation.document_number} · ${obligation.counterparty} · ${amountOf(obligation.outstanding)} ${obligation.currency}` })),
        newObligation ? tr("single-entry-this-obligation") : undefined);
      case LineTarget.RegisterItem: return select(workspace.register_items.map(value => ({ id: value.id, label: `${value.reference} ${value.name}`.trim() })));
      case LineTarget.Transit: return <Input required className="w-48" aria-label={tr("single-entry-transfer-reference")} placeholder={tr("single-entry-transfer-reference")}
        value={line.transfer_reference} onChange={event => update(index, { transfer_reference: event.target.value })} />;
      case LineTarget.Category: return <select required className={selectClass} aria-label={tr("single-entry-category")} value={line.category_id}
        onChange={event => update(index, { category_id: event.target.value })}>
        <option value="" disabled>{tr("single-entry-select")}</option>
        {workspace.categories.filter(category => !category.archived || category.id === line.category_id).map(category =>
          <option key={category.id} value={category.id}>{`${category.name} · ${tr(`single-entry-category-kind-${category.kind}`)}`}</option>)}
      </select>;
    }
  }
  return <div className="grid gap-2 md:col-span-2">
    <h3 className="flex items-center gap-1.5 font-medium">{tr("single-entry-lines")}<Hint id="single-entry-lines-help" /></h3>
    {lines.map((line, index) => {
      const currency = lineCurrency(line, workspace, newObligation);
      const unit = line.target === LineTarget.RegisterItem ? workspace.register_items.find(value => value.id === line.item_id)?.quantity_unit ?? "" : "";
      return <div className="flex flex-wrap items-end gap-2" key={index}>
        <select className={selectClass} aria-label={tr("single-entry-kind")} value={line.target} onChange={event => update(index, newLine(selectedChoice(event.target.value, LineTarget)))}>
          {Object.values(LineTarget).map(value => <option key={value} value={value}>{tr(`single-entry-line-target-${value}`)}</option>)}
        </select>
        {item(line, index)}
        <label className="grid gap-1 text-sm">{tr("single-entry-accounting-amount", { currency: accounting })}<AmountInput key={`${line.target}-accounting`} value={line.amount_accounting} currency={accounting} onChange={value => update(index, { amount_accounting: value })} /></label>
        {currency !== accounting && <label className="grid gap-1 text-sm">{`${tr("single-entry-amount")} ${currency}`}<AmountInput key={`${line.target}-${line.item_id}-${currency}`} value={line.amount} currency={currency} onChange={value => update(index, { amount: value })} /></label>}
        {unit && <label className="grid gap-1 text-sm">{`${tr("single-entry-quantity")} ${unit}`}<Input className="w-28" inputMode="decimal" value={line.quantity} onChange={event => update(index, { quantity: event.target.value })} /></label>}
        <Button type="button" variant="outline" onClick={() => onChange(lines.filter((_, i) => i !== index))}>{tr("single-entry-remove")}</Button>
      </div>;
    })}
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" onClick={() => onChange([...lines, newLine(LineTarget.CashAccount)])}>{tr("single-entry-add-line")}</Button>
      {difference && <span className="text-sm text-muted-foreground">{`${tr("single-entry-unclassified")}: ${difference}`}</span>}
    </div>
  </div>;
}
