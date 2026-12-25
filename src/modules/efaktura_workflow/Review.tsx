import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogFooter } from "@/shared/ui/dialog";
import { calendarToday } from "@/shared/temporal/temporalCalendar";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Action, request, run, money, type Job, type Result, type State } from "./api";
import { Accounts, select } from "./Setup";
import { Fields, Invoice } from "./Invoice";
import { Receipt } from "./Goods";

type Props = { job: Job; row: State; data: Result; days: number; close: (changed: boolean) => void; open: (id: number) => void };
export function Review({ job, row, data, days, close, open }: Props) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const payment = job.action === Action.Pay || job.action === Action.Offset;
  const offset = job.action === Action.Offset;
  const invoice = job.action === Action.Create || job.action === Action.Advance;
  const differences = job.action === Action.Differences;
  const receipt = job.action === Action.Receive;
  const [values, set] = useState<Job>(() => payment ? {
    ...job, date: calendarToday(), amount: (offset ? row.offsets[0]?.counted : row.unpaid) ?? null,
    other_document: offset ? row.offsets[0]?.id ?? 0 : 0,
  } : job);
  const [result, show] = useState<Result>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [ready, confirm] = useState(false);
  const [created, done] = useState(0);
  const [party, choose] = useState(0);
  const changed = useRef(false);
  const numberEdited = useRef(false);
  const cardsEdited = useRef(new Set<number>());
  const sequence = useRef(0);
  const question = result?.preview?.questions[0];
  const missing = !!result?.missing.length;
  const same = differences && !result?.preview?.rows.length && !question;
  function patch(fields: Partial<Job>) {
    if (fields.number !== undefined) numberEdited.current = true;
    for (const g of fields.goods ?? []) {
      if (g.card !== values.goods.find(v => v.line === g.line)?.card) cardsEdited.current.add(g.line);
    }
    set(current => ({ ...current, ...fields }));
    if (!receipt) confirm(false);
  }
  async function submit(input: Job, apply = false) {
    const n = ++sequence.current;
    wait(true); fail("");
    try {
      const response = await run({
        ...input, apply,
        number: numberEdited.current ? input.number : "",
        goods: input.goods.map(g => cardsEdited.current.has(g.line) ? g : { ...g, card: "" }),
      });
      if (sequence.current !== n) return;
      const unresolved = !!response.preview?.questions.length || !!response.missing.length;
      if (apply && !unresolved) {
        changed.current = true;
        if (input.action === Action.AddParty) { await submit(values); return; }
        if (invoice) { done(response.ids[0]); show(response); }
        else close(true);
        return;
      }
      show(response);
      choose(response.preview?.questions[0]?.candidates[0] ?? 0);
      const draft = response.draft;
      const advanceStart = input.action === Action.Advance && !input.parts.length;
      confirm(!unresolved && !advanceStart);
      if (draft && !unresolved) {
        const currency = response.currency || "EUR";
        set({ ...input, number: draft.number, date: draft.date, delivery: draft.delivery, due: draft.due, zero_rule: draft.zero_rule,
          selected: true, deduct: response.documents.filter(d => d.selected).map(d => d.id),
          parts: advanceStart ? [{ rule: 0, rate: draft.rates[0], gross: { currency, amount: "" } }] : input.parts });
      } else if (receipt) set({ ...input, goods: response.goods });
      else if (response.missing.length) set({ ...input, accounts: response.missing.map(ledger => ({ ledger, number: "" })) });
    } catch (e) { fail(translateError(e)); confirm(false); }
    finally { if (sequence.current === n) wait(false); }
  }
  useEffect(() => { void submit(values); return () => { sequence.current++; }; }, []);
  const confirmLabel = invoice ? "wf-create-draft" : differences ? "wf-action-4" : receipt ? "wf-receive" : "wf-action-" + job.action;
  const canApply = !missing && !question && (!differences || (!same && row.status === "draft"));
  const unresolvedGoods = receipt && (!values.goods.some(g => g.item || g.service)
    || (!!result?.parties.length && !values.party && values.goods.some(g => !g.service && g.item)));
  return <Dialog open onOpenChange={v => { if (!v && !busy) close(changed.current); }}>
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
      <DialogTitle>{tr("wf-action-" + job.action)} · {invoice ? row.order_number : row.label}</DialogTitle>
      {created ? <p>{tr("wf-created", { number: result?.draft?.number ?? values.number })}</p> : <fieldset disabled={busy} className="grid min-w-0 gap-4 text-sm">
        {invoice && result && <Invoice {...{ data, result, job: values, patch, days, ready }} />}
        {receipt && result && <Receipt result={result} job={values} patch={patch} />}
        {differences && question && <select className={select} value={values.party} onChange={e => patch({ party: Number(e.target.value) })}>
          <option value={0}>{tr("wf-select")}</option>{result?.parties.map(v => <option key={v.id} value={v.id}>{v.name} {v.iban}</option>)}
        </select>}
        {differences && result && !question && (same ? <p>{tr("wf-agrees")}</p> : <Fields result={result} data={data} />)}
        {job.action === Action.Take && <>
          <p>{row.firm} · {money(row.total)} · {job.profile}</p>
          {!!row.sent && <select className={select} value={values.order} onChange={e => patch({ order: Number(e.target.value) })}>
            <option value={0}>{tr("wf-no-order")}</option>
            {data.states.filter(s => s.order && (!s.sent || s.final_invoice)).map(s =>
              <option key={s.order} value={s.order}>{s.order_number} · {s.firm}</option>)}
          </select>}
          {question && <section className="grid gap-2 rounded-md bg-muted p-3">
            <p>{tr("wf-missing-pair")} {question.input}</p>
            <select className={select} value={party} onChange={e => choose(Number(e.target.value))}>
              <option value={0}>{tr("wf-new-party")}</option>
              {data.directory.map(v => <option key={v.id} value={v.id}>{v.name} {v.iban}</option>)}
            </select>
            <Button onClick={() => submit({ ...request(job.profile, Action.AddParty, row), buyer: question.key === "Buyer", party }, true)}>{tr("wf-continue")}</Button>
          </section>}
        </>}
        {payment && <>
          {offset && <select className={select} value={values.other_document} onChange={e => {
            const other = row.offsets.find(d => d.id === Number(e.target.value));
            if (other) patch({ other_document: other.id, amount: other.counted });
          }}>{row.offsets.map(s => <option key={s.id} value={s.id}>{s.number} · {s.year}</option>)}</select>}
          <label>{tr("wf-amount")} · {values.amount?.currency}<Input inputMode="decimal" value={values.amount?.amount ?? ""} onChange={e => patch({ amount: { amount: e.target.value.replace(",", "."), currency: row.unpaid!.currency } })} /></label>
          <label>{tr("wf-date")}<Input type="date" value={values.date} onChange={e => patch({ date: e.target.value })} /></label>
          <label>{tr("wf-note")}<Input value={values.note} onChange={e => patch({ note: e.target.value })} /></label>
          {!offset && <label><input type="checkbox" checked={values.book} onChange={e => patch({ book: e.target.checked })} /> {tr("wf-action-9")}</label>}
        </>}
        {missing && result && <><p>{tr("wf-need-account")}</p><Accounts chart={result.chart} values={values.accounts} change={accounts => patch({ accounts })} /></>}
        {ready && result?.posting && <table className="w-full text-right tabular-nums">
          <thead><tr><th className="text-left">{tr("wf-account")}</th><th>{tr("wf-debit")}</th><th>{tr("wf-credit")}</th></tr></thead>
          <tbody>{result.posting.rows.map((v, i) => <tr key={i} className="border-t"><td className="py-2 text-left">{v.account}</td><td>{v.side === 1 && money(v.amount)}</td><td>{v.side !== 1 && money(v.amount)}</td></tr>)}</tbody>
        </table>}
        {[Action.Discard, Action.Undo].includes(job.action) && <p>{tr(job.action === Action.Discard ? "wf-discard" : "wf-undo", { number: row.label })}</p>}
      </fieldset>}
      {error && <p role="alert" className="text-destructive-text">{error}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={() => close(changed.current)}>{tr("wf-close")}</Button>
        {created ? <Button onClick={() => open(created)}>{tr("wf-next-2")}</Button> :
          !(job.action === Action.Take && question) && (!ready || canApply) &&
          <Button disabled={busy || unresolvedGoods || (job.action === Action.Advance && values.parts.some(p => !p.gross.amount))}
            variant={ready && job.action === Action.Discard ? "destructive" : "default"}
            onClick={() => submit({ ...values, action: differences && ready ? Action.Refill : job.action }, ready)}>
            {tr(ready ? confirmLabel : "wf-preview")}
          </Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
