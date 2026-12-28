import { useState } from "react";
import { translate as tr } from "@/i18n";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { confirmUnsavedChanges } from "@/shared/utils/unsaved";
import { RecordLinkInput } from "@/records/components/RecordLinkInput";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { InventoryFieldKind, type InventoryColumnTarget, type InventoryDocumentTable } from "@/modules/inventory_valuation/inventory";

const displayColumns: string[] = [];
export function InventoryQuantityTargetPicker({ profile, tables, value, dirty, onChange }: {
  profile: string; tables: InventoryDocumentTable[]; value: InventoryColumnTarget | null;
  dirty: boolean; onChange: (value: InventoryColumnTarget | null) => void;
}) {
  const [display, setDisplay] = useState<string[]>([]);
  const guard = useDraftAction([profile, tables, value]);
  const formatting = useRecordFormatting(profile);
  const available = tables.filter(table => table.table.profile_name === profile && table.fields.some(field =>
    field.quantity_ledger && [InventoryFieldKind.Integer, InventoryFieldKind.Decimal].includes(field.kind)));
  const selected = available.find(table => table.table.id === value?.record.table_id);
  const fields = selected?.fields.filter(field => field.quantity_ledger && [InventoryFieldKind.Integer, InventoryFieldKind.Decimal].includes(field.kind)) ?? [];
  return <div className="grid gap-2 rounded border p-3 md:col-span-2">
    <label className="grid gap-1 text-sm">{tr("inventory-stock-column")}
      <select className="h-9 rounded border bg-background px-2" value={value?.record.table_id ?? ""} onChange={event => {
        const table_id = event.target.value;
        void guard(() => confirmUnsavedChanges(dirty && !!(value?.record.row_id || value?.column_id)), () => {
          setDisplay([]);
          onChange(table_id ? { record: { table_id, row_id: "" }, column_id: "" } : null);
        });
      }}>
        <option value="">{tr("inventory-separate-ledger")}</option>
        {available.map(table => <option key={table.table.id} value={table.table.id}>{table.table.name}</option>)}
      </select>
    </label>
    {selected && value && <>
      <RecordLinkInput key={selected.table.id} profile={profile} targetTable={selected.table.name} displayColumns={displayColumns}
        selected={!!value.record.row_id} selectedDisplay={formatting.label({ row_display_values: display }, value.record.row_id, selected.table.name)}
        onSelect={(id, labels) => { setDisplay(labels); onChange({ ...value, record: { ...value.record, row_id: id } }); }}
        onClearSelection={() => { setDisplay([]); onChange({ ...value, record: { ...value.record, row_id: "" } }); }} />
      <select aria-label={tr("inventory-stock-column")} className="h-9 rounded border bg-background px-2" value={value.column_id}
        onChange={event => onChange({ ...value, column_id: event.target.value })}>
        <option value="">—</option>{fields.map(field => <option key={field.id} value={field.id}>{field.name}</option>)}
      </select>
    </>}
  </div>;
}
