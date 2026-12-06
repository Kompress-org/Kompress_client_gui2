import { useEffect, useRef, useState, type ReactNode } from "react";
import { inventoryValuationApi } from "@/modules/inventory_valuation/api";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { Input } from "@/shared/ui/input";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { formatTemporal } from "@/shared/temporal/temporal";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import {
  InventoryEntryKind as Kind, InventoryMovementKind, InventoryOperationKind, InventoryOpeningAccounting,
  inventoryLocationKey, inventoryMovementLabels,
  type InventoryEntry, type InventoryLocation, type InventoryPool,
  type InventoryPosition, type InventoryPreview, type InventoryRequest, type InventoryTimeKind,
} from "@/modules/inventory_valuation/inventory";

const selectClass = "h-9 rounded-md border bg-background px-2";

export function InventoryReturnEditor({ profile, pool, position, accountingEnabled, disabled, onBusy, onPreview, renderTime }: {
  profile: string; pool: InventoryPool; position: InventoryPosition; accountingEnabled: boolean;
  disabled: boolean; onBusy: (busy: boolean) => void; onPreview: (preview: InventoryPreview) => void;
  renderTime: (kind: InventoryTimeKind, value: string, change: (value: string) => void) => ReactNode;
}) {
  useTranslation();
  const [eventId, setEventId] = useState("");
  const [entry, setEntry] = useState<InventoryEntry | null>(null);
  const [reason, setReason] = useState("");
  const [adjustmentDate, setAdjustmentDate] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const alive = useRef(true);
  const saving = useRef(false);
  const requestKey = useRef<{ input: string; key: string } | null>(null);
  const locked = disabled || busy;
  const movements = position.movements.filter(value => value.kind === InventoryMovementKind.Delivery);
  useEffect(() => { alive.current = true; return () => { alive.current = false; onBusy(false); }; }, [onBusy]);
  useEffect(() => registerUnsavedDiscardHandler(() => { setDirty(false); setEntry(null); setEventId(""); setReason(""); requestKey.current = null; }), []);

  function select(id: string) {
    const original = movements.find(value => value.event_id === id)?.entry;
    setEventId(id); setDirty(true);
    if (!original) { setEntry(null); return; }
    const next = structuredClone(original);
    next.kind = Kind.CustomerReturn; next.original_event_id = id; next.portions = [];
    next.effective.value = ""; next.accounting_date = ""; next.external_identity = "";
    setEntry(next);
  }
  function patch(change: Partial<InventoryEntry>) { setEntry(value => value ? { ...value, ...change } : value); setDirty(true); }
  async function preview() {
    if (locked || saving.current || !reason.trim() || !entry || !eventId) return;
    const request: InventoryRequest = { profile_name: profile, request_key: "", reason,
      kind: InventoryOperationKind.Movements,
      pools: [{ pool_id: pool.id, entries: [entry], costs: [], corrections: [] }],
      accounting: accountingEnabled ? { adjustment_date: adjustmentDate, adjustment_reason: adjustmentReason, opening: InventoryOpeningAccounting.Unspecified } : null };
    const input = JSON.stringify(request);
    if (requestKey.current?.input !== input) requestKey.current = { input, key: crypto.randomUUID() };
    request.request_key = requestKey.current.key;
    saving.current = true; setBusy(true); onBusy(true); setError("");
    try { const result = await inventoryValuationApi.inventoryPreview(request); if (alive.current) { setDirty(false); onPreview(result); } }
    catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { saving.current = false; if (alive.current) { setBusy(false); onBusy(false); } }
  }
  function locationField(title: string, value: InventoryLocation | null, update: (value: InventoryLocation) => void) {
    return <label className="grid gap-1 text-sm">{tr(title)}<select className={selectClass} value={value ? inventoryLocationKey(value) : ""} onChange={event => {
      const target = pool.locations.find(target => inventoryLocationKey(target.location) === event.target.value);
      if (target) update(target.location);
    }}><option value="">—</option>{pool.locations.map(target => <option key={target.id} value={inventoryLocationKey(target.location)}>{target.table_name ? `${target.table_name} #${target.location.record?.row_id}` : tr("inventory-unlocated")}</option>)}</select></label>;
  }
  return <section className="space-y-3 rounded-lg border p-4 max-sm:p-3" data-dirty={dirty ? "true" : undefined}>
    <h3 className="flex items-center gap-1.5 font-medium">{tr("inventory-record-return")}<Hint id="inventory-return-help" /></h3>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    <fieldset disabled={locked} className="grid gap-3 md:grid-cols-2" onChangeCapture={() => setDirty(true)}>
      <label className="grid gap-1 text-sm">{tr("inventory-original-movement")}<select className={selectClass} value={eventId} onChange={event => select(event.target.value)}><option value="">—</option>{movements.map(value => <option key={value.event_id} value={value.event_id}>#{value.event_id} · {tr(inventoryMovementLabels[value.kind])} · {formatTemporal(value.effective.value)}</option>)}</select></label>
      {entry && <>
        <label className="grid gap-1 text-sm">{tr("inventory-return-date")}{renderTime(entry.effective.kind, entry.effective.value, value => patch({ effective: { ...entry.effective, value } }))}</label>
        {locationField("inventory-location", entry.location, location => patch({ location }))}
        <label className="grid gap-1 text-sm">{tr("inventory-quantity")} ({pool.unit})<Input inputMode="decimal" value={entry.quantity} onChange={event => patch({ quantity: event.target.value })} /></label>
        {accountingEnabled && <label className="grid gap-1 text-sm">{tr("inventory-accounting-date")}<Input type="date" value={entry.accounting_date} onChange={event => patch({ accounting_date: event.target.value })} /></label>}
      </>}
      <label className="grid gap-1 text-sm">{tr("inventory-reason")}<Input value={reason} onChange={event => setReason(event.target.value)} /></label>
      {accountingEnabled && <>
        <label className="grid gap-1 text-sm">{tr("inventory-adjustment-date")}<Input type="date" value={adjustmentDate} onChange={event => setAdjustmentDate(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">{tr("inventory-adjustment-reason")}<Input value={adjustmentReason} onChange={event => setAdjustmentReason(event.target.value)} /></label>
      </>}
      <Button disabled={!reason.trim() || !eventId || !entry?.effective.value} onClick={() => void preview()}>{tr("inventory-preview")}</Button>
    </fieldset>
  </section>;
}
