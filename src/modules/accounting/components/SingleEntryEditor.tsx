import { amountOf, moneyIn } from "@/shared/utils/money";
import { useEffect, useRef, useState } from "react";
import { accountingApi } from "@/modules/accounting/api";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { postingReview } from "@/modules/accounting/lib/ledgerConfirmation";
import { translate as tr } from "@/i18n";
import { Hint } from "@/shared/ui/hint";
import * as book from "@/modules/accounting/lib/singleEntryAccounting";
import { categorySections, classSections, lineCurrency, newPosting, retryKey, revaluationRule, sectionLines, selectedChoice, standardBankLine, standardCashLine, standardLineId, standardLineLabel, standardOverdraftLine, type BookEditor } from "@/modules/accounting/lib/singleEntryDrafts";
import { SingleEntryPostingLines } from "@/modules/accounting/components/SingleEntryPostingLines";
import { Button } from "@/shared/ui/button";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { Input } from "@/shared/ui/input";

const selectClass = "h-9 w-full rounded-md border bg-background px-3 text-sm";
export function BookChoice<T extends number>({ label, choices, prefix, value, onChange }: {
  label: string; choices: Record<string, T>; prefix: string; value: T; onChange: (value: T) => void;
}) {
  return <label className="grid gap-1 text-sm">{tr(label)}<select className={selectClass} value={value} onChange={(event) => onChange(selectedChoice(event.target.value, choices))}>
    {Object.values(choices).map((value) => <option key={value} value={value}>{tr(`${prefix}-${value}`)}</option>)}
  </select></label>;
}

/** Posting kinds a user records directly; reversals and closing-rate valuations have their own operations. */
const userKinds = { Ordinary: book.PostingKind.Ordinary, Opening: book.PostingKind.Opening, Closing: book.PostingKind.Closing };

