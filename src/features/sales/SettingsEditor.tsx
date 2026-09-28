import { useState, type ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Integration, Role, type Settings, type Binding, type Table, type FieldMapping, type DefaultValue } from "./contracts";

export function Select({ value, onChange, children, disabled = false, label }: { value: string; onChange: (v: string) => void; children: ReactNode; disabled?: boolean; label: string }) {
  return <select aria-label={label} className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>{children}</select>;
}
const roles = Object.values(Role);
export function SettingsEditor({ initial, tables, modules, busy, onSave, onClose }: { initial: Settings; tables: Table[]; modules: string[]; busy: boolean; onSave: (v: Settings) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<Settings>(structuredClone(initial));
  const [selected, setSelected] = useState<number>(Integration.Delivery);
  const binding = draft.bindings.find(v => v.kind === selected);
  const table = tables.find(v => v.id === binding?.table_id);
  const update = (patch: Partial<Binding>) => setDraft(current => ({ ...current, bindings: current.bindings.map(v => v.kind === selected ? { ...v, ...patch } : v) }));
  const tableOptions = <><option value="">{tr("sales-none")}</option>{tables.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</>;
  function mappings(table: Table | undefined, fields: FieldMapping[], defaults: DefaultValue[], change: (fields: FieldMapping[], defaults: DefaultValue[]) => void) {
    if (!table) return null;
    return <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-3">{roles.map(role => <label key={role} className="space-y-1 text-sm">{tr(`sales-role-${role}`)}
        <Select label={tr(`sales-role-${role}`)} value={fields.find(v => v.role === role)?.column_id ?? ""} onChange={id => change([...fields.filter(v => v.role !== role), ...(id ? [{ role, column_id: id }] : [])], defaults)}>
          <option value="">{tr("sales-none")}</option>{table.columns.map(c => <option key={c.id} value={c.id}>{c.name} ({c.field_type})</option>)}
        </Select></label>)}</div>
      <p className="text-sm text-muted-foreground">{tr("sales-defaults-help")}</p>
      {defaults.map((value, index) => <div key={index} className="flex gap-2"><Select label={tr("sales-column")} value={value.column_id} onChange={id => change(fields, defaults.map((v,i) => i === index ? { ...v, column_id: id } : v))}><option value="">{tr("sales-none")}</option>{table.columns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Input aria-label={tr("sales-value")} value={value.value} onChange={e => change(fields, defaults.map((v,i) => i === index ? { ...v, value: e.target.value } : v))} />
        <Button variant="outline" onClick={() => change(fields, defaults.filter((_,i) => i !== index))}>{tr("sales-remove")}</Button></div>)}
      <Button variant="outline" onClick={() => change(fields, [...defaults, { column_id: "", value: "" }])}>{tr("sales-add-default")}</Button>
    </div>;
  }
  return <section className="space-y-5 rounded-lg border p-5" data-dirty={JSON.stringify(draft) !== JSON.stringify(initial)}>
    <h2 className="text-lg font-semibold">{tr("sales-setup")}</h2><p className="text-sm text-muted-foreground">{tr("sales-setup-help")}</p>
    <fieldset disabled={busy} className="space-y-5">
      <div className="grid gap-4 md:grid-cols-3">{(["customer_table_id", "item_table_id"] as const).map(key => <label className="space-y-1 text-sm" key={key}>{tr(key === "customer_table_id" ? "sales-customer-directory" : "sales-item-directory")}
        <Select label={tr(key === "customer_table_id" ? "sales-customer-directory" : "sales-item-directory")} value={draft[key]} onChange={value => setDraft({ ...draft, [key]: value })}>{tableOptions}</Select></label>)}
        <label className="space-y-1 text-sm">{tr("sales-currency")}<Input value={draft.currency} maxLength={3} onChange={e => setDraft({ ...draft, currency: e.target.value.toUpperCase() })} /></label></div>
      <div className="flex flex-wrap gap-2">{Object.values(Integration).map(kind => <Button key={kind} variant={kind === selected ? "default" : "outline"} onClick={() => setSelected(kind)}>{tr(`sales-integration-${kind}`)}</Button>)}</div>
      <label className="flex items-center gap-2"><input type="checkbox" checked={!!binding} onChange={e => setDraft({ ...draft, bindings: e.target.checked ? [...draft.bindings, { kind: selected, table_id: "", fields: [], defaults: [], required_module: selected === Integration.Pricing ? "pricing" : "", header_table_id: "", header_link_column_id: "", header_fields: [], header_defaults: [] }] : draft.bindings.filter(v => v.kind !== selected) })} />{tr("sales-enable-integration")}</label>
      {binding && <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2"><label className="space-y-1 text-sm">{tr("sales-target-table")}<Select label={tr("sales-target-table")} value={binding.table_id} onChange={id => update({ table_id: id, fields: [], defaults: [], header_link_column_id: "" })}>{tableOptions}</Select></label>
          <label className="space-y-1 text-sm">{tr("sales-required-module")}<Select label={tr("sales-required-module")} value={binding.required_module} onChange={required_module => update({ required_module })}><option value="">{tr("sales-none")}</option>{modules.filter(id => id !== "sales").map(id => <option key={id} value={id}>{id}</option>)}</Select></label></div>
        {mappings(table, binding.fields, binding.defaults, (fields, defaults) => update({ fields, defaults }))}
        {selected !== Integration.Pricing && <details className="space-y-4"><summary className="cursor-pointer">{tr("sales-header-optional")}</summary>
          <Select label={tr("sales-header-optional")} value={binding.header_table_id} onChange={id => update({ header_table_id: id, header_fields: [], header_defaults: [], header_link_column_id: "" })}>{tableOptions}</Select>
          {binding.header_table_id && <><Select label={tr("sales-header-link")} value={binding.header_link_column_id} onChange={id => update({ header_link_column_id: id })}><option value="">{tr("sales-header-link")}</option>{table?.columns.filter(c => c.linked_table_id === binding.header_table_id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
            {mappings(tables.find(t => t.id === binding.header_table_id), binding.header_fields, binding.header_defaults, (header_fields, header_defaults) => update({ header_fields, header_defaults }))}</>}
        </details>}
      </div>}
      <div className="flex gap-2"><Button onClick={() => onSave(draft)}>{tr("sales-save")}</Button><Button variant="outline" onClick={onClose}>{tr("sales-close")}</Button></div>
    </fieldset>
  </section>;
}
