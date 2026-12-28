import { useDraftAction } from "@/shared/utils/useDraftAction";
import { InventoryQuantityTargetPicker } from "./InventoryQuantityTargetPicker";
import type { InventoryColumnTarget, InventoryDocumentTable } from "@/modules/inventory_valuation/inventory";
import { useEffect, useRef, useState } from "react";
import { inventoryValuationApi } from "@/modules/inventory_valuation/api";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Hint } from "@/shared/ui/hint";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { RecordLinkInput } from "@/records/components/RecordLinkInput";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { InventoryQuantityType, type InventoryLocationRequest, type InventoryPool, type InventoryTable } from "@/modules/inventory_valuation/inventory";

const displayColumns: string[] = [];
export function InventoryLocationSetup({ profile, pool, tables, documents, disabled, onSaved, onBusy }: { profile: string; pool: InventoryPool; tables: InventoryTable[]; documents: InventoryDocumentTable[]; disabled: boolean; onSaved: () => void; onBusy: (busy: boolean) => void }) {
  useTranslation();
  const [tableId, setTableId] = useState("");
  const [rowId, setRowId] = useState("");
  const [display, setDisplay] = useState<string[]>([]);
  const [quantityType, setQuantityType] = useState(pool.quantity_type);
  const [ledger, setLedger] = useState("");
  const [columnTarget, setColumnTarget] = useState<InventoryColumnTarget | null>(null);
  const [quantity, setQuantity] = useState("0");
  const [reason, setReason] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const alive = useRef(true);
  const saving = useRef(false);
  const request = useRef<{ input: string; key: string } | null>(null);
  const table = tables.find(table => table.id === tableId);
  const formatting = useRecordFormatting(profile);
  const changeTable = useDraftAction([profile, tableId, rowId, busy]);
  const locked = disabled || busy;
  useEffect(() => { alive.current = true; return () => { alive.current = false; onBusy(false); }; }, [onBusy]);
  useEffect(() => registerUnsavedDiscardHandler(() => { setTableId(""); setRowId(""); setDisplay([]); setLedger(""); setColumnTarget(null); setQuantity("0"); setReason(""); setQuantityType(pool.quantity_type); setDirty(false); request.current = null; }), [pool.quantity_type]);
  async function save() {
    if (locked || saving.current || !rowId || !reason.trim()) return;
    const input: InventoryLocationRequest = { column_target: columnTarget, profile_name: profile, pool_id: pool.id, request_key: "", location: { table_id: tableId, row_id: rowId }, quantity_type: quantityType,
      ledger_name: columnTarget ? "" : ledger, existing_quantity: quantity, reason };
    const serialized = JSON.stringify(input);
    if (request.current?.input !== serialized) request.current = { input: serialized, key: crypto.randomUUID() };
    input.request_key = request.current.key;
    saving.current = true; setBusy(true); onBusy(true); setError("");
    try { await inventoryValuationApi.inventoryAdoptLocation(input); if (alive.current) { setDirty(false); setRowId(""); setDisplay([]); setReason(""); request.current = null; onSaved(); } }
    catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { saving.current = false; if (alive.current) { setBusy(false); onBusy(false); } }
  }
  return <details className="rounded-lg border p-4 max-sm:p-3" data-dirty={dirty ? "true" : undefined}>
    <summary className="cursor-pointer font-semibold">{tr("inventory-location-setup")}<Hint id="inventory-location-setup-help" /></summary>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    <fieldset disabled={locked} className="grid gap-3 md:grid-cols-2" onChangeCapture={() => setDirty(true)}>
      <label className="grid gap-1 text-sm">{tr("inventory-location-table")}<select className="h-9 rounded-md border bg-background px-2" value={tableId} onChange={event => {
            const id = event.target.value;
            void changeTable(() => confirmUnsavedChanges(dirty && !!rowId), () => { setTableId(id); setRowId(""); setDisplay([]); });
          }}><option value="">—</option>{tables.filter(table => table.profile_name === profile).map(table => <option key={table.id} value={table.id}>{table.name}</option>)}</select></label>
      {table && <label className="grid gap-1 text-sm">{tr("inventory-location")}<RecordLinkInput key={table.id} profile={profile} targetTable={table.name} displayColumns={displayColumns} selected={!!rowId} selectedDisplay={formatting.label({ row_display_values: display }, rowId, table.name)} onSelect={(id, values) => { if (!locked) { setRowId(id); setDisplay(values); setDirty(true); } }} onClearSelection={() => { if (!locked) { setRowId(""); setDisplay([]); setDirty(true); } }} /></label>}
      <InventoryQuantityTargetPicker dirty={dirty} profile={profile} tables={documents} value={columnTarget} onChange={value => { setColumnTarget(value); setDirty(true); }} />
      {!columnTarget && <label className="grid gap-1 text-sm">{tr("inventory-quantity-type")}<select className="h-9 rounded-md border bg-background px-2" value={quantityType} onChange={event => setQuantityType(Number(event.target.value) as InventoryQuantityType)}><option value={InventoryQuantityType.Integer}>{tr("inventory-integer")}</option><option value={InventoryQuantityType.Decimal}>{tr("inventory-decimal")}</option></select></label>}
      <>{!columnTarget && <label className="grid gap-1 text-sm">{tr("inventory-ledger")}<Input value={ledger} onChange={event => setLedger(event.target.value)} /></label>}<label className="grid gap-1 text-sm">{tr("inventory-existing-quantity")}<Input inputMode="decimal" value={quantity} onChange={event => setQuantity(event.target.value)} /></label></>
      <label className="grid gap-1 text-sm">{tr("inventory-reason")}<Input value={reason} onChange={event => setReason(event.target.value)} /></label>
      <Button disabled={!rowId || !reason.trim() || (columnTarget ? !columnTarget.record.row_id || !columnTarget.column_id : !ledger.trim())} onClick={() => void save()}>{tr("inventory-add-location")}</Button>
    </fieldset>
  </details>;
}
