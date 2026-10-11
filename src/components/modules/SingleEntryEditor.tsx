import { useEffect, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { translate as tr } from "@/i18n";
import * as book from "@/lib/singleEntryAccounting";
import { classifyRevaluation, convertedAmount, newEntry, retryKey, revaluationAmount, selectedChoice, signedAmount, type BookEditor } from "@/lib/singleEntryDrafts";
import { Button } from "@/components/ui/button";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { Input } from "@/components/ui/input";

const selectClass = "h-9 w-full rounded-md border bg-background px-3 text-sm";
export function BookChoice<T extends number>({ label, choices, prefix, value, onChange }: {
  label: string; choices: Record<string, T>; prefix: string; value: T; onChange: (value: T) => void;
}) {
  return <label className="grid gap-1 text-sm">{tr(label)}<select className={selectClass} value={value} onChange={(event) => onChange(selectedChoice(event.target.value, choices))}>
    {Object.values(choices).map((value) => <option key={value} value={value}>{tr(`${prefix}-${value}`)}</option>)}
  </select></label>;
}

export function SingleEntryEditor({ editor, profile, period, workspace, busy, onSave, onCancel }: {
  editor: BookEditor; profile: string; period?: book.Period; workspace: book.Workspace; busy: boolean;
  onSave: (operation: () => Promise<unknown>) => Promise<void>; onCancel: () => void;
}) {
  const prior = editor.kind === "account" ? editor.account : editor.kind === "obligation" ? editor.obligation : editor.kind === "register" ? editor.item : undefined;
  const [fields, setFields] = useState<Record<string, string>>(() => ({ currency: "EUR", exchange_rate: "1", quantity_change: "0", value_change_eur: "0",
    ...Object.fromEntries(Object.entries(prior ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === "string")) }));
  const [dirty, setDirty] = useState(false);
  const [accountKind, setAccountKind] = useState<book.CashAccountKind>(editor.kind === "account" ? editor.account?.kind ?? book.CashAccountKind.Bank : book.CashAccountKind.Bank);
  const [obligationKind, setObligationKind] = useState<book.ObligationKind>(editor.kind === "obligation" ? editor.obligation?.kind ?? book.ObligationKind.Receivable : book.ObligationKind.Receivable);
  const [classification, setClassification] = useState<book.ObligationClass>(editor.kind === "obligation" ? editor.obligation?.classification ?? book.ObligationClass.Trade : book.ObligationClass.Trade);
  const [statementItem, setStatementItem] = useState<book.StatementItem | 0>(editor.kind === "obligation" ? editor.obligation?.statement_item ?? 0 : editor.kind === "account" ? editor.account?.statement_item ?? 0 : 0);
  const [registerKind, setRegisterKind] = useState<book.RegisterKind>(editor.kind === "register" ? editor.item?.kind ?? book.RegisterKind.TangibleAsset : book.RegisterKind.TangibleAsset);
  const [movementKind, setMovementKind] = useState<book.RegisterMovementKind>(book.RegisterMovementKind.Acquisition);
  const [entryKind, setEntryKind] = useState<book.EntryKind>(editor.kind === "settle" && editor.obligation.kind === book.ObligationKind.Payable ? book.EntryKind.Payment : book.EntryKind.Receipt);
  const [allocations, setAllocations] = useState<book.Allocation[]>(editor.kind === "obligation" ? editor.obligation?.allocations ?? [] : []);
  const [selectedCase, setClosingCase] = useState<book.ClosingCase | 0>(0);
  useEffect(() => registerUnsavedDiscardHandler(onCancel), [onCancel]);
  const operation = useRef<{ body: string; key: string } | null>(null);
  const set = (name: string, value: string) => setFields((fields) => ({ ...fields, [name]: value }));
  const field = (name: string, label: string, options: { type?: "date" | "text"; required?: boolean; value?: string } = {}) => <label className="grid gap-1 text-sm">{tr(label)}
    <Input type={options.type ?? "text"} required={options.required ?? true} value={options.value ?? fields[name] ?? ""}
      onChange={(event) => set(name, event.target.value)} />
  </label>;
  const account = workspace.cash_accounts.find((account) => account.id === fields.cash_account_id);
  const transitBalance = entryKind === book.EntryKind.OpeningTransfer || entryKind === book.EntryKind.TransferAdjustment;
  const foreign = editor.kind === "obligation" ? fields.currency !== "EUR" : account?.currency !== undefined && account.currency !== "EUR";
  const rateFields = <>{field("exchange_rate", "single-entry-exchange-rate")}{field("exchange_rate_evidence", "single-entry-rate-evidence", { required: foreign || editor.kind === "revalue" })}</>;
  const allocationFields = <div className="grid gap-2 md:col-span-2">
    <p className="text-sm text-muted-foreground">{tr(editor.kind === "movement" ? "single-entry-closing-allocations-help" : entryKind === book.EntryKind.NoncashSettlement ? "single-entry-noncash-classification-help" : "single-entry-classification-help")}</p>
    {allocations.map((allocation, index) => <div className="flex items-end gap-2" key={index}>
      <BookChoice label="single-entry-tax-category" choices={book.TaxCategory} prefix="single-entry-tax" value={allocation.category}
        onChange={(category) => setAllocations((values) => values.map((value, i) => i === index ? { ...value, category } : value))} />
      <label className="grid flex-1 gap-1 text-sm">{tr("single-entry-eur")}<Input required inputMode="decimal" value={allocation.amount_eur}
        onChange={(event) => setAllocations((values) => values.map((value, i) => i === index ? { ...value, amount_eur: event.target.value } : value))} /></label>
      <Button type="button" variant="outline" onClick={() => { setDirty(true); setAllocations((values) => values.filter((_, i) => i !== index)); }}>{tr("single-entry-remove")}</Button>
    </div>)}
    <Button type="button" variant="outline" onClick={() => { setDirty(true); setAllocations((values) => [...values, { category: book.TaxCategory.ProductsAndServices, amount_eur: "" }]); }}>{tr("single-entry-add-classification")}</Button>
  </div>;
  const caseChoices = editor.kind === "movement" ? book.closingCasesForRegister(editor.item.kind, movementKind)
    : editor.kind === "settle" && entryKind === book.EntryKind.NoncashSettlement ? book.closingCasesForObligation(editor.obligation.kind)
    : editor.kind === "entry" && entryKind === book.EntryKind.ClosingAdjustment ? book.journalClosingCases : [];
  const closingCase = caseChoices.includes(selectedCase as book.ClosingCase) ? selectedCase : 0;
  const caseRequired = editor.kind === "entry";
  const casePicker = caseChoices.length > 0 && <label className="grid gap-1 text-sm md:col-span-2">{tr("single-entry-closing-case")}
    <select className={selectClass} required={caseRequired} value={closingCase || ""} onChange={(event) => setClosingCase(event.target.value ? selectedChoice(event.target.value, book.ClosingCase) : 0)}>
      <option value="">{tr(caseRequired ? "single-entry-select" : "single-entry-closing-case-none")}</option>
      {caseChoices.map((value) => <option key={value} value={value}>{tr(`single-entry-closing-case-${value}`)}</option>)}
    </select>
    {closingCase !== 0 && <span className="text-muted-foreground">{tr(`single-entry-closing-case-help-${closingCase}`)}</span>}
  </label>;
  const cashPicker = <label className="grid gap-1 text-sm">{tr("single-entry-account")}<select required className={selectClass} value={fields.cash_account_id ?? ""} onChange={(event) => { set("cash_account_id", event.target.value); set("exchange_rate", "1"); }}>
    <option value="">{tr("single-entry-select")}</option>
    {workspace.cash_accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>)}
  </select></label>;
  function key(body: unknown) { operation.current = retryKey(operation.current, body); return operation.current.key; }
  function journal(): book.JournalEntry {
    const input = { ...newEntry(period?.id ?? ""), booked_on: fields.booked_on ?? "", document_number: fields.document_number ?? "", description: fields.description ?? "", kind: entryKind,
      cash_account_id: fields.cash_account_id ?? "", exchange_rate: foreign ? fields.exchange_rate : "1", exchange_rate_evidence: fields.exchange_rate_evidence ?? "", allocations };
    if (entryKind === book.EntryKind.ClosingAdjustment || entryKind === book.EntryKind.NoncashSettlement) return { ...input, cash_account_id: "", amount: "0", amount_eur: "0", exchange_rate: "1", closing_case: closingCase };
    if (transitBalance) return { ...input, cash_account_id: "", amount: fields.amount ?? "", amount_eur: fields.amount ?? "", exchange_rate: "1", allocations: [], transfer_reference: fields.transfer_reference ?? "" };
    if (!account) throw new Error(tr("single-entry-select-account"));
    if (entryKind === book.EntryKind.CurrencyRevaluation) {
      const amount_eur = revaluationAmount(account, input.exchange_rate);
      return { ...input, amount: "0", amount_eur, allocations: classifyRevaluation(amount_eur) };
    }
    const amount = entryKind === book.EntryKind.OpeningBalance ? fields.amount : signedAmount(fields.amount ?? "", entryKind === book.EntryKind.Payment || entryKind === book.EntryKind.TransferOut);
    const transfer = entryKind === book.EntryKind.TransferIn || entryKind === book.EntryKind.TransferOut;
    return { ...input, amount, amount_eur: convertedAmount(amount, input.exchange_rate),
      transfer_reference: transfer ? fields.transfer_reference ?? "" : "", allocations: transfer || entryKind === book.EntryKind.OpeningBalance ? [] : allocations };
  }
  async function submit() {
    const base = { profile_name: profile };
    switch (editor.kind) {
      case "period": return api.singleEntryOpenPeriod({ ...base, starts_on: fields.starts_on ?? "", ends_on: fields.ends_on ?? "" });
      case "account": return api.singleEntrySaveCashAccount({ ...base, account: { id: editor.account?.id ?? "", name: fields.name ?? "", kind: accountKind,
        currency: fields.currency ?? "EUR", iban: fields.iban ?? "", balance: "0", balance_eur: "0", statement_item: accountKind === book.CashAccountKind.Cash ? 0 : statementItem } });
      case "entry": {
        const body = { ...base, entry: journal() }; return api.singleEntryPostEntry({ ...body, request_key: key(body) });
      }
      case "reverse": {
        const body = { ...base, entry_id: editor.entry.id, booked_on: fields.booked_on ?? "", document_number: fields.document_number ?? "", reason: fields.reason ?? "" };
        return api.singleEntryReverseEntry({ ...body, request_key: key(body) });
      }
      case "obligation": return api.singleEntrySaveObligation({ ...base, obligation: { id: editor.obligation?.id ?? "", revision: editor.obligation?.revision ?? "", kind: obligationKind,
        classification, statement_item: statementItem, opening_period_id: fields.opening_period_id ?? "", document_number: fields.document_number ?? "", counterparty: fields.counterparty ?? "", issued_on: fields.issued_on ?? "", due_on: fields.due_on ?? "",
        description: fields.description ?? "", currency: fields.currency ?? "EUR", amount: fields.amount ?? "", amount_eur: convertedAmount(fields.amount ?? "", foreign ? fields.exchange_rate : "1"),
        outstanding: "0", outstanding_eur: "0", allocations, source: editor.obligation?.source ?? null, exchange_rate: foreign ? fields.exchange_rate : "1", exchange_rate_evidence: fields.exchange_rate_evidence ?? "" } });
      case "settle": {
        const body = { ...base, obligation_id: editor.obligation.id, expected_revision: editor.obligation.revision, obligation_amount: fields.obligation_amount ?? "", entry: journal() };
        return api.singleEntrySettleObligation({ ...body, request_key: key(body) });
      }
      case "revalue": {
        const body = { ...base, obligation_id: editor.obligation.id, expected_revision: editor.obligation.revision, period_id: period?.id ?? "",
          exchange_rate: fields.exchange_rate, exchange_rate_evidence: fields.exchange_rate_evidence ?? "", document_number: fields.document_number ?? "" };
        return api.singleEntryRevalueObligation({ ...body, request_key: key(body) });
      }
      case "register": return api.singleEntrySaveRegisterItem({ ...base, item: { id: editor.item?.id ?? "", kind: registerKind, name: fields.name ?? "", reference: fields.reference ?? "",
        description: fields.description ?? "", quantity_unit: fields.quantity_unit ?? "", quantity: "0", value_eur: "0" } });
      case "movement": {
        const body: Omit<book.PostRegisterMovementRequest, "request_key"> = { ...base, movement: { id: "", item_id: editor.item.id, period_id: period?.id ?? "", effective_on: fields.effective_on ?? "", kind: movementKind,
          quantity_change: fields.quantity_change ?? "0", value_change_eur: fields.value_change_eur ?? "0", document_number: fields.document_number ?? "", reason: fields.reason ?? "", journal_entry_id: "", source: null, closing_case: closingCase },
          closing_allocations: closingCase ? allocations : [] };
        return api.singleEntryPostRegisterMovement({ ...body, request_key: key(body) });
      }
    }
  }
  const entryFields = editor.kind === "entry" || editor.kind === "settle";
  const classified = entryKind === book.EntryKind.Receipt || entryKind === book.EntryKind.Payment || entryKind === book.EntryKind.ClosingAdjustment || entryKind === book.EntryKind.NoncashSettlement;
  return <form className="rounded-lg border p-4" data-dirty={dirty ? "true" : "false"} onChange={() => setDirty(true)} onSubmit={(event) => { event.preventDefault(); void onSave(submit); }}>
    <h2 className="mb-4 font-semibold">{tr(`single-entry-editor-${editor.kind}`)}</h2>
    <fieldset disabled={busy} className="grid gap-4 md:grid-cols-2">
      {editor.kind === "period" && <>{field("starts_on", "single-entry-start", { type: "date" })}{field("ends_on", "single-entry-end", { type: "date" })}</>}
      {editor.kind === "account" && <>{field("name", "single-entry-name")}<BookChoice label="single-entry-kind" choices={book.CashAccountKind} prefix="single-entry-account-kind" value={accountKind} onChange={setAccountKind} />
        {field("currency", "single-entry-currency")}{accountKind === book.CashAccountKind.Bank && <>{field("iban", "single-entry-iban", { required: false })}
          <BookChoice label="single-entry-statement-classification" choices={{ Bank: book.StatementItem.BankBalances, LongTerm: book.StatementItem.FinancialAssets, ShortTerm: book.StatementItem.OtherShortTermFinancialAssets }} prefix="single-entry-statement" value={statementItem || book.StatementItem.BankBalances} onChange={setStatementItem} />
        </>}</>}
      {entryFields && <>
        {editor.kind === "entry" && <BookChoice label="single-entry-kind" choices={{ Receipt: 1, Payment: 2, TransferOut: 3, TransferIn: 4, ClosingAdjustment: 5, OpeningBalance: 6, CurrencyRevaluation: 8, OpeningTransfer: 10, TransferAdjustment: 11 }} prefix="single-entry-entry-kind" value={entryKind} onChange={(value) => {
          setEntryKind(value); if (value === book.EntryKind.OpeningBalance || value === book.EntryKind.OpeningTransfer) set("booked_on", period?.starts_on ?? "");
          if (value === book.EntryKind.ClosingAdjustment || value === book.EntryKind.CurrencyRevaluation) set("booked_on", period?.ends_on ?? "");
        }} />}
        {editor.kind === "settle" && <BookChoice label="single-entry-kind" choices={editor.obligation.kind === book.ObligationKind.Payable ? { Payment: book.EntryKind.Payment, NoncashSettlement: book.EntryKind.NoncashSettlement } : { Receipt: book.EntryKind.Receipt, NoncashSettlement: book.EntryKind.NoncashSettlement }} prefix="single-entry-entry-kind" value={entryKind} onChange={setEntryKind} />}
        {field("booked_on", "single-entry-date", { type: "date" })}{field("document_number", "single-entry-document")}{field("description", "single-entry-description")}
        {entryKind !== book.EntryKind.ClosingAdjustment && entryKind !== book.EntryKind.NoncashSettlement && !transitBalance && cashPicker}
        {entryKind !== book.EntryKind.ClosingAdjustment && entryKind !== book.EntryKind.NoncashSettlement && entryKind !== book.EntryKind.CurrencyRevaluation && field("amount", "single-entry-amount")}
        {foreign && entryKind !== book.EntryKind.ClosingAdjustment && entryKind !== book.EntryKind.NoncashSettlement && !transitBalance && rateFields}
        {(entryKind === book.EntryKind.TransferIn || entryKind === book.EntryKind.TransferOut || transitBalance) && field("transfer_reference", "single-entry-transfer-reference")}
        {entryKind === book.EntryKind.OpeningTransfer && <p className="text-sm text-muted-foreground md:col-span-2">{tr("single-entry-opening-transfer-help")}</p>}
        {entryKind === book.EntryKind.TransferAdjustment && <p className="text-sm text-muted-foreground md:col-span-2">{tr("single-entry-transfer-adjustment-help")}</p>}
        {editor.kind === "settle" && <>{field("obligation_amount", "single-entry-settled-amount")}<p className="text-sm text-muted-foreground">{editor.obligation.document_number} · {editor.obligation.currency}</p></>}
        {casePicker}
        {classified && allocationFields}
      </>}
      {editor.kind === "reverse" && <><p className="md:col-span-2">{editor.entry.document_number} · {editor.entry.description}</p>{field("booked_on", "single-entry-correction-date", { type: "date" })}{field("document_number", "single-entry-document")}{field("reason", "single-entry-reason")}</>}
      {editor.kind === "obligation" && <>
        <BookChoice label="single-entry-kind" choices={book.ObligationKind} prefix="single-entry-obligation-kind" value={obligationKind} onChange={value => { setObligationKind(value); setStatementItem(0); }} />
        <BookChoice label="single-entry-classification" choices={book.ObligationClass} prefix="single-entry-obligation-class" value={classification} onChange={setClassification} />
        <label className="grid gap-1 text-sm">{tr("single-entry-statement-classification")}<select className={selectClass} value={statementItem || ""} required={classification === book.ObligationClass.Loan && obligationKind === book.ObligationKind.Receivable} onChange={event => setStatementItem(Number(event.target.value) as book.StatementItem | 0)}>
          <option value="">{tr("single-entry-statement-default")}</option>
          {(obligationKind === book.ObligationKind.Receivable ? [book.StatementItem.Receivables, book.StatementItem.FinancialAssets, book.StatementItem.OtherShortTermFinancialAssets] : [book.StatementItem.Payables, book.StatementItem.Loans]).map(value => <option key={value} value={value}>{tr(`single-entry-statement-${value}`)}</option>)}
        </select></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!fields.opening_period_id} disabled={!!editor.obligation || !period || workspace.periods[0]?.id !== period.id} onChange={event => set("opening_period_id", event.target.checked ? period?.id ?? "" : "")} />{tr("single-entry-opening-obligation")}</label>
        {fields.opening_period_id && <p className="text-sm text-muted-foreground md:col-span-2">{tr("single-entry-opening-obligation-help")}</p>}
        {field("document_number", "single-entry-document")}{field("counterparty", "single-entry-counterparty")}{field("issued_on", "single-entry-issued", { type: "date" })}{field("due_on", "single-entry-due", { type: "date" })}
        {field("description", "single-entry-description", { required: false })}{field("currency", "single-entry-currency")}{field("amount", "single-entry-amount")}{foreign && rateFields}{allocationFields}
      </>}
      {editor.kind === "revalue" && <><p className="md:col-span-2">{editor.obligation.document_number} · {editor.obligation.currency}</p>{field("document_number", "single-entry-document")}{rateFields}</>}
      {editor.kind === "register" && <><BookChoice label="single-entry-kind" choices={book.RegisterKind} prefix="single-entry-register-kind" value={registerKind} onChange={setRegisterKind} />
        {field("name", "single-entry-name")}{field("reference", "single-entry-reference")}{field("description", "single-entry-description", { required: false })}{field("quantity_unit", "single-entry-unit", { required: false })}</>}
      {editor.kind === "movement" && <><p className="md:col-span-2">{editor.item.name}</p><BookChoice label="single-entry-kind" choices={book.RegisterMovementKind} prefix="single-entry-movement-kind" value={movementKind} onChange={setMovementKind} />
        {field("effective_on", "single-entry-date", { type: "date" })}{field("quantity_change", "single-entry-quantity-change")}{field("value_change_eur", "single-entry-value-change")}
        {field("document_number", "single-entry-document")}{field("reason", "single-entry-reason")}
        {casePicker}
        {closingCase !== 0 && allocationFields}
        <p className="text-sm text-muted-foreground md:col-span-2">{tr("single-entry-register-help")}</p>
      </>}
      <div className="flex gap-2 md:col-span-2"><Button type="submit">{tr("single-entry-save")}</Button><Button type="button" variant="outline" onClick={() => { void confirmUnsavedChanges(dirty).then(proceed => { if (proceed) onCancel(); }); }}>{tr("common-cancel")}</Button></div>
    </fieldset>
  </form>;
}
