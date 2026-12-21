import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { fieldLabel } from "./labels";
import { fieldSpec, groupCaption, type Section } from "./standard/invoice";
import { dateFields, groups, groupNames, orderMapping, required, validCurrency, validTranslations, type Binding, type Columns, type Group, type Mapping } from "./draft";

export const selectClass = "h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm";
export const titles: Record<Group, string> = { header: "erp-header", seller: "erp-seller", buyer: "erp-buyer", references: "erp-references", payments: "erp-payments", lines: "erp-lines" };

function choices(columns: Columns) {
  const result: { label: string; binding: Binding }[] = [];
  function add(column: string, link?: string) {
    result.push({ label: link ? link + " → " + column : column, binding: { kind: "column", column, link } });
  }
  for (const column of columns.direct) {
    if (column.link_target) {
      for (const target of columns.linked[column.name] ?? []) {
        if (!target.link_target) add(target.name, column.name);
      }
    } else add(column.name);
  }
  return result;
}

const obligations = { required: "erp-sk-required", conditional: "erp-sk-conditional", optional: "erp-sk-optional" };

export function FieldLabel({ group, field }: { group: Section; field: string }) {
  const { caption, path, required, sk } = fieldSpec(group, field);
  const label = fieldLabel(field);
  return <span title={path + (sk ? " · SK v1.13 P" + sk.row + " = " + (sk.count ?? "∅") + " · R" + sk.row : "")}>
    {label}{required && " *"}
    <span className="block text-xs text-muted-foreground">{caption}{sk && " · " + tr(obligations[sk.obligation])}</span>
  </span>;
}

function Field({ field, binding, options, change, group }: {
  field: string; binding?: Binding; options: ReturnType<typeof choices>; change: (next: Binding) => void; group: Group;
}) {
  const selected = binding?.kind === "column" ? options.findIndex(({ binding: b }) =>
    b.kind === "column" && b.column === binding.column && b.link === binding.link) : -1;
  const code = fieldSpec(group, field).codes;
  return <div className="grid gap-2 sm:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1fr)] items-center">
    <FieldLabel group={group} field={field} />
    <select aria-label={fieldLabel(field)} className={selectClass} value={binding?.kind === "column" ? selected : binding?.kind ?? "manual"}
      onChange={event => {
        const value = event.target.value;
        change(value === "manual" ? { kind: "manual" } : value === "constant" ? { kind: "constant", value: "" } : options[Number(value)].binding);
      }}>
      <option value="manual" disabled={field === "Currency code"}>{field === "Currency code" ? tr("erp-select-currency") : tr("erp-manual")}</option>
      <option value="constant">{tr("erp-fixed")}</option>
      {binding?.kind === "column" && selected < 0 && <option disabled value="-1">{tr("erp-unreadable", { field: binding.column })}</option>}
      {options.map((option, i) => <option value={i} key={i}>{option.label}</option>)}
    </select>
    {binding?.kind === "constant" && <Input aria-label={fieldLabel(field)} type={dateFields.has(field) ? "date" : "text"} value={binding.value}
      onChange={event => change({ kind: "constant", value: event.target.value })} />}
    {binding?.kind === "column" && code && <div className="grid gap-1">
      {binding.translations?.map(([from, to], i) => {
        const rows = binding.translations!;
        const update = (pair: [string, string]) => change({ ...binding, translations: rows.map((p, index) => index === i ? pair : p) });
        return <div className="flex items-center gap-1" key={i}>
          <Input aria-label={tr("erp-from")} value={from} onChange={e => update([e.target.value, to])} />
          <span>→</span>
          <Input aria-label={tr("erp-code")} value={to} onChange={e => update([from, e.target.value])} />
          <Button size="sm" variant="ghost" aria-label={tr("common-remove")}
            onClick={() => change({ ...binding, translations: rows.filter((_, n) => n !== i) })}>×</Button>
        </div>;
      })}
      <Button size="sm" variant="outline" onClick={() => change({ ...binding, translations: [...binding.translations ?? [], ["", ""]] })}>
        {tr("erp-translate")}
      </Button>
    </div>}
  </div>;
}

export function MappingEditor({ mapping, tables, root, detail, change, save }: {
  mapping: Mapping; tables: string[]; root?: Columns; detail?: Columns; change: (m: Mapping) => void; save: () => void;
}) {
  const inputs = root && choices(root);
  const lines = detail && choices(detail);
  const invalid = !validCurrency(mapping.header["Currency code"]) || groupNames.some(group => Object.entries(mapping[group]).some(([field, value]) => {
    if (value.kind === "constant") return !value.value.trim() && required[group].includes(field);
    if (value.kind !== "column") return false;
    if (!validTranslations(value.translations, fieldSpec(group, field).codes)) return true;
    const options = group === "lines" ? lines : inputs;
    return !options?.some(({ binding: b }) => b.kind === "column" && b.column === value.column && b.link === value.link);
  }));
  return <div className="grid gap-3 text-sm">
    {mapping.source === "Zakazka" && tables.includes("Tovar") && !mapping.detail &&
      <Button className="justify-self-start" variant="outline" onClick={() => change(orderMapping())}>{tr("erp-suggest")}</Button>}
    <p className="text-muted-foreground">{tr("erp-guide")}</p>
    <div className="flex flex-wrap gap-3">
      <label className="grid gap-1">{tr("erp-detail")}
        <select className={selectClass} value={mapping.detail} onChange={e => change({ ...mapping, detail: e.target.value, owner: "", lines: {} })}>
          <option value="" />
          {tables.filter(t => t !== mapping.source).map(t => <option key={t}>{t}</option>)}
        </select>
      </label>
      <label className="grid gap-1">{tr("erp-owner")}
        <select className={selectClass} value={mapping.owner} onChange={e => change({ ...mapping, owner: e.target.value })}>
          <option value="" />
          {detail?.direct.filter(c => c.link_target === mapping.source).map(c => <option key={c.name}>{c.name}</option>)}
        </select>
      </label>
    </div>
    {groupNames.map(group => {
      const options = group === "lines" ? lines : inputs;
      return options && <details key={group} className="rounded border p-2">
        <summary className="cursor-pointer font-medium">{tr(titles[group])}
          {group !== "header" && " · " + groupCaption(group)}
          {" · "}{groups[group].filter(field =>
          mapping[group][field] && mapping[group][field].kind !== "manual").length}/{groups[group].length}</summary>
        <div className="mt-2 grid gap-2">
          {groups[group].map(field => <Field key={field} field={field} binding={mapping[group][field]} group={group}
            options={options} change={binding => change({ ...mapping, [group]: { ...mapping[group], [field]: binding } })} />)}
        </div>
      </details>;
    })}
    <Button className="justify-self-start" disabled={invalid || !inputs || !lines || !detail?.direct.some(c => c.name === mapping.owner && c.link_target === mapping.source)} onClick={save}>{tr("erp-save")}</Button>
  </div>;
}
