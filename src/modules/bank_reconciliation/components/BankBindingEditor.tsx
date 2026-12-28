import { useEffect, useState, type ReactNode } from "react";
import { recordsApi } from "@/records/api";
import { bankReconciliationApi } from "@/modules/bank_reconciliation/api";
import { translate as tr, translateError } from "@/i18n";
import { BANK_BINDINGS_TABLE, Bank, Flow, SourceKind, bankNames,
  type BankBinding, type BankTable, type SourceBinding } from "@/modules/bank_reconciliation/bankReconciliation";
import { amountOf } from "@/shared/utils/money";
import { assessSearchHit } from "@/records/lib/searchHit";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Hint } from "@/shared/ui/hint";

const selectClass = "h-9 w-full rounded-md border bg-background px-3 text-sm";
export function BankSelect({ label, value, options, onChange, optional = false, disabled = false }: {
  label: ReactNode; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void; optional?: boolean; disabled?: boolean;
}) {
  return <label className="grid gap-1 text-sm">{label}<select disabled={disabled} className={selectClass} value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="">{tr(optional ? "bank-none" : "bank-select")}</option>
    {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select></label>;
}

function AccountPicker({ profile, table, selected, onSelect }: { profile: string; table: BankTable | undefined; selected: string; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<{ value: string; label: string }[]>([]);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const match = options.find((option) => option.value === selected);
  const [lastMatch, setLastMatch] = useState(match);
  useEffect(() => {
    if (match) setLastMatch(match);
  }, [match]);
  useEffect(() => {
    let current = true;
    setError("");
    if (!table) return;
    const timeout = setTimeout(() => {
      recordsApi.search(profile, table.name, query, [], 50, 0).then((response) => {
        if (!current) return;
        setOptions(response.hits.flatMap((hit) => {
          const assessment = assessSearchHit(hit);
          return assessment.kind === "current" ? [{ value: assessment.id, label: (Array.isArray(hit.row_display_values) ? hit.row_display_values.map(String).join(" · ") : "") || assessment.id }] : [];
        }));
      }).catch((error) => { if (current) setError(translateError(error)); })
        .finally(() => { if (current) setPending(false); });
    }, 250);
    return () => { current = false; clearTimeout(timeout); };
  }, [profile, table?.id, table?.name, query]);
  const fallback = lastMatch?.value === selected ? lastMatch : { value: selected, label: `${tr("bank-selected-record")} ${selected}` };
  return <div className="grid gap-2">
    <Input aria-label={tr("bank-search-account")} placeholder={tr("bank-search-account")} value={query} onChange={(event) => { setPending(true); setQuery(event.target.value); }} />
    <BankSelect label={tr("bank-account")} value={selected} disabled={pending || !!error}
      options={selected && !match ? [fallback, ...options] : options} onChange={onSelect} />
    {error && <ErrorAlert>{error}</ErrorAlert>}
  </div>;
}

export async function saveBankBinding(profile: string, draft: BankBinding, openingBalance: string) {
  const affected = draft.id ? await recordsApi.getRecordUpdateImpact(profile, BANK_BINDINGS_TABLE, draft.id) : [];
  return bankReconciliationApi.bankSaveConfiguration(profile, draft, affected, openingBalance);
}

export function BankBindingEditor({ profile, initial, tables, busy, onSave, onCancel }: {
  profile: string; initial: BankBinding; tables: BankTable[]; busy: boolean; onSave: (binding: BankBinding, openingBalance: string) => void; onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [openingBalance, setOpeningBalance] = useState(amountOf(initial.ledger_opening_balance));
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial) || openingBalance !== amountOf(initial.ledger_opening_balance);
  const update = (patch: Partial<BankBinding>) => setDraft((draft) => ({ ...draft, ...patch }));
  const tableOptions = tables.map((table) => ({ value: table.id, label: table.name }));
  const accountTable = tables.find((table) => table.id === draft.account_table_id);
  const columns = (tableId: string) => tables.find((table) => table.id === tableId)?.columns.map((column) => ({ value: column.id, label: `${column.name} (${column.field_type}${column.currency ? `, ${column.currency}` : ""})` })) ?? [];
  const updateSource = (index: number, patch: Partial<SourceBinding>) => update({ sources: draft.sources.map((source, i) => i === index ? { ...source, ...patch } : source) });
  const addSource = (kind: SourceKind) => update({ sources: [...draft.sources, { id: "", revision: "", kind, table_id: "", amount_column_id: "", date_column_id: "", reference_column_id: "",
    counterparty_column_id: "", account_column_id: "", currency_column_id: "", credit_column_id: "", flow: kind === SourceKind.Invoice ? Flow.Incoming : Flow.Signed }] });
  return <form className="grid gap-4 rounded-md border p-4 max-sm:p-3" data-dirty={dirty ? "true" : undefined} onSubmit={(event) => { event.preventDefault(); onSave(draft, openingBalance); }}>
    <fieldset disabled={busy} className="grid gap-4">
      <legend className="mb-3 font-medium">{tr("bank-binding")}</legend>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-sm">{tr("bank-name")}<Input required maxLength={200} value={draft.name} onChange={(event) => update({ name: event.target.value })} /></label>
        <BankSelect label={tr("bank-bank")} value={String(draft.bank)} options={[...Object.entries(bankNames).map(([value, label]) => ({ value, label })), { value: String(Bank.Other), label: tr("bank-other") }]} onChange={(value) => update({ bank: Number(value) })} />
        <BankSelect label={tr("bank-account-table")} value={draft.account_table_id} options={tableOptions} onChange={(value) => update({ account_table_id: value, account_row_id: "", iban_column_id: "", currency_column_id: "", account_link_column_id: "" })} />
        <AccountPicker key={JSON.stringify([profile, draft.account_table_id, accountTable?.name])} profile={profile} table={accountTable} selected={draft.account_row_id} onSelect={(account_row_id) => update({ account_row_id })} />
        <BankSelect label={tr("bank-linked-ledger-account")} optional value={draft.account_link_column_id} options={columns(draft.account_table_id)} onChange={(account_link_column_id) => update({ account_link_column_id })} />
        <BankSelect label="IBAN" value={draft.iban_column_id} options={columns(draft.account_table_id)} onChange={(iban_column_id) => update({ iban_column_id })} />
        <BankSelect label={tr("bank-currency")} value={draft.currency_column_id} options={columns(draft.account_table_id)} onChange={(currency_column_id) => update({ currency_column_id })} />
        <label className="grid gap-1 text-sm">{tr("bank-ledger-start")}<Input type="date" required value={draft.ledger_start_date} onChange={(event) => update({ ledger_start_date: event.target.value })} /></label>
        <label className="grid gap-1 text-sm"><span className="flex items-center gap-1.5">{tr("bank-ledger-opening")}<Hint id="bank-opening-help" /></span><Input required inputMode="decimal" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} /></label>
      </div>
      {draft.sources.map((source, index) => <div key={index} className="grid gap-3 rounded-md border p-3">
        <div className="flex items-center justify-between max-sm:flex-wrap max-sm:gap-2"><strong>{tr(`bank-kind-${source.kind}`)}</strong><Button type="button" variant="outline" onClick={() => update({ sources: draft.sources.filter((_, i) => i !== index) })}>{tr("bank-remove")}</Button></div>
        <div className="grid gap-3 md:grid-cols-3">
          <BankSelect label={tr("bank-table")} value={source.table_id} options={tableOptions} onChange={(table_id) => updateSource(index, { table_id, amount_column_id: "", date_column_id: "", reference_column_id: "", counterparty_column_id: "", account_column_id: "", currency_column_id: "", credit_column_id: "" })} />
          {([['amount_column_id', 'bank-amount'], ['credit_column_id', 'bank-credit-column'], ['date_column_id', 'bank-booking-date'], ['reference_column_id', 'bank-reference'], ['counterparty_column_id', 'bank-counterparty'], ['account_column_id', 'bank-account-link'], ['currency_column_id', 'bank-currency']] as const).filter(([key]) => key !== "credit_column_id" || source.flow === Flow.DebitCredit).map(([key, label]) =>
            <BankSelect key={key} label={source.kind === SourceKind.Invoice && key === "amount_column_id" ? <span className="flex items-center gap-1.5">{tr(label)}<Hint id="bank-invoice-amount-help" /></span> : tr(label)} value={source[key]} options={columns(source.table_id)} optional={key !== "amount_column_id" && key !== "date_column_id"} onChange={(value) => updateSource(index, { [key]: value })} />)}
          <BankSelect label={tr("bank-direction")} value={String(source.flow)} options={[1, 2, 3, 4].map((flow) => ({ value: String(flow), label: tr(`bank-flow-${flow}`) }))} onChange={(value) => updateSource(index, { flow: Number(value) as SourceBinding["flow"], credit_column_id: value === "4" ? source.credit_column_id : "" })} />
        </div>
      </div>)}
      <div className="flex flex-wrap gap-2">{([1, 2, 3] as SourceKind[]).map((kind) => <Button key={kind} type="button" variant="outline" onClick={() => addSource(kind)}>{tr("bank-add-source")} · {tr(`bank-kind-${kind}`)}</Button>)}</div>
      <div className="flex gap-2"><Button type="submit">{tr("bank-save-binding")}</Button><Button type="button" variant="outline" onClick={onCancel}>{tr("bank-cancel")}</Button></div>
    </fieldset>
  </form>;
}
