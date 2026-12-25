import { translate as tr } from "@/i18n";
import { Input } from "@/shared/ui/input";
import { Button } from "@/shared/ui/button";
import { shiftCalendarDay } from "@/shared/temporal/temporalCalendar";
import { Action, money, show, type Job, type Result } from "./api";
import { select } from "./Setup";

const labels: Record<string, string> = {
  "Type code": "kind", "Payment means": "payment-method", "Purpose": "purpose",
  "Original invoice": "deduct", "Invoice": "invoice", "VAT row": "rate", "Line ID": "line-number",
  "Exemption reason code": "reason", "Tax amount": "tax", "Number": "number", "Issue date": "issue", "Delivery date": "delivery", "Due date": "due", "Tax point date": "tax-date",
  "Order reference": "order-reference", "Sales order reference": "sales-reference", "Delivery note": "delivery-note",
  "Item": "item", "Quantity": "quantity", "Unit price": "price", "Seller item ID": "item-id", "VAT rate": "rate",
  "VAT category": "tax", "Exemption reason": "reason", "Payment ID": "symbol", "Buyer": "buyer", "Seller": "seller",
  "IBAN": "bank-account", "Unit": "unit", "Currency code": "currency",
};
const units: Record<string, string> = { C62: "piece", KGM: "kg", MTR: "metre", LTR: "litre", HUR: "hour" };
export function Fields({ result, data }: { result: Result; data: Result }) {
  const format = (field: string, value: string) => {
    if (!value) return "";
    if (field === "Type code") return tr(value === "388" ? "wf-advance" : "wf-invoice");
    if (field === "Payment means") return tr("wf-transfer");
    if (field === "Purpose") return tr(value === "advance" ? "wf-deduct" : "wf-correction");
    if (field === "Exemption reason code") return tr("wf-zero-" + value.split("-").pop()?.toLowerCase().replace("ic", "k"));
    if (field === "Unit") return units[value] ? tr("wf-" + units[value]) : tr("wf-unit");
    if (field === "VAT category") return value === "S" ? tr("wf-standard") : tr("wf-zero-" + value.toLowerCase());
    return value;
  };
  return <div className="divide-y">{result.preview?.rows.map((r, i) => <div key={i}>
    {r.changes.filter(c => labels[c.field]).map(c => {
      const display = (cell: typeof c.before) => {
        if (cell?.kind?.Link && c.field === "Original invoice") return result.documents.find(d => d.id === cell.kind.Link?.id)?.number || tr("wf-advance");
        if (cell?.kind?.Link && c.field === "Invoice") return result.draft?.number || tr("wf-invoice");
        if (cell?.kind?.Link && c.field === "VAT row") return tr("wf-tax");
        return format(c.field, show(cell, [...data.directory, ...result.directory]));
      };
      const before = display(c.before);
      const after = c.linked_row != null && c.field === "Invoice" ? result.draft?.number : display(c.after);
      return <div key={c.field} className="grid grid-cols-2 gap-3 py-1">
        <span className="text-muted-foreground">{tr("wf-" + labels[c.field])}</span>
        <span>{before && <>{before} → </>}{after || tr(before ? "wf-clear" : "wf-linked")}</span>
      </div>;
    })}
  </div>)}</div>;
}

