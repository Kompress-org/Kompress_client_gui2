import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { translate as tr, translateError } from "@/i18n";
import { BANK_BINDINGS_TABLE, BANK_BINDING_SOURCES_TABLE, Bank, Flow, SourceKind, bankNames, bindingRecord, sourceRecord,
  type BankBinding, type BankTable, type SourceBinding } from "@/lib/bankReconciliation";
import { assessSearchHit } from "@/lib/forms/searchHit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";

const selectClass = "h-9 w-full rounded-md border bg-background px-3 text-sm";
export function BankSelect({ label, value, options, onChange, optional = false, disabled = false }: {
  label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void; optional?: boolean; disabled?: boolean;
}) {
  return <label className="grid gap-1 text-sm">{label}<select disabled={disabled} className={selectClass} value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="">{tr(optional ? "bank-none" : "bank-select")}</option>
    {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select></label>;
}

function AccountPicker({ profile, table, selected, onSelect }: { profile: string; table: BankTable | undefined; selected: string; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<{ value: string; label: string }[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setOptions([]); setError("");
    if (!table) return;
    const timeout = setTimeout(() => {
      api.search(profile, table.name, query, 50, 0).then((response) => {
        if (!current) return;
        setOptions(response.hits.flatMap((hit) => {
          const assessment = assessSearchHit(hit);
          return assessment.kind === "current" ? [{ value: assessment.id, label: (Array.isArray(hit.row_display_values) ? hit.row_display_values.map(String).join(" · ") : "") || assessment.id }] : [];
        }));
      }).catch((error) => { if (current) setError(translateError(error)); });
    }, 250);
    return () => { current = false; clearTimeout(timeout); };
  }, [profile, table?.id, query]);
  return <div className="grid gap-2">
    <Input aria-label={tr("bank-search-account")} placeholder={tr("bank-search-account")} value={query} onChange={(event) => setQuery(event.target.value)} />
    <BankSelect label={tr("bank-account")} value={selected} options={selected && !options.some((option) => option.value === selected)
      ? [{ value: selected, label: `${tr("bank-selected-record")} ${selected}` }, ...options] : options} onChange={onSelect} />
    {error && <ErrorAlert>{error}</ErrorAlert>}
  </div>;
}

/** Writes the edited binding as ordinary `bank_bindings` and `bank_binding_sources` records.
 * The writes are separate, so `progress` reports the binding id and whether any row was stored before a failure. */
export async function saveBankBinding(profile: string, initial: BankBinding, draft: BankBinding, progress: { id: string; written: boolean }) {
  const binding = bindingRecord(draft);
  if (!draft.id) {
    const created = await api.createRecord(profile, BANK_BINDINGS_TABLE, binding);
    progress.id = String(created.inserted_id); progress.written = true;
  } else if (JSON.stringify(binding) !== JSON.stringify(bindingRecord(initial))) {
    const affected = await api.getRecordUpdateImpact(profile, BANK_BINDINGS_TABLE, draft.id);
    await api.updateRecord(profile, BANK_BINDINGS_TABLE, draft.id, binding, Number(draft.revision), null, affected);
    progress.written = true;
  }
  const kept = new Set(draft.sources.map((source) => source.id));
  for (const source of initial.sources.filter((source) => !kept.has(source.id))) {
    await api.deleteRecord(profile, BANK_BINDING_SOURCES_TABLE, source.id, Number(source.revision)); progress.written = true;
  }
  // Changed sources go before new ones so a source can move to another table and a new one can take its place.
  for (const source of draft.sources.filter((source) => source.id)) {
    const data = sourceRecord(progress.id, source), before = initial.sources.find((item) => item.id === source.id);
    if (before && JSON.stringify(sourceRecord(progress.id, before)) === JSON.stringify(data)) continue;
    await api.updateRecord(profile, BANK_BINDING_SOURCES_TABLE, source.id, data, Number(source.revision)); progress.written = true;
  }
  for (const source of draft.sources.filter((source) => !source.id)) {
    await api.createRecord(profile, BANK_BINDING_SOURCES_TABLE, sourceRecord(progress.id, source)); progress.written = true;
  }
}

export function BankBindingEditor({ profile, initial, tables, busy, onSave, onCancel }: {
  profile: string; initial: BankBinding; tables: BankTable[]; busy: boolean; onSave: (binding: BankBinding) => void; onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const update = (patch: Partial<BankBinding>) => setDraft((draft) => ({ ...draft, ...patch }));
  const tableOptions = tables.map((table) => ({ value: table.id, label: table.name }));
  const columns = (tableId: string) => tables.find((table) => table.id === tableId)?.columns.map((column) => ({ value: column.id, label: `${column.name} (${column.field_type}${column.currency ? `, ${column.currency}` : ""})` })) ?? [];
  const updateSource = (index: number, patch: Partial<SourceBinding>) => update({ sources: draft.sources.map((source, i) => i === index ? { ...source, ...patch } : source) });
  const addSource = (kind: SourceKind) => update({ sources: [...draft.sources, { id: "", revision: "", kind, table_id: "", amount_column_id: "", date_column_id: "", reference_column_id: "",
    counterparty_column_id: "", account_column_id: "", currency_column_id: "", credit_column_id: "", flow: kind === SourceKind.Invoice ? Flow.Incoming : Flow.Signed }] });
  return <form className="grid gap-4 rounded-md border p-4" data-dirty={dirty ? "true" : undefined} onSubmit={(event) => { event.preventDefault(); onSave(draft); }}>
    <fieldset disabled={busy} className="grid gap-4">
      <legend className="mb-3 font-medium">{tr("bank-binding")}</legend>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-sm">{tr("bank-name")}<Input required maxLength={200} value={draft.name} onChange={(event) => update({ name: event.target.value })} /></label>
        <BankSelect label={tr("bank-bank")} value={String(draft.bank)} options={[...Object.entries(bankNames).map(([value, label]) => ({ value, label })), { value: String(Bank.Other), label: tr("bank-other") }]} onChange={(value) => update({ bank: Number(value) })} />
        <BankSelect label={tr("bank-account-table")} value={draft.account_table_id} options={tableOptions} onChange={(value) => update({ account_table_id: value, account_row_id: "", iban_column_id: "", currency_column_id: "", account_link_column_id: "" })} />
        <AccountPicker profile={profile} table={tables.find((table) => table.id === draft.account_table_id)} selected={draft.account_row_id} onSelect={(account_row_id) => update({ account_row_id })} />
        <BankSelect label={tr("bank-linked-ledger-account")} optional value={draft.account_link_column_id} options={columns(draft.account_table_id)} onChange={(account_link_column_id) => update({ account_link_column_id })} />
        <BankSelect label="IBAN" value={draft.iban_column_id} options={columns(draft.account_table_id)} onChange={(iban_column_id) => update({ iban_column_id })} />
        <BankSelect label={tr("bank-currency")} value={draft.currency_column_id} options={columns(draft.account_table_id)} onChange={(currency_column_id) => update({ currency_column_id })} />
        <label className="grid gap-1 text-sm">{tr("bank-ledger-start")}<Input type="date" required value={draft.ledger_start_date} onChange={(event) => update({ ledger_start_date: event.target.value })} /></label>
        <label className="grid gap-1 text-sm">{tr("bank-ledger-opening")}<Input required inputMode="decimal" value={draft.ledger_opening_balance} onChange={(event) => update({ ledger_opening_balance: event.target.value })} /></label>
      </div>
      <p className="text-sm text-muted-foreground">{tr("bank-opening-help")}</p>
      <p className="text-sm text-muted-foreground">{tr("bank-invoice-amount-help")}</p>
      {draft.sources.map((source, index) => <div key={index} className="grid gap-3 rounded-md border p-3">
        <div className="flex items-center justify-between"><strong>{tr(`bank-kind-${source.kind}`)}</strong><Button type="button" variant="outline" onClick={() => update({ sources: draft.sources.filter((_, i) => i !== index) })}>{tr("bank-remove")}</Button></div>
        <div className="grid gap-3 md:grid-cols-3">
          <BankSelect label={tr("bank-table")} value={source.table_id} options={tableOptions} onChange={(table_id) => updateSource(index, { table_id, amount_column_id: "", date_column_id: "", reference_column_id: "", counterparty_column_id: "", account_column_id: "", currency_column_id: "", credit_column_id: "" })} />
          {([['amount_column_id', 'bank-amount'], ['credit_column_id', 'bank-credit-column'], ['date_column_id', 'bank-booking-date'], ['reference_column_id', 'bank-reference'], ['counterparty_column_id', 'bank-counterparty'], ['account_column_id', 'bank-account-link'], ['currency_column_id', 'bank-currency']] as const).filter(([key]) => key !== "credit_column_id" || source.flow === Flow.DebitCredit).map(([key, label]) =>
            <BankSelect key={key} label={tr(label)} value={source[key]} options={columns(source.table_id)} optional={key !== "amount_column_id" && key !== "date_column_id"} onChange={(value) => updateSource(index, { [key]: value })} />)}
          <BankSelect label={tr("bank-direction")} value={String(source.flow)} options={[1, 2, 3, 4].map((flow) => ({ value: String(flow), label: tr(`bank-flow-${flow}`) }))} onChange={(value) => updateSource(index, { flow: Number(value) as SourceBinding["flow"], credit_column_id: value === "4" ? source.credit_column_id : "" })} />
        </div>
      </div>)}
      <div className="flex flex-wrap gap-2">{([1, 2, 3] as SourceKind[]).map((kind) => <Button key={kind} type="button" variant="outline" onClick={() => addSource(kind)}>{tr("bank-add-source")} · {tr(`bank-kind-${kind}`)}</Button>)}</div>
      <div className="flex gap-2"><Button type="submit">{tr("bank-save-binding")}</Button><Button type="button" variant="outline" onClick={onCancel}>{tr("bank-cancel")}</Button></div>
    </fieldset>
  </form>;
}
