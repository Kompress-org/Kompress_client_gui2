import { useState } from "react";
import { translate as tr } from "@/i18n";
import { Input } from "@/shared/ui/input";
import { type Goods, type Job, type Result } from "./api";
import { select } from "./Setup";

function Item({ row, result, change }: { row: Goods; result: Result; change: (v: Partial<Goods>) => void }) {
  const [query, search] = useState(result.items.find(i => i.id === row.item)?.name ?? "");
  return <div className="grid grid-cols-[2fr_3fr_1fr_1fr_1fr] items-center gap-2 border-t py-2">
    <strong>{row.name} · {row.quantity}</strong>
    <div>
      <Input value={query} disabled={row.service} placeholder={tr("wf-select")} list={"items-" + row.line} onChange={e => {
        search(e.target.value);
        change({ item: result.items.find(i => i.name === e.target.value)?.id ?? 0 });
      }} />
      <datalist id={"items-" + row.line}>{result.items.map(i => <option value={i.name} key={i.id} />)}</datalist>
    </div>
    <Input disabled={row.service} value={row.units} inputMode="decimal" onChange={e => change({ units: e.target.value.replace(",", ".") })} />
    <Input disabled={row.service} value={row.card} onChange={e => change({ card: e.target.value })} />
    <input type="checkbox" aria-label={tr("wf-service")} checked={row.service} onChange={e => change({ service: e.target.checked })} />
  </div>;
}
export function Receipt({ result, job, patch }: { result: Result; job: Job; patch: (v: Partial<Job>) => void }) {
  return <>
    {!!result.parties.length && <label className="grid gap-1">{tr("wf-card-supplier")}
      <select className={select} value={job.party} onChange={e => patch({ party: Number(e.target.value) })}>
        <option value={0}>{tr("wf-select")}</option>{result.parties.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
      </select>
    </label>}
    <div className="grid grid-cols-[2fr_3fr_1fr_1fr_1fr] gap-2 text-muted-foreground">{["goods-line","item","units","card-number","service"].map(k => <span key={k}>{tr("wf-" + k)}</span>)}</div>
    {job.goods.map(row => <Item key={row.line} result={result} row={row}
      change={v => patch({ goods: job.goods.map(g => g.line === row.line ? { ...g, ...v } : g) })} />)}
  </>;
}
