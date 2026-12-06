import { amountOf, moneyIn } from "@/shared/utils/money";
import { useEffect, useRef, useState } from "react";
import { accountingApi } from "@/modules/accounting/api";
import { translate as tr, translateError } from "@/i18n";
import * as book from "@/modules/accounting/lib/singleEntryAccounting";
import { comparativeLines, importedComparatives, preparedComparatives } from "@/modules/accounting/lib/singleEntryDrafts";
import { formatTemporal } from "@/shared/temporal/temporal";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Hint } from "@/shared/ui/hint";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";

const selectClass = "h-9 rounded-md border bg-background px-2 text-sm";
export function SingleEntryComparativesEditor({ profile, profiles, period, current, lines, currency, busy, onSave, onCancel }: {
  profile: string; profiles: string[]; period: book.Period; current: book.Comparatives | null; lines: book.FormLine[]; currency: string; busy: boolean;
  onSave: (operation: () => Promise<unknown>) => Promise<void>; onCancel: () => void;
}) {
  const [draft, setDraft] = useState<book.Comparatives>(() => current ?? { period_id: period.id, revision: "", previous_starts_on: "", previous_ends_on: "", source_reference: "", balances: [], omitted: false });
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries((current?.balances ?? []).map(line => [line.line_id, amountOf(line.amount_accounting)])));
  const [sourceProfile, setSourceProfile] = useState("");
  const [periods, setPeriods] = useState<book.Period[]>([]);
  const [sourcePeriod, setSourcePeriod] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const sequence = useRef(0);
  useEffect(() => registerUnsavedDiscardHandler(onCancel), [onCancel]);
  useEffect(() => () => { sequence.current++; }, []);
  async function selectProfile(value: string) {
    const request = ++sequence.current;
    setSourceProfile(value); setPeriods([]); setSourcePeriod(""); setError("");
    if (!value) { setLoading(false); return; }
    setLoading(true);
    try {
      const workspace = await accountingApi.singleEntryGetWorkspace({ profile_name: value, period_id: "" });
      if (request !== sequence.current) return;
      const closed = workspace.periods.filter(value => value.state === book.PeriodState.Closed);
      setPeriods(closed); setSourcePeriod(closed.at(-1)?.id ?? "");
    } catch (cause) { if (request === sequence.current) setError(translateError(cause)); }
    finally { if (request === sequence.current) setLoading(false); }
  }
  async function load() {
    if (!sourceProfile || !sourcePeriod || loading) return;
    const selection = sequence.current;
    if (!await confirmUnsavedChanges(dirty)) return;
    if (selection !== sequence.current) return;
    const request = ++sequence.current;
    setLoading(true); setError("");
    try {
      const statement = await accountingApi.singleEntryGetStatements({ profile_name: sourceProfile, period_id: sourcePeriod });
      if (request !== sequence.current) return;
      const imported = importedComparatives(draft, statement, sourceProfile, lines, currency);
      setDraft(imported); setAmounts(Object.fromEntries(imported.balances.map(line => [line.line_id, amountOf(line.amount_accounting)]))); setDirty(true);
    } catch (cause) { if (request === sequence.current) setError(translateError(cause)); }
    finally { if (request === sequence.current) setLoading(false); }
  }
  function amount(line: book.FormLine): string { return amounts[line.id] ?? "0"; }
  function setAmount(line: book.FormLine, value: string) {
    setDirty(true); setAmounts(amounts => ({ ...amounts, [line.id]: value }));
  }
  return <form className="space-y-3 rounded border p-4" data-dirty={dirty ? "true" : undefined} onSubmit={event => {
    event.preventDefault();
    void onSave(() => accountingApi.singleEntrySaveComparatives({ profile_name: profile, comparatives: preparedComparatives({ ...draft, balances: comparativeLines(lines).map(line => ({ line_id: line.id, label: line.label, total: false,
      amount_accounting: moneyIn(amount(line), currency), previous_amount_accounting: null, form_row: line.form_row })) }, lines, currency) }));
  }}>
    <h2 className="flex items-center gap-1.5 font-semibold">{tr("single-entry-comparatives")}<Hint id="single-entry-comparatives-help" /></h2>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    <fieldset disabled={busy || loading} className="space-y-3">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.omitted} onChange={event => { setDirty(true); setDraft(value => ({ ...value, omitted: event.target.checked })); }} />{tr("single-entry-omit-comparatives")}</label>
      {!draft.omitted && <>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">{tr("single-entry-source-profile")}<select className={selectClass} value={sourceProfile} onChange={event => void selectProfile(event.target.value)}>
          <option value="">{tr("single-entry-select")}</option>{profiles.filter(value => value !== profile).map(value => <option key={value} value={value}>{value}</option>)}
        </select></label>
        <label className="grid gap-1 text-sm">{tr("single-entry-period")}<select className={selectClass} value={sourcePeriod} onChange={event => setSourcePeriod(event.target.value)}>
          <option value="">{tr("single-entry-select")}</option>{periods.map(value => <option key={value.id} value={value.id}>{formatTemporal(value.starts_on)} – {formatTemporal(value.ends_on)}</option>)}
        </select></label>
        <Button type="button" variant="outline" disabled={!sourcePeriod} onClick={() => void load()}>{tr("single-entry-load-comparatives")}</Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-sm">{tr("single-entry-previous-start")}<Input required type="date" value={draft.previous_starts_on} onChange={event => { setDirty(true); setDraft(value => ({ ...value, previous_starts_on: event.target.value })); }} /></label>
        <label className="grid gap-1 text-sm">{tr("single-entry-previous-end")}<Input required type="date" value={draft.previous_ends_on} onChange={event => { setDirty(true); setDraft(value => ({ ...value, previous_ends_on: event.target.value })); }} /></label>
        {comparativeLines(lines).map(line => <label key={line.id} className="grid gap-1 text-sm">{line.label} · {currency}<Input required inputMode="decimal" value={amount(line)} onChange={event => setAmount(line, event.target.value)} /></label>)}
      </div>
      </>}
      <label className="grid gap-1 text-sm">{tr(draft.omitted ? "single-entry-reason" : "single-entry-source-reference")}<Input required={!draft.omitted} value={draft.source_reference} onChange={event => { setDirty(true); setDraft(value => ({ ...value, source_reference: event.target.value })); }} /></label>
      <div className="flex gap-2"><Button type="submit">{tr("single-entry-save")}</Button><Button type="button" variant="outline" onClick={() => { void confirmUnsavedChanges(dirty).then(proceed => { if (proceed) onCancel(); }); }}>{tr("common-cancel")}</Button></div>
    </fieldset>
  </form>;
}
