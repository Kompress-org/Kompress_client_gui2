import { translate as tr } from "@/i18n";
import type { Column, Remaining, Table } from "../api";
import { ColumnChoice, Labeled } from "./controls";
import { changeRemaining, sameColumn, usageLinks } from "./editing";
import { isQuantity, useColumns, useTables, type Field } from "./tables";

export function RemainingEditor({ value, source, target, fields, onChange }: {
  value: Remaining; source: Table; target: Table; fields: Field[]; onChange: (value: Remaining) => void;
}) {
  const { entries } = useTables();
  const { owner, item, via } = value;
  const used = useColumns(via.table);
  const links = fields.filter(f => f.link).map(f => f.column);
  const linked = (column: Column) => fields.find(f => sameColumn(f.column, column))?.link;
  const itemTable = linked(item);
  const options = usageLinks(source, target, linked(owner), itemTable, entries);

  function choice(key: keyof Remaining, label: string, columns: Column[]) {
    return <Labeled label={label}>
      <ColumnChoice label={label} columns={columns} qualified={key === "via"} selected={value[key]}
        onChange={column => onChange(changeRemaining(value, key, column, linked))} />
    </Labeled>;
  }

  return <div className="space-y-2">
    <p className="text-xs text-muted-foreground">{tr("connect-setup-remaining-help")}</p>
    <div className="grid items-end gap-2 @lg:grid-cols-3">
      {choice("owner", tr("connect-setup-remaining-owner"), links)}
      {choice("item", tr("connect-setup-remaining-item"), links.filter(c => !sameColumn(c, owner)))}
      {choice("amount", tr("connect-setup-remaining-amount"), fields.filter(isQuantity).map(f => f.column))}
      {(via.name || owner.name && item.name) && choice("via", tr("connect-setup-remaining-via"), options)}
      {via.name && <>
        {choice("used_item", tr("connect-setup-remaining-used-item"), used.filter(f => f.link && f.link === itemTable
          && !sameColumn(f.column, via)).map(f => f.column))}
        {choice("used_amount", tr("connect-setup-remaining-used-amount"), used.filter(isQuantity).map(f => f.column))}
      </>}
    </div>
  </div>;
}