export function Invoice({ result, data, job, patch, days, ready }: {
  result: Result; data: Result; job: Job; patch: (v: Partial<Job>) => void; days: number; ready: boolean;
}) {
  const draft = result.draft;
  if (!draft) return null;
  const currency = result.currency || data.currency || "EUR";
  const rates = Array.from(new Set([...draft.rates, ...result.vat_rules.map(v => v.rate)]));
  const addRate = () => patch({ parts: [...job.parts, { rule: 0, rate: rates.find(r => !job.parts.some(p => p.rate === r)) ?? rates[0], gross: { currency, amount: "" } }] });
  return <>
    <div><span className="text-muted-foreground">{tr("wf-buyer")}</span><h3 className="text-lg font-semibold">{draft.buyer}</h3>
      {draft.new_party && <p>{tr("wf-party-added")}</p>}
    </div>
    {!!result.parties.length && <select className={select} value={job.party} onChange={e => patch({ party: Number(e.target.value) })}>
      <option value={0}>{tr("wf-select")}</option>{result.parties.map(v => <option key={v.id} value={v.id}>{v.name} {v.iban}</option>)}
    </select>}
    {!result.parties.length && <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>{tr("wf-number")}<Input value={job.number} onChange={e => patch({ number: e.target.value })} /></label>
        <label>{tr("wf-issue")}<Input type="date" value={job.date} onChange={e => patch({ date: e.target.value, due: e.target.value ? shiftCalendarDay(e.target.value, days) : "" })} /></label>
        <label>{tr("wf-delivery")}<Input type="date" value={job.delivery} onChange={e => patch({ delivery: e.target.value })} /></label>
        <label>{tr("wf-due")}<Input type="date" value={job.due} onChange={e => patch({ due: e.target.value })} /></label>
      </div>
      {job.action === Action.Advance && <section className="space-y-2">
        <strong>{tr("wf-gross")} · {currency}</strong>
        {job.parts.map((part, i) => <div className="flex items-center gap-2" key={i}>
          <Input inputMode="decimal" value={part.gross.amount} onChange={e => patch({ parts: job.parts.map((v, j) => i === j ? { ...v, gross: { currency, amount: e.target.value.replace(",", ".") } } : v) })} />
          <select className={select} value={part.rate} onChange={e => patch({ parts: job.parts.map((v, j) => i === j ? { ...v, rate: e.target.value } : v) })}>
            {rates.map(r => <option key={r} value={r}>{r} %</option>)}
          </select>
          {i > 0 && <Button variant="ghost" onClick={() => patch({ parts: job.parts.filter((_, j) => i !== j) })}>{tr("wf-remove")}</Button>}
        </div>)}
        {job.parts.length < rates.length && <Button variant="outline" onClick={addRate}>{tr("wf-add-rate")}</Button>}
      </section>}
      {!!draft.zero_rule && <label className="grid gap-1">{tr("wf-zero")}
        <select className={select} value={job.zero_rule} onChange={e => patch({ zero_rule: Number(e.target.value) })}>
          {result.vat_rules.filter(r => Number(r.rate) === 0).map(r => <option value={r.id} key={r.id}>{tr("wf-zero-" + r.category.toLowerCase())}</option>)}
        </select>
      </label>}
      {ready && <table className="w-full text-right tabular-nums">
        <thead className="text-muted-foreground"><tr>{["item", "quantity", "price", "rate", "total"].map(k => <th className="py-2 first:text-left" key={k}>{tr("wf-" + k)}</th>)}</tr></thead>
        <tbody>{draft.lines.map((l, i) => <tr key={i} className="border-t"><td className="py-2 text-left">{l.name}</td><td>{l.quantity}</td><td>{money(l.price)}</td><td>{l.rate ? l.rate + " %" : tr("wf-zero-o")}</td><td>{money(l.total)}</td></tr>)}</tbody>
      </table>}
      {result.documents.map(d => <label key={d.id} className="flex items-center gap-2">
        <input type="checkbox" checked={job.deduct.includes(d.id)} onChange={e => patch({ selected: true, deduct: e.target.checked ? [...job.deduct, d.id] : job.deduct.filter(id => id !== d.id) })} />
        {tr("wf-deduct")} {d.number} · {d.year} · {money(d.counted)}
      </label>)}
      {ready && <div className="space-y-2 rounded-lg bg-muted/50 p-4 text-right tabular-nums">
        {draft.taxes.map((v, i) => <p key={i}>{v.rate ? v.rate + " %" : tr("wf-zero-o")} · {tr("wf-base")} {money(v.base)} · {tr("wf-tax")} {money(v.tax)}</p>)}
        <p className="text-lg font-semibold">{tr("wf-payable")} {money(draft.payable)}</p>
      </div>}
      {ready && <details><summary className="cursor-pointer">{tr("wf-all-fields")}</summary><Fields result={result} data={data} /></details>}
    </>}
  </>;
}