export function SingleEntryEditor({ editor, profile, period, workspace, busy, entryBlocked, onSave, onCancel }: {
  editor: BookEditor; profile: string; period?: book.Period; workspace: book.Workspace; busy: boolean; entryBlocked: boolean;
  onSave: (operation: () => Promise<unknown>) => Promise<void>; onCancel: () => void;
}) {
  const prior = editor.kind === "account" ? editor.account : editor.kind === "obligation" ? editor.obligation : editor.kind === "register" ? editor.item
    : editor.kind === "category" ? editor.category : editor.kind === "class" ? editor.bookClass : editor.kind === "rule" ? editor.rule : editor.kind === "line" ? editor.line : undefined;
  const accounting = workspace.accounting_currency;
  const [fields, setFields] = useState<Record<string, string>>(() => ({ currency: accounting,
    ...Object.fromEntries(Object.entries(prior ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === "string")) }));
  const [dirty, setDirty] = useState(false);
  const [accountKind, setAccountKind] = useState<book.CashAccountKind>(editor.kind === "account" ? editor.account?.kind ?? book.CashAccountKind.Bank : book.CashAccountKind.Bank);
  const [obligationKind, setObligationKind] = useState<book.ObligationKind>(editor.kind === "obligation" ? editor.obligation?.kind ?? book.ObligationKind.Receivable : book.ObligationKind.Receivable);
  const [classId, setClassId] = useState(editor.kind === "obligation" ? editor.obligation?.class_id ?? "" : editor.kind === "register" ? editor.item?.class_id ?? "" : "");
  /** The statement line an account, category, class or obligation feeds; empty where none is chosen. */
  const [lineId, setLineId] = useState(editor.kind === "obligation" ? editor.obligation?.line_id ?? "" : editor.kind === "account" ? editor.account?.line_id ?? ""
    : editor.kind === "category" ? editor.category?.line_id ?? "" : editor.kind === "class" ? editor.bookClass?.line_id ?? "" : "");
  const [overdraftId, setOverdraftId] = useState(editor.kind === "account" ? editor.account?.overdraft_line_id ?? "" : "");
  const [statement, setStatement] = useState<book.Statement>(editor.kind === "line" ? editor.line?.statement ?? book.Statement.IncomeAndExpenses : book.Statement.IncomeAndExpenses);
  const [lineSection, setLineSection] = useState<book.LineSection | 0>(editor.kind === "line" ? editor.line?.section ?? book.LineSection.Income : book.LineSection.Income);
  const [parts, setParts] = useState<book.FormLinePart[]>(editor.kind === "line" ? editor.line?.parts ?? [] : []);
  const [formRow, setFormRow] = useState(editor.kind === "line" ? String(editor.line?.form_row ?? "") : "");
  const [categoryKind, setCategoryKind] = useState<book.CategoryKind>(editor.kind === "category" ? editor.category?.kind ?? book.CategoryKind.Income : book.CategoryKind.Income);
  const [archived, setArchived] = useState(editor.kind === "category" ? !!editor.category?.archived : editor.kind === "class" ? !!editor.bookClass?.archived : editor.kind === "line" && !!editor.line?.archived);
  const [classBook, setClassBook] = useState<book.ClassBook>(editor.kind === "class" ? editor.bookClass?.book ?? book.ClassBook.Register : book.ClassBook.Register);
  const [mode, setMode] = useState<book.RevaluationMode>(editor.kind === "rule" ? editor.rule?.mode ?? book.RevaluationMode.Manual : book.RevaluationMode.Manual);
  const [ratePolicy, setRatePolicy] = useState<book.RatePolicy>(editor.kind === "rule" && editor.rule?.rate_policy || book.RatePolicy.Published);
  const [postingKind, setPostingKind] = useState<book.PostingKind>(book.PostingKind.Ordinary);
  const [lines, setLines] = useState<book.PostingLine[]>(editor.kind === "posting" ? editor.lines ?? [] : []);
  const guard = useGuardedAction(profile, period, workspace, editor, busy, entryBlocked, fields, lines, postingKind, classId, lineId, obligationKind);
  useEffect(() => registerUnsavedDiscardHandler(onCancel), [onCancel]);
  const operation = useRef<{ body: string; key: string } | null>(null);
  const set = (name: string, value: string) => setFields((fields) => ({ ...fields, [name]: value }));
  const field = (name: string, label: string, options: { type?: "date" | "text"; required?: boolean; args?: Record<string, string> } = {}) => <label className="grid gap-1 text-sm">{tr(label, options.args)}
    <Input type={options.type ?? "text"} required={options.required ?? true} value={fields[name] ?? ""}
      onChange={(event) => set(name, event.target.value)} />
  </label>;
  const newObligation = editor.kind === "obligation" && !editor.obligation ? fields.currency || accounting : undefined;
  const foreign = lines.some((line) => lineCurrency(line, workspace, newObligation) !== accounting);
  const postingFields = <>
    <BookChoice label="single-entry-kind" choices={userKinds} prefix="single-entry-posting-kind" value={postingKind} onChange={(value) => {
      setPostingKind(value);
      if (value === book.PostingKind.Opening) set("booked_on", period?.starts_on ?? "");
      if (value === book.PostingKind.Closing) set("booked_on", period?.ends_on ?? "");
    }} />
    {field("booked_on", "single-entry-date", { type: "date" })}
    {foreign && field("exchange_rate_evidence", "single-entry-rate-evidence")}
    <SingleEntryPostingLines lines={lines} workspace={workspace} newObligation={newObligation} onChange={(value) => { setDirty(true); setLines(value); }} />
  </>;
  /** A revalued cash account names a current category for each direction of its difference. */
  const categorySelect = (name: string, label: string, kind: book.CategoryKind) => <label className="grid gap-1 text-sm">{tr(label)}
    <select className={selectClass} required value={fields[name] ?? ""} onChange={event => set(name, event.target.value)}>
      <option value="" disabled>{tr("single-entry-select")}</option>
      {workspace.categories.filter(category => category.kind === kind && !category.archived).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
    </select>
  </label>;
  /** Classes an item of the book may join; an archived class stays selectable only for the item already in it. */
  const classSelect = (classes: book.ClassBook, current: string) => <label className="grid gap-1 text-sm">{tr("single-entry-class")}
    <select className={selectClass} required value={classId} onChange={event => setClassId(event.target.value)}>
      <option value="" disabled>{tr("single-entry-select")}</option>
      {workspace.classes.filter(value => value.book === classes && (!value.archived || value.id === current)).map(value => <option key={value.id} value={value.id}>{value.name}</option>)}
    </select>
  </label>;
  /** A select of current detail lines of the sections; `none` labels the empty choice where a line is optional. */
  const lineSelect = (label: string, sections: book.LineSection[], value: string, onChange: (value: string) => void, current: string, none?: string) => <label className="grid gap-1 text-sm">{tr(label)}
    <select className={selectClass} required={!none} value={value} onChange={event => onChange(event.target.value)}>
      <option value="" disabled={!none}>{tr(none ?? "single-entry-select")}</option>
      {sectionLines(workspace.form_lines, sections, current).map(line => <option key={line.id} value={line.id}>{line.label}</option>)}
    </select>
  </label>;
  const defaultLine = (key: number) => standardLineId(workspace.form_lines, key, value => tr(standardLineLabel(value))) ?? "";
  const accountLine = lineId || (editor.kind === "account" && !editor.account ? defaultLine(accountKind === book.CashAccountKind.Cash ? standardCashLine : standardBankLine) : "");
  const accountOverdraft = editor.kind === "account" && !editor.account && !overdraftId && accountKind === book.CashAccountKind.Bank ? defaultLine(standardOverdraftLine) : overdraftId;
  const statementLines = workspace.form_lines.filter(line => line.statement === statement && !line.archived && line.id !== (editor.kind === "line" ? editor.line?.id : undefined)).sort((a, b) => a.form_row - b.form_row);
  const sectionChoices: Record<string, book.LineSection> = statement === book.Statement.IncomeAndExpenses ? { Income: book.LineSection.Income, Expense: book.LineSection.Expense } : { Asset: book.LineSection.Asset, Liability: book.LineSection.Liability };
  const obligationBook = obligationKind === book.ObligationKind.Receivable ? book.ClassBook.Receivable : book.ClassBook.Payable;
  const ruleCash = editor.kind === "rule" && !!editor.cash_account_id;
  const revalued = editor.kind === "revalue" ? revaluationRule(workspace, editor.target === book.LineTarget.CashAccount ? { cash_account_id: editor.id }
    : { class_id: workspace.obligations.find(value => value.id === editor.id)?.class_id }) : undefined;
  const automatic = revalued?.mode === book.RevaluationMode.Automatic;
  function key(body: unknown) { operation.current = retryKey(operation.current, body); return operation.current.key; }
  function posting(description: string): book.Posting {
    return { ...newPosting(period?.id ?? "", postingKind, lines.map(line => ({ ...line, amount_accounting: moneyIn(amountOf(line.amount_accounting), accounting),
      amount: lineCurrency(line, workspace, newObligation) === accounting ? null : moneyIn(amountOf(line.amount), lineCurrency(line, workspace, newObligation)) }))), booked_on: fields.booked_on ?? "", document_number: fields.document_number ?? "",
      description, exchange_rate_evidence: foreign ? fields.exchange_rate_evidence ?? "" : "" };
  }
  async function submit() {
    const base = { profile_name: profile };
    switch (editor.kind) {
      case "period": return accountingApi.singleEntryOpenPeriod({ ...base, starts_on: fields.starts_on ?? "", ends_on: fields.ends_on ?? "" });
      case "account": return accountingApi.singleEntrySaveCashAccount({ ...base, account: { id: editor.account?.id ?? "", name: fields.name ?? "", kind: accountKind,
        currency: fields.currency ?? accounting, iban: fields.iban ?? "", balance: moneyIn("0", fields.currency ?? accounting), balance_accounting: moneyIn("0", accounting), line_id: accountLine,
        overdraft_line_id: accountKind === book.CashAccountKind.Cash ? "" : accountOverdraft } });
      case "category": return accountingApi.singleEntrySaveCategory({ ...base, category: { id: editor.category?.id ?? "", revision: editor.category?.revision ?? "", name: fields.name ?? "", kind: categoryKind, line_id: lineId, archived } });
      case "class": return accountingApi.singleEntrySaveBookClass({ ...base, book_class: { id: editor.bookClass?.id ?? "", revision: editor.bookClass?.revision ?? "", name: fields.name ?? "", book: classBook,
        line_id: lineId, archived } });
      case "line": {
        const row = Number(formRow);
        if (!Number.isInteger(row) || row < 1) throw new Error("A form row is a positive number");
        return accountingApi.singleEntrySaveFormLine({ ...base, line: { id: editor.line?.id ?? "", revision: editor.line?.revision ?? "", statement, form_row: row, label: fields.label ?? "",
          section: lineSection, parts: lineSection ? [] : parts, archived } });
      }
      case "rule": {
        const applies = mode !== book.RevaluationMode.NotApplicable;
        return accountingApi.singleEntrySaveRevaluationRule({ ...base, rule: { id: editor.rule?.id ?? "", revision: editor.rule?.revision ?? "", cash_account_id: editor.cash_account_id, class_id: editor.class_id, mode,
          reason: applies ? "" : fields.reason ?? "", rate_policy: mode === book.RevaluationMode.Automatic ? ratePolicy : 0, rate_source: mode === book.RevaluationMode.Automatic ? fields.rate_source ?? "" : "",
          gain_category_id: ruleCash && applies ? fields.gain_category_id ?? "" : "", loss_category_id: ruleCash && applies ? fields.loss_category_id ?? "" : "" } });
      }
      case "posting": {
        const body = { ...base, posting: posting(fields.description ?? "") }; return accountingApi.singleEntryPost({ ...body, request_key: key(body) });
      }
      case "reverse": {
        const body = { ...base, posting_id: editor.posting.id, booked_on: fields.booked_on ?? "", document_number: fields.document_number ?? "", reason: fields.reason ?? "" };
        return accountingApi.singleEntryReverse({ ...body, request_key: key(body) });
      }
      case "obligation": return accountingApi.singleEntrySaveObligation({ ...base, obligation: { id: editor.obligation?.id ?? "", revision: editor.obligation?.revision ?? "", kind: obligationKind,
        class_id: classId, line_id: lineId, document_number: fields.document_number ?? "", counterparty: fields.counterparty ?? "", issued_on: fields.issued_on ?? "", due_on: fields.due_on ?? "",
        description: fields.description ?? "", currency: fields.currency ?? accounting, outstanding: moneyIn("0", fields.currency ?? accounting), outstanding_accounting: moneyIn("0", accounting), source: editor.obligation?.source ?? null },
        posting: !editor.obligation && lines.length > 0 ? posting(fields.description || fields.counterparty || "") : null });
      case "revalue": {
        const body = { ...base, period_id: period?.id ?? "", target: editor.target, item_id: editor.id, exchange_rate: automatic ? "" : fields.exchange_rate ?? "",
          exchange_rate_evidence: automatic ? "" : fields.exchange_rate_evidence ?? "", document_number: fields.document_number ?? "", description: fields.description ?? "" };
        return accountingApi.singleEntryRevalue({ ...body, request_key: key(body) });
      }
      case "register": return accountingApi.singleEntrySaveRegisterItem({ ...base, item: { id: editor.item?.id ?? "", class_id: classId, name: fields.name ?? "", reference: fields.reference ?? "",
        description: fields.description ?? "", quantity_unit: fields.quantity_unit ?? "", quantity: "0", value_accounting: moneyIn("0", accounting) } });
    }
  }
  return <form className="rounded-lg border p-4 max-sm:p-3" data-dirty={dirty ? "true" : "false"} onChange={() => setDirty(true)} onSubmit={(event) => {
    event.preventDefault();
    if (busy || entryBlocked) return;
    const review = postingReview(editor, profile, period, fields, lines.length, postingKind, automatic);
    void guard(review, () => onSave(submit));
  }}>
    <h2 className="mb-4 flex items-center gap-1.5 font-semibold">{tr(`single-entry-editor-${editor.kind}`)}{editor.kind === "category" && <Hint id="single-entry-category-help" />}{editor.kind === "class" && <Hint id="single-entry-class-help" />}{editor.kind === "line" && <Hint id="single-entry-line-help" />}{editor.kind === "rule" && <Hint id="single-entry-rule-help" />}{editor.kind === "obligation" && !editor.obligation && <Hint id="single-entry-obligation-posting-help" />}{editor.kind === "revalue" && <Hint id={automatic ? "single-entry-revalue-automatic-help" : "single-entry-revalue-help"} />}</h2>
    <fieldset disabled={busy} className="grid gap-4 md:grid-cols-2">
      {editor.kind === "period" && <>{field("starts_on", "single-entry-start", { type: "date" })}{field("ends_on", "single-entry-end", { type: "date" })}</>}
      {editor.kind === "account" && <>{field("name", "single-entry-name")}<BookChoice label="single-entry-kind" choices={book.CashAccountKind} prefix="single-entry-account-kind" value={accountKind} onChange={setAccountKind} />
        {field("currency", "single-entry-currency")}
        {lineSelect("single-entry-statement-classification", [book.LineSection.Asset], accountLine, setLineId, editor.account?.line_id ?? "")}
        {accountKind === book.CashAccountKind.Bank && <>{field("iban", "single-entry-iban", { required: false })}
          {lineSelect("single-entry-overdraft-line", [book.LineSection.Liability], accountOverdraft, setOverdraftId, editor.account?.overdraft_line_id ?? "", "single-entry-not-used")}
        </>}</>}
      {editor.kind === "category" && <>{field("name", "single-entry-name")}
        <BookChoice label="single-entry-kind" choices={book.CategoryKind} prefix="single-entry-category-kind" value={categoryKind} onChange={value => { setCategoryKind(value); setLineId(""); }} />
        {lineSelect("single-entry-statement-line", categorySections[categoryKind], lineId, setLineId, editor.category?.line_id ?? "", "single-entry-outside-tax-base")}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={archived} onChange={event => setArchived(event.target.checked)} />{tr("single-entry-archived")}</label>
      </>}
      {editor.kind === "class" && <>{field("name", "single-entry-name")}
        <BookChoice label="single-entry-class-book" choices={book.ClassBook} prefix="single-entry-class-book" value={classBook} onChange={value => { setClassBook(value); setLineId(""); }} />
        {lineSelect("single-entry-statement-line", classSections[classBook], lineId, setLineId, editor.bookClass?.line_id ?? "")}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={archived} onChange={event => setArchived(event.target.checked)} />{tr("single-entry-archived")}</label>
      </>}
      {editor.kind === "line" && <>{field("label", "single-entry-label")}
        <BookChoice label="single-entry-form-statement" choices={book.Statement} prefix="single-entry-form-statement" value={statement} onChange={value => {
          setStatement(value); setParts([]); setLineSection(lineSection && (value === book.Statement.IncomeAndExpenses ? book.LineSection.Income : book.LineSection.Asset));
        }} />
        <label className="grid gap-1 text-sm">{tr("single-entry-form-row")}<Input required type="number" min={1} step={1} value={formRow} onChange={event => setFormRow(event.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={lineSection === 0} onChange={event => {
          setLineSection(event.target.checked ? 0 : Object.values(sectionChoices)[0]); setParts([]);
        }} />{tr("single-entry-line-total")}</label>
        {lineSection !== 0 && <BookChoice label="single-entry-line-section" choices={sectionChoices} prefix="single-entry-line-section" value={lineSection} onChange={setLineSection} />}
        {lineSection === 0 && <fieldset className="grid gap-2 md:col-span-2"><legend className="text-sm">{tr("single-entry-line-parts")}</legend>
          {parts.map((part, index) => <div key={index} className="flex flex-wrap items-center gap-2">
            <select className={selectClass} required aria-label={tr("single-entry-line-parts")} value={part.line_id} onChange={event => setParts(parts.map((value, i) => i === index ? { ...value, line_id: event.target.value } : value))}>
              <option value="" disabled>{tr("single-entry-select")}</option>
              {statementLines.filter(line => line.id === part.line_id || !parts.some(value => value.line_id === line.id)).map(line => <option key={line.id} value={line.id}>{line.form_row} · {line.label}</option>)}
            </select>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={part.subtract} onChange={event => setParts(parts.map((value, i) => i === index ? { ...value, subtract: event.target.checked } : value))} />{tr("single-entry-line-subtract")}</label>
            <Button type="button" variant="outline" onClick={() => { setDirty(true); setParts(parts.filter((_, i) => i !== index)); }}>{tr("single-entry-line-remove-part")}</Button>
          </div>)}
          <div><Button type="button" variant="outline" onClick={() => { setDirty(true); setParts([...parts, { line_id: "", subtract: false }]); }}>{tr("single-entry-line-add-part")}</Button></div>
        </fieldset>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={archived} onChange={event => setArchived(event.target.checked)} />{tr("single-entry-archived")}</label>
      </>}
      {editor.kind === "rule" && <><p className="md:col-span-2">{editor.label}</p>
        <BookChoice label="single-entry-revaluation-mode" choices={book.RevaluationMode} prefix="single-entry-revaluation-mode" value={mode} onChange={setMode} />
        {mode === book.RevaluationMode.NotApplicable && field("reason", "single-entry-reason")}
        {mode === book.RevaluationMode.Automatic && <><BookChoice label="single-entry-rate-policy" choices={book.RatePolicy} prefix="single-entry-rate-policy" value={ratePolicy} onChange={setRatePolicy} />
          {field("rate_source", "single-entry-rate-source", { required: false })}</>}
        {ruleCash && mode !== book.RevaluationMode.NotApplicable && <>{categorySelect("gain_category_id", "single-entry-gain-category", book.CategoryKind.Income)}{categorySelect("loss_category_id", "single-entry-loss-category", book.CategoryKind.Expense)}</>}
      </>}
      {editor.kind === "posting" && <>{field("document_number", "single-entry-document")}{field("description", "single-entry-description")}{postingFields}</>}
      {editor.kind === "reverse" && <><p className="md:col-span-2">{editor.posting.document_number} · {editor.posting.description}</p>{field("booked_on", "single-entry-correction-date", { type: "date" })}{field("document_number", "single-entry-document")}{field("reason", "single-entry-reason")}</>}
      {editor.kind === "obligation" && <>
        <BookChoice label="single-entry-kind" choices={book.ObligationKind} prefix="single-entry-obligation-kind" value={obligationKind} onChange={value => { setObligationKind(value); setLineId(""); setClassId(""); }} />
        {classSelect(obligationBook, editor.obligation?.class_id ?? "")}
        {lineSelect("single-entry-statement-classification", classSections[obligationBook], lineId, setLineId, editor.obligation?.line_id ?? "", "single-entry-statement-default")}
        {field("document_number", "single-entry-document")}{field("counterparty", "single-entry-counterparty")}{field("issued_on", "single-entry-issued", { type: "date" })}{field("due_on", "single-entry-due", { type: "date" })}
        {field("description", "single-entry-description", { required: false })}{field("currency", "single-entry-currency")}
        {!editor.obligation && postingFields}
      </>}
      {editor.kind === "revalue" && <><p className="md:col-span-2">{editor.label}</p>{field("document_number", "single-entry-document")}{field("description", "single-entry-description")}
        {!automatic && <>{field("exchange_rate", "single-entry-exchange-rate", { args: { currency: accounting } })}{field("exchange_rate_evidence", "single-entry-rate-evidence")}</>}
        </>}
      {editor.kind === "register" && <>{classSelect(book.ClassBook.Register, editor.item?.class_id ?? "")}
        {field("name", "single-entry-name")}{field("reference", "single-entry-reference")}{field("description", "single-entry-description", { required: false })}{field("quantity_unit", "single-entry-unit", { required: false })}</>}
      <div className="flex gap-2 md:col-span-2"><Button type="submit" disabled={entryBlocked}>{tr("single-entry-save")}</Button><Button type="button" variant="outline" onClick={() => { void confirmUnsavedChanges(dirty).then(proceed => { if (proceed) onCancel(); }); }}>{tr("common-cancel")}</Button></div>
    </fieldset>
  </form>;
}
