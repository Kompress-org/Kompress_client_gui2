import { useEffect, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { workspaceApi } from "@/workspace/api";
import { configure, type Account, type Column, type Setup, type Table } from "./api";

type Detail = Table & { columns: { name: string }[] };
type Scope = "orders" | "firms" | "entries" | "items" | "receipts" | "goods" | "cards";
const groups: [Scope, string[]][] = [
  ["orders", ["number", "buyer", "date", "order_reference", "delivery_note", "sales_reference"]],
  ["goods", ["parent", "item", "item_id", "quantity", "price", "rate"]],
  ["firms", ["firm_name", "register", "tax_id", "registration_id", "bank_account", "country"]],
  ["entries", []], ["items", ["item_number", "item_name"]], ["cards", ["card_item", "card_date", "card_rate", "card_supplier", "card_number"]],
  ["receipts", ["receipt_card", "receipt_quantity", "receipt_price", "receipt_date", "receipt_number"]],
];
export const select = "min-w-0 max-w-full rounded-md border border-input bg-background px-2 py-2 text-sm";
const ref = ({ name, global, id }: Table): Table => ({ name, global, id });
const key = (name: string) => tr("wf-" + name.replaceAll("_", "-"));
const roles = ["receivables", "sales", "vat", "deposits", "suppliers", "purchases", "prepayments", "bank"];
export function Accounts({ values, chart, change }: { values: Account[]; chart: string[]; change: (next: Account[]) => void }) {
  return <div className="grid gap-3 md:grid-cols-2">{values.map(a => <label className="grid gap-1" key={a.ledger}>
    {tr("wf-account-" + roles[a.ledger])}
    <select value={a.number} className={select} onChange={e => change(values.map(v => v.ledger === a.ledger ? { ...v, number: e.target.value } : v))}>
      <option value="">{tr("wf-select")}</option>{chart.map(n => <option key={n}>{n}</option>)}
    </select>
  </label>)}</div>;
}

export function SetupForm({ profile, setup, saved }: { profile: string; setup: Setup; saved: () => void }) {
  const [tables, setTables] = useState<Detail[]>([]);
  const initial = setup.sellers.find(v => v.id === setup.seller) ?? (setup.sellers.length === 1 ? setup.sellers[0] : undefined);
  const [seller, choose] = useState(initial?.id ?? 0);
  const [iban, bank] = useState(initial?.iban ?? "");
  const [s, set] = useState(setup.settings);
  const [goods, setGoods] = useState(s.starter?.parent?.table);
  const [cards, setCards] = useState(s.warehouse?.card_item?.table);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    let current = true;
    Promise.all([workspaceApi.getProfileDetails(profile), workspaceApi.getProfileDetails("global")])
      .then(([year, global]) => {
        if (current) setTables([...new Map<number, Detail>([...year.tables, ...global.tables].map(t => [t.id, t])).values()]);
      }).catch(e => fail(translateError(e)));
    return () => { current = false; };
  }, [profile]);
  async function save() {
    wait(true); fail("");
    try { await configure(profile, s, Math.max(0, seller), Math.max(0, -seller), iban); saved(); }
    catch (e) { fail(translateError(e)); } finally { wait(false); }
  }
  return <div className="max-w-4xl space-y-5 text-sm">
    <section className="grid gap-4 rounded-lg border p-4 md:grid-cols-2">
      <label className="grid gap-1">{tr("wf-seller")}
        <select className={select} value={seller} disabled={!!setup.seller} onChange={e => {
          const n = Number(e.target.value);
          choose(n); bank((n > 0 ? setup.sellers : setup.firms).find(v => v.id === Math.abs(n))?.iban ?? "");
        }}>
          <option value={0}>{tr("wf-select")}</option>
          <optgroup label="eFaktúra">{setup.sellers.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup>
          {!setup.seller && <optgroup label={tr("wf-firms")}>{setup.firms.map(v => <option key={v.id} value={-v.id}>{v.name}</option>)}</optgroup>}
        </select>
      </label>
      <label className="grid gap-1">IBAN<Input value={iban} onChange={e => bank(e.target.value)} /></label>
    </section>
    <section className="divide-y rounded-lg border px-4">
      <p className="py-3 font-medium">{tr(groups.every(([g]) => (g === "goods" ? goods : g === "cards" ? cards : s[g])?.id) ? "wf-detected" : "wf-pick")}</p>
      {groups.map(([group, fields]) => {
        const chosen = group === "goods" ? goods : group === "cards" ? cards : s[group];
        const target = tables.find(t => t.id === chosen?.id);
        const warehouse = ["items", "cards", "receipts"].includes(group);
        const top = (field: string) => group === "firms" && field !== "firm_name";
        const columns = warehouse ? s.warehouse : s.starter;
        const column = (f: string): Column | undefined => top(f) ? Reflect.get(s, f) : columns[f];
        const missing = fields.filter(f => !target?.columns.some(c => c.name === column(f)?.name));
        return <details key={group} open={!!tables.length && (!target || missing.length > 0)} className="py-3">
          <summary className="cursor-pointer"><span className="inline-block w-44">{key(group)}</span>{target?.name || tr("wf-select")}
            <span className="float-right text-primary">{tr("wf-change")}</span></summary>
          {!target ? <p>{tr("wf-table-missing", { name: chosen?.name ?? key(group) })}</p> : !!missing.length && <p>{tr("wf-fields-missing", { fields: missing.map(key).join(", ") })}</p>}
          <div className="mt-3 grid grid-cols-2 items-center gap-2">
            <label htmlFor={group}>{tr("wf-table")}</label>
            <select id={group} className={select} value={target?.id ?? ""} onChange={e => {
              const t = tables.find(v => v.id === Number(e.target.value));
              if (!t) return;
              const next = { ...s, starter: { ...s.starter }, warehouse: { ...s.warehouse } };
              if (group === "goods") setGoods(ref(t));
              else if (group === "cards") setCards(ref(t));
              else next[group] = ref(t);
              fields.forEach(f => Reflect.deleteProperty(top(f) ? next : warehouse ? next.warehouse : next.starter, f));
              set(next);
            }}>
              <option value="">{tr("wf-select")}</option>
              {tables.filter(t => t.global === (group === "firms")).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {target && fields.map(f => <label key={f} className="contents">{key(f)}
              <select className={select} value={column(f)?.name ?? ""} onChange={e => {
                const value = e.target.value ? { id: 0, table: ref(target), name: e.target.value } : undefined;
                if (top(f)) set({ ...s, [f]: value });
                else set({ ...s, [warehouse ? "warehouse" : "starter"]: { ...columns, [f]: value } });
              }}>
                <option value="">{tr("wf-select")}</option>
                {target.columns.map(c => <option key={c.name}>{c.name}</option>)}
              </select>
            </label>)}
          </div>
        </details>;
      })}
    </section>
    <div className="flex gap-4">
      <label>{tr("wf-days")}<Input type="number" min={0} value={s.due_days} onChange={e => set({ ...s, due_days: Number(e.target.value) })} /></label>
      <label className="grid gap-1">{tr("wf-unit")}<select className={select} value={s.unit} onChange={e => set({ ...s, unit: Number(e.target.value) })}>
        {["piece", "kg", "metre", "litre", "hour"].map((k, i) => <option value={i} key={k}>{key(k)}</option>)}
      </select></label>
    </div>
    <h3 className="font-semibold">{tr("wf-accounts")}</h3>
    <Accounts values={s.accounts} chart={setup.chart} change={accounts => set({ ...s, accounts })} />
    {!!s.templates.length && <details><summary>{tr("wf-templates")}</summary>{s.templates.map(t => <p key={t.kind}>{t.name}</p>)}</details>}
    {error && <p className="text-destructive-text" role="alert">{error}</p>}
    <Button disabled={busy || !seller} onClick={save}>{tr(setup.installed ? "wf-save" : "wf-enable")}</Button>
  </div>;
}
