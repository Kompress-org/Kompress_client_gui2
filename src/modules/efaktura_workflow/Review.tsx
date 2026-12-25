import { useEffect, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogFooter } from "@/shared/ui/dialog";
import { calendarToday } from "@/shared/temporal/temporalCalendar";
import { Action, request, run, show, money, type Job, type Result, type State, type Question } from "./api";
import { select } from "./Setup";

type Props = { job: Job; row?: State; data: Result; close: (changed: boolean) => void };
export function Review({ job, row, data, close }: Props) {
  const [values, set] = useState<Job>(() => [Action.Pay, Action.Offset].some(a => a === job.action)
    ? { ...job, date: calendarToday(), amount: row?.unpaid ?? null } : job);
  const [result, showResult] = useState<Result>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [confirmed, ready] = useState(false);
  const [fix, change] = useState<Job>();
  const changed = useRef(false);
  const seq = useRef(0);
  const action = values.action;
  const currency = row?.unpaid?.currency || data.currency || "EUR";
  const questions = result?.preview?.questions ?? [];
  function patch(fields: Partial<Job>) {
    set(current => ({ ...current, ...fields })); ready(false);
  }
  async function submit(input: Job, apply = false, repair = false) {
    const n = ++seq.current;
    wait(true); fail("");
    try {
      const response = await run({ ...input, apply });
      if (seq.current !== n) return;
      const unresolved = !!response.preview?.questions.length;
      if (apply && !unresolved) {
        changed.current = true;
        if (repair) { change(undefined); await submit(values); }
        else close(true);
        return;
      }
      showResult(response); ready(!unresolved);
      if (input.action === Action.Receive) set({ ...input, item: response.item, units: response.units });
      if (input.action === Action.Pair && !input.party && response.parties.length === 1) set({ ...input, party: response.parties[0] });
    } catch (e) { fail(translateError(e)); ready(false); }
    finally { if (seq.current === n) wait(false); }
  }
  useEffect(() => {
    if (![Action.Advance, Action.Pay, Action.Offset].some(a => a === action)) void submit(values);
    return () => { seq.current++; };
  }, []);
  function repair(q: Question) {
    if (q.table?.name === "workflow_vat_rules") {
      change({ ...request(job.profile, Action.AddRate), rate: show(q.conditions.Rate) });
    } else if (q.table?.name === "einvoice_adresar") {
      change({ ...request(job.profile, Action.AddParty, row), buyer: q.key === "Buyer", party: q.candidates[0] ?? 0 });
    } else {
      change({ ...request(job.profile, Action.Pair), firm: q.conditions.Firm?.kind.Link?.id ?? 0, party: result?.parties[0] ?? 0 });
    }
  }
  function party(input: Job, pick: (v: Job) => void) {
    return <label className="grid gap-1">{tr("wf-firms")}
      <select className={select} value={input.party} onChange={e => pick({ ...input, party: Number(e.target.value) })}>
        <option value={0}>{tr("wf-new-party")}</option>
        {data.directory.map(v => <option key={v.id} value={v.id}>{v.name} #{v.id}</option>)}
      </select>
    </label>;
  }
  return <Dialog open onOpenChange={v => { if (!v && !busy) close(changed.current); }}>
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogTitle>{tr("wf-action-" + action)} {row?.label}</DialogTitle>
      <fieldset disabled={busy} className="grid min-w-0 gap-3 text-sm">
        {action === Action.Pair && party(values, patch)}
        {action === Action.Take && !!row?.sent && <label className="grid gap-1">{tr("wf-parent")}
          <select className={select} value={values.order} onChange={e => patch({ order: Number(e.target.value) })}>
            <option value={0}>{tr("wf-no-order")}</option>
            {data.states.filter(s => s.order && (!s.sent || s.final_invoice)).map(s =>
              <option key={s.order} value={s.order}>{s.label} · #{s.order}</option>)}
          </select>
        </label>}
        {action === Action.Advance && <>
          <label>{tr("wf-number")}<Input value={values.number} onChange={e => patch({ number: e.target.value })} /></label>
          <strong>{tr("wf-base")} · {currency}</strong>
          {data.vat_rules.map(rule => <label key={rule.id} className="grid grid-cols-2 items-center">{rule.name}
            <Input inputMode="decimal" value={values.parts.find(p => p.rule === rule.id)?.base.amount ?? ""} onChange={e => {
              const parts = values.parts.filter(p => p.rule !== rule.id);
              if (e.target.value) parts.push({ rule: rule.id, base: { amount: e.target.value, currency } });
              patch({ parts });
            }} />
          </label>)}
        </>}
        {action === Action.Create && result?.documents.map(d => <label key={d.id} className="flex items-center gap-2">
          <input type="checkbox" checked={values.deduct.includes(d.id)} onChange={e => patch({ deduct: e.target.checked ? [...values.deduct, d.id] : values.deduct.filter(v => v !== d.id) })} />
          {tr("wf-deduct")} {d.number} · {money(d.counted)}
        </label>)}
        {action === Action.Take && !!row?.order && <label>
          <input type="checkbox" checked={!!values.order} onChange={e => patch({ order: e.target.checked ? row.order : 0 })} /> {tr("wf-orders")} #{row.order}
        </label>}
        {(action === Action.Pay || action === Action.Offset) && <>
          {action === Action.Offset && <select className={select} value={values.other_document} onChange={e => patch({ other_document: Number(e.target.value) })}>
            <option value={0}>{tr("wf-select")}</option>
            {data.states.filter(s => s.document && s.document !== values.document && s.unpaid?.currency === currency && Number(s.unpaid.amount) * Number(row?.unpaid?.amount) < 0)
              .map(s => <option key={s.document} value={s.document}>{s.label} · {money(s.unpaid)}</option>)}
          </select>}
          <label>{tr("wf-amount")} · {currency}<Input inputMode="decimal" value={values.amount?.amount ?? ""} onChange={e => patch({ amount: { amount: e.target.value, currency } })} /></label>
          <label>{tr("wf-date")}<Input type="date" value={values.date} onChange={e => patch({ date: e.target.value })} /></label>
          <label>{tr("wf-note")}<Input value={values.note} onChange={e => patch({ note: e.target.value })} /></label>
        </>}
        {action === Action.Receive && <>
          <select className={select} value={values.line} onChange={e => {
            const updated = { ...values, item: 0, units: "", line: Number(e.target.value) };
            patch(updated); void submit(updated);
          }}>{row?.lines.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
          <label>{tr("wf-item")} <select className={select} value={values.item} onChange={e => patch({ item: Number(e.target.value) })}>
            <option value={0}>{tr("wf-select")}</option>
            {result?.firms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <label>{tr("wf-units")}<Input value={values.units} onChange={e => patch({ units: e.target.value })} /></label>
        </>}
        {questions.filter(q => q.key !== "item").map(q => <div key={q.key} className="space-y-2 rounded-md border p-3">
          <p>{tr(q.candidates.length && q.table?.name !== "einvoice_adresar" ? "wf-choose" : q.table?.name === "workflow_vat_rules" ? "wf-missing-rate" : "wf-missing-pair")} {(q.table?.name === "workflow_firms" && result?.firms[0]?.name) || q.input || Object.values(q.conditions).map(show).join(", ")}</p>
          {q.candidates.length && q.table?.name !== "einvoice_adresar" ? <select className={select} value={values.answers.choices[q.key] ?? ""} onChange={e => patch({ answers: { values: {}, choices: { ...values.answers.choices, [q.key]: Number(e.target.value) } } })}>
            <option value="">{tr("wf-select")}</option>{q.candidates.map(id => <option key={id} value={id}>{data.vat_rules.find(r => r.id === id)?.name ?? id}</option>)}
          </select> : <Button size="sm" variant="outline" onClick={() => repair(q)}>{tr("wf-fix")}</Button>}
        </div>)}
        {fix && <section className="grid gap-2 rounded-md bg-muted p-3">
          {fix.action === Action.AddRate ? <>
            <label>{tr("wf-category")}<Input value={fix.category} onChange={e => change({ ...fix, category: e.target.value })} /></label>
            <label>{tr("wf-reason")}<Input value={fix.reason} onChange={e => change({ ...fix, reason: e.target.value })} /></label>
          </> : party(fix, change)}
          <Button onClick={() => submit(fix, true, true)}>{tr("wf-continue")}</Button>
        </section>}
        {confirmed && result?.posting?.rows.map((entry, i) => <p key={i}>{entry.account} · {tr(entry.side === 1 ? "wf-debit" : "wf-credit")} · {money(entry.amount)}</p>)}
        {confirmed && result?.preview?.rows.map((output, i) => <div className="rounded-md border p-3" key={i}>
          <div className="mb-1 font-medium">{i + 1}. {output.table?.name} {output.existing || ""}</div>
          {output.changes.map(c => <div key={c.field} className="grid grid-cols-[2fr_3fr] gap-3 break-words py-0.5">
            <span className="text-muted-foreground">{c.field}</span>
            <span>{c.before && <>{show(c.before)} → </>}{c.linked_row != null ? tr("wf-row") + " " + (c.linked_row + 1) : show(c.after)}</span>
          </div>)}
        </div>)}
      </fieldset>
      {error && <p role="alert" className="text-destructive-text">{error}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={() => close(changed.current)}>{tr("wf-close")}</Button>
        {(!confirmed || action !== Action.Differences) && <Button disabled={busy || !!fix || (action === Action.Advance && (!values.parts.length || !values.number))} variant={confirmed && action === Action.Discard ? "destructive" : "default"}
          onClick={() => submit(values, confirmed)}>{tr(confirmed ? "wf-confirm" : "wf-preview")}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
