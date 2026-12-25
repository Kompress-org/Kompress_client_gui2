import { useEffect, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { workspaceApi } from "@/workspace/api";
import { recordsApi } from "@/records/api";
import { accountingApi } from "@/modules/accounting/api";
import { POSTING_TEMPLATES_TABLE, postingTemplatesFromHits, type PostingTemplateDescription } from "@/modules/accounting/lib/postingTemplates";
import { configure, type Column, type Mapping, type Settings, type Setup, type Table } from "./api";

type Detail = Table & { columns: { name: string }[] };
type Scope = "orders" | "firms" | "entries" | "items" | "receipts" | "goods" | "cards";
const groups: [Scope, string[]][] = [
  ["orders", ["number", "buyer", "date", "order_reference", "delivery_note", "sales_reference"]],
  ["goods", ["parent", "item", "item_id", "quantity", "price", "rate"]],
  ["firms", ["firm_name", "register", "tax_id", "registration_id", "bank_account"]],
  ["entries", []], ["items", ["item_name"]], ["cards", ["card_item", "card_date"]],
  ["receipts", ["receipt_card", "receipt_quantity", "receipt_price", "receipt_date", "receipt_number"]],
];
export const select = "min-w-0 max-w-full rounded-md border border-input bg-background px-2 py-2 text-sm";
const ref = ({ name, global, id }: Table): Table => ({ name, global, id });
const col = (table: Table, name: string): Column => ({ table: ref(table), name, id: 0 });
const key = (name: string) => tr("wf-" + name.replaceAll("_", "-"));

export function SetupForm({ profile, setup, saved }: { profile: string; setup: Setup; saved: () => void }) {
  const [tables, setTables] = useState<Detail[]>([]);
  const [seller, setSeller] = useState(setup.sellers.length === 1 ? setup.sellers[0].id : 0);
  const [s, set] = useState<Settings>(setup.settings ?? { rules: [], mappings: [] });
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
    try { await configure(profile, s, seller); saved(); }
    catch (e) { fail(translateError(e)); } finally { wait(false); }
  }
  return <div className="space-y-4">
    {!setup.installed && <section className="rounded-lg border bg-muted/40 p-4 space-y-3">
      <p>{tr(setup.settings ? "wf-detected" : "wf-pick")}</p>
      <label className="flex items-center gap-3">{tr("wf-seller")}
        <select className={select} value={seller} onChange={e => setSeller(Number(e.target.value))}>
          <option value={0}>{tr("wf-select")}</option>
          {setup.sellers.map(v => <option key={v.id} value={v.id}>{v.name} #{v.id}</option>)}
        </select>
      </label>
      {!setup.sellers.length && <p>{tr("wf-no-seller")}</p>}
    </section>}
    <div className="grid gap-3 lg:grid-cols-2">
      {groups.map(([group, fields]) => {
        const chosen = group === "goods" ? goods : group === "cards" ? cards : s[group];
        const target = tables.find(t => t.id === chosen?.id);
        const warehouse = ["items", "cards", "receipts"].includes(group);
        const choose = (value: string) => {
          const table = tables.find(t => t.id === Number(value));
          if (!table) return;
          const changed = { ...s, starter: { ...s.starter }, warehouse: s.warehouse ? { ...s.warehouse } : null };
          if (group === "goods") setGoods(ref(table));
          else if (group === "cards") setCards(ref(table));
          else changed[group] = ref(table);
          for (const field of fields) {
            if (warehouse && changed.warehouse) delete changed.warehouse[field];
            else if (group === "firms" && field !== "firm_name") Reflect.deleteProperty(changed, field);
            else delete changed.starter[field];
          }
          set(changed);
        };
        return <details key={group} open={!setup.settings} className="rounded-lg border p-4 self-start">
          <summary className="cursor-pointer font-medium">{key(group)} <span className="ml-2 text-muted-foreground">{chosen?.name}</span></summary>
          <div className="mt-4 grid grid-cols-2 items-center gap-2 text-sm">
            <label htmlFor={group}>{tr("wf-table")}</label>
            <select id={group} className={select} value={chosen?.id ?? ""} onChange={e => choose(e.target.value)}>
              <option value="">{tr("wf-select")}</option>
              {tables.filter(v => v.global === (group === "firms")).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {target && fields.map(field => {
              const top = group === "firms" && field !== "firm_name";
              const columns = warehouse ? s.warehouse : s.starter;
              const selected: Column | undefined = top ? Reflect.get(s, field) : columns?.[field];
              return <label key={field} className="contents">{key(field)}
                <select className={select} value={selected?.name ?? ""} onChange={e => {
                  const value = e.target.value ? col(target, e.target.value) : undefined;
                  if (top) set({ ...s, [field]: value });
                  else set({ ...s, [warehouse ? "warehouse" : "starter"]: { ...columns, [field]: value } });
                }}>
                  <option value="">{tr("wf-select")}</option>
                  {target.columns.map(c => <option key={c.name}>{c.name}</option>)}
                </select>
              </label>;
            })}
          </div>
        </details>;
      })}
    </div>
    {setup.installed && <BookingRules profile={profile} tables={tables} s={s} set={set} fail={fail} />}
    {error && <p className="text-destructive-text" role="alert">{error}</p>}
    <Button disabled={busy || (!setup.installed && !seller)} onClick={save}>{tr("wf-confirm")}</Button>
  </div>;
}

function BookingRules({ profile, tables, s, set, fail }: { profile: string; tables: Detail[]; s: Settings; set: (s: Settings) => void; fail: (s: string) => void }) {
  const [templates, load] = useState<PostingTemplateDescription[]>([]);
  const [name, pick] = useState("");
  const [direction, selectDirection] = useState(1);
  const [source, change] = useState("einvoices");
  const [code, type] = useState("380");
  const [values, fill] = useState<Record<string, string>>({});
  const template = templates.find(t => t.name === name);
  const table = tables.find(t => t.name === source);
  useEffect(() => {
    if (!s.entries) return;
    let active = true;
    recordsApi.searchTableByColumn(profile, POSTING_TEMPLATES_TABLE, "target_table_id", String(s.entries.id), 200)
      .then(r => Promise.all(postingTemplatesFromHits(r.hits ?? []).map(t => accountingApi.describePostingTemplate(profile, t.id))))
      .then(rows => { if (active) load(rows); }).catch(e => fail(translateError(e)));
    return () => { active = false; };
  }, [profile, s.entries?.id]);
  function add() {
    if (!template || !table) return;
    const payment = source === "workflow_payments";
    const mapping = [source, direction, payment ? "" : code].join("/");
    const assignments = template.inputs.filter(i => values[i.key]).map(i => ({
      input: i.key, column: null, value: { kind: { Read: { record: true, path: null, column: col(table, values[i.key]) } } },
    }));
    const item: Mapping = { name: mapping, purpose: 4, mapping: { source: ref(table), steps: [{ target: null, each: null, distinct: false, assignments }] } };
    set({ ...s, rules: [...s.rules.filter(r => r.mapping !== mapping), { direction, received: source === "received_invoices", payment, type_code: payment ? "" : code, template: name, mapping }],
      mappings: [...s.mappings.filter(m => m.name !== mapping), item] });
  }
  return <section className="space-y-3 rounded-lg border p-4">
    <strong>{tr("wf-rules")}</strong>
    {s.rules.map(r => <div key={r.mapping} className="flex items-center gap-3">
      {r.template} · {tr(r.direction === 1 ? "wf-sale" : "wf-purchase")} · {r.payment ? tr("wf-payments") : r.type_code}
      <Button variant="ghost" size="sm" onClick={() => set({ ...s, rules: s.rules.filter(v => v !== r), mappings: s.mappings.filter(m => m.name !== r.mapping) })}>{tr("wf-remove")}</Button>
    </div>)}
    <div className="flex flex-wrap gap-2">
      <select className={select} value={source} onChange={e => { change(e.target.value); fill({}); }}>
        {["einvoices", "received_invoices", "workflow_payments"].map(t => <option key={t}>{t}</option>)}
      </select>
      <select className={select} value={direction} onChange={e => selectDirection(Number(e.target.value))}>
        <option value={1}>{tr("wf-sale")}</option><option value={2}>{tr("wf-purchase")}</option>
      </select>
      {source !== "workflow_payments" && <Input className="w-24" value={code} aria-label={tr("wf-type")} onChange={e => type(e.target.value)} />}
      <select className={select} value={name} onChange={e => { pick(e.target.value); fill({}); }}>
        <option value="">{tr("wf-template")}</option>{templates.map(t => <option key={t.id}>{t.name}</option>)}
      </select>
    </div>
    {template?.inputs.map(i => <label key={i.key} className="flex items-center gap-3">{i.label}
      <select className={select} value={values[i.key] ?? ""} onChange={e => fill({ ...values, [i.key]: e.target.value })}>
        <option value="">{tr("wf-select")}</option>{table?.columns.map(c => <option key={c.name}>{c.name}</option>)}
      </select>
    </label>)}
    <Button variant="outline" disabled={!template || !table || template.inputs.some(i => i.required && !values[i.key])} onClick={add}>{tr("wf-add-rule")}</Button>
  </section>;
}
