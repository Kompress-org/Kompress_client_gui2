import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/api/tauri";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { formatTemporal } from "@/lib/temporal";
import { registerUnsavedDiscardHandler } from "@/lib/unsaved";
import {
  InventoryEntryKind as Kind, InventoryFinality, InventoryMovementKind, InventoryOperationKind, InventoryOpeningAccounting,
  InventoryMovementCorrectionAction as Action, inventoryLocationKey, inventoryMovementLabels,
  type InventoryEntry, type InventoryLocation, type InventoryMovementCorrection, type InventoryPool,
  type InventoryPosition, type InventoryPreview, type InventoryRequest, type InventoryTimeKind,
} from "@/lib/inventory";

type EditMode = "return" | "replace" | "void";
type Queued = { correction: InventoryMovementCorrection; target: string };
const selectClass = "h-9 rounded-md border bg-background px-2";

export function InventoryMovementEditor({ profile, pool, pools, position, accountingEnabled, disabled, onBusy, onPreview, renderTime }: {
  profile: string; pool: InventoryPool; pools: InventoryPool[]; position: InventoryPosition; accountingEnabled: boolean;
  disabled: boolean; onBusy: (busy: boolean) => void; onPreview: (preview: InventoryPreview) => void;
  renderTime: (kind: InventoryTimeKind, value: string, change: (value: string) => void) => ReactNode;
}) {
  useTranslation();
  const [mode, setMode] = useState<EditMode>("return");
  const [eventId, setEventId] = useState("");
  const [entry, setEntry] = useState<InventoryEntry | null>(null);
  const [target, setTarget] = useState(pool.id);
  const [reason, setReason] = useState("");
  const [adjustmentDate, setAdjustmentDate] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [queue, setQueue] = useState<Queued[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const alive = useRef(true);
  const saving = useRef(false);
  const requestKey = useRef<{ input: string; key: string } | null>(null);
  const locked = disabled || busy;
  const targetPool = pools.find(value => value.id === target) ?? pool;
  const movements = mode === "return" ? position.movements.filter(value => value.kind === InventoryMovementKind.Delivery) : position.movements;
  const movement = position.movements.find(value => value.event_id === eventId);
  useEffect(() => { alive.current = true; return () => { alive.current = false; onBusy(false); }; }, [onBusy]);
  useEffect(() => registerUnsavedDiscardHandler(() => { setDirty(false); setQueue([]); setEntry(null); setEventId(""); setReason(""); requestKey.current = null; }), []);

  function select(id: string, nextMode = mode) {
    const original = position.movements.find(value => value.event_id === id)?.entry;
    setEventId(id); setTarget(pool.id); setDirty(true);
    if (!original) { setEntry(null); return; }
    const next = structuredClone(original);
    if (nextMode === "return") {
      next.kind = Kind.CustomerReturn; next.original_event_id = id; next.portions = [];
      next.effective.value = ""; next.accounting_date = ""; next.external_identity = "";
    }
    setEntry(next);
  }
  function patch(change: Partial<InventoryEntry>) { setEntry(value => value ? { ...value, ...change } : value); setDirty(true); }
  function current(): Queued {
    return { target, correction: { event_id: eventId, expected_calculation_id: position.calculation_id,
      action: mode === "void" ? Action.Void : Action.Replace, replacement: mode === "void" ? null : entry } };
  }
  function queueCurrent() {
    if (!eventId || (mode !== "void" && !entry)) return;
    setQueue(value => [...value.filter(value => value.correction.event_id !== eventId), current()]);
    setEntry(null); setEventId(""); setDirty(true);
  }
  async function preview() {
    if (locked || saving.current || !reason.trim()) return;
    const changes = new Map<string, InventoryRequest["pools"][number]>();
    const change = (id: string) => {
      let value = changes.get(id);
      if (!value) { value = { pool_id: id, entries: [], costs: [], corrections: [] }; changes.set(id, value); }
      return value;
    };
    if (mode === "return") {
      if (!entry || !eventId) return;
      change(pool.id).entries.push(entry);
    } else {
      const accepted = eventId ? [...queue.filter(value => value.correction.event_id !== eventId), current()] : queue;
      if (!accepted.length) return;
      for (const value of accepted) {
        const correction = value.correction;
        if (correction.action === Action.Replace && !correction.replacement) return;
        if (value.target !== pool.id && correction.replacement) {
          change(pool.id).corrections.push({ ...correction, action: Action.Void, replacement: null });
          change(value.target).entries.push({ ...correction.replacement, replaces_event_id: correction.event_id });
        } else change(pool.id).corrections.push(correction);
      }
    }
    const request: InventoryRequest = { profile_name: profile, request_key: "", reason,
      kind: mode === "return" ? InventoryOperationKind.Movements : InventoryOperationKind.CorrectMovements,
      pools: [...changes.values()], accounting: accountingEnabled ? { adjustment_date: adjustmentDate, adjustment_reason: adjustmentReason, opening: InventoryOpeningAccounting.Post } : null };
    const input = JSON.stringify(request);
    if (requestKey.current?.input !== input) requestKey.current = { input, key: crypto.randomUUID() };
    request.request_key = requestKey.current.key;
    saving.current = true; setBusy(true); onBusy(true); setError("");
    try { const result = await api.inventoryPreview(request); if (alive.current) { setDirty(false); onPreview(result); } }
    catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { saving.current = false; if (alive.current) { setBusy(false); onBusy(false); } }
  }
  function locationField(title: string, value: InventoryLocation | null, update: (value: InventoryLocation) => void) {
    return <label className="grid gap-1 text-sm">{tr(title)}<select className={selectClass} value={value ? inventoryLocationKey(value) : ""} onChange={event => {
      const target = targetPool.locations.find(target => inventoryLocationKey(target.location) === event.target.value);
      if (target) update(target.location);
    }}><option value="">—</option>{targetPool.locations.map(target => <option key={target.id} value={inventoryLocationKey(target.location)}>{target.table_name ? `${target.table_name} #${target.location.record?.row_id}` : tr("inventory-unlocated")}</option>)}</select></label>;
  }
  return <section className="space-y-3 rounded-lg border p-4" data-dirty={dirty ? "true" : undefined}>
    <h3 className="font-medium">{tr("inventory-return-or-correct")}</h3>
    <p className="text-sm text-muted-foreground">{tr("inventory-return-correction-help")}</p>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    <fieldset disabled={locked} className="grid gap-3 md:grid-cols-2" onChangeCapture={() => setDirty(true)}>
      <label className="grid gap-1 text-sm">{tr("inventory-operation")}<select className={selectClass} value={mode} onChange={event => {
        const mode = event.target.value as EditMode; setMode(mode); setEntry(null); setEventId(""); setTarget(pool.id); setQueue([]);
      }}><option value="return">{tr("inventory-record-return")}</option><option value="replace">{tr("inventory-correct-mistake")}</option><option value="void">{tr("inventory-cancel-mistake")}</option></select></label>
      <label className="grid gap-1 text-sm">{tr("inventory-original-movement")}<select className={selectClass} value={eventId} onChange={event => select(event.target.value)}><option value="">—</option>{movements.map(value => <option key={value.event_id} value={value.event_id}>#{value.event_id} · {tr(inventoryMovementLabels[value.kind])} · {formatTemporal(value.effective.value)}</option>)}</select></label>
      {mode === "replace" && entry && <label className="grid gap-1 text-sm">{tr("inventory-item")}<select className={selectClass} value={target} onChange={event => {
        setTarget(event.target.value); const target = pools.find(pool => pool.id === event.target.value);
        if (target) patch({ location: target.locations[0]?.location ?? null });
      }}>{pools.map(pool => <option key={pool.id} value={pool.id}>{pool.item_table_name} #{pool.item.row_id} · {pool.unit}</option>)}</select></label>}
      {entry && mode !== "void" && <>
        <label className="grid gap-1 text-sm">{tr(mode === "return" ? "inventory-return-date" : "inventory-effective")}{renderTime(entry.effective.kind, entry.effective.value, value => patch({ effective: { ...entry.effective, value } }))}</label>
        {entry.kind !== Kind.Arrival && locationField("inventory-location", entry.location, location => patch({ location }))}
        {(entry.kind === Kind.Transfer || entry.kind === Kind.Dispatch) && locationField("inventory-destination-field", entry.destination, destination => patch({ destination }))}
        {mode === "replace" && (entry.kind === Kind.CustomerReturn || entry.kind === Kind.SupplierReturn || entry.kind === Kind.Arrival) && <label className="grid gap-1 text-sm">{tr("inventory-original-movement")}<Input value={entry.original_event_id} onChange={event => patch({ original_event_id: event.target.value })} /></label>}
        {entry.kind !== Kind.Receipt && entry.kind !== Kind.Opening && <label className="grid gap-1 text-sm">{tr("inventory-quantity")} ({targetPool.unit})<Input inputMode="decimal" value={entry.quantity} onChange={event => patch({ quantity: event.target.value })} /></label>}
        {entry.kind === Kind.StockCount && <label className="flex items-center gap-2 text-sm"><Input type="checkbox" checked={entry.portions.length > 0} onChange={event => patch({ portions: event.target.checked ? [{ quantity: "", amount: "", currency: targetPool.currency, finality: InventoryFinality.Final, estimate_reason: "", estimated_on: "" }] : [] })} />{tr("inventory-count-surplus-cost")}</label>}
        {entry.portions.map((portion, index) => <div key={index} className="grid gap-2 rounded border p-2">
          <label className="grid gap-1 text-sm">{tr("inventory-quantity")} ({targetPool.unit})<Input inputMode="decimal" value={portion.quantity} onChange={event => patch({ portions: entry.portions.map((value, i) => i === index ? { ...value, quantity: event.target.value } : value) })} /></label>
          <label className="grid gap-1 text-sm">{tr("inventory-total-cost")} ({portion.currency})<Input inputMode="decimal" value={portion.amount} onChange={event => patch({ portions: entry.portions.map((value, i) => i === index ? { ...value, amount: event.target.value } : value) })} /></label>
        </div>)}
        {accountingEnabled && <label className="grid gap-1 text-sm">{tr("inventory-accounting-date")}<Input type="date" value={entry.accounting_date} onChange={event => patch({ accounting_date: event.target.value })} /></label>}
      </>}
      {mode === "replace" && movement && !entry && <p>{tr("inventory-correction-kind-unavailable")}</p>}
      <label className="grid gap-1 text-sm">{tr("inventory-reason")}<Input value={reason} onChange={event => setReason(event.target.value)} /></label>
      {accountingEnabled && <>
        <label className="grid gap-1 text-sm">{tr("inventory-adjustment-date")}<Input type="date" value={adjustmentDate} onChange={event => setAdjustmentDate(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">{tr("inventory-adjustment-reason")}<Input value={adjustmentReason} onChange={event => setAdjustmentReason(event.target.value)} /></label>
      </>}
      {mode !== "return" && <Button variant="outline" disabled={!eventId || (mode === "replace" && !entry)} onClick={queueCurrent}>{tr("inventory-add-related-correction")}</Button>}
      <Button disabled={!reason.trim() || (!eventId && !queue.length) || (mode === "return" && !entry?.effective.value)} onClick={() => void preview()}>{tr("inventory-preview")}</Button>
    </fieldset>
    {queue.map(value => <p key={value.correction.event_id}>#{value.correction.event_id} · {tr(value.correction.action === Action.Void ? "inventory-movement-cancelled" : "inventory-corrected")} <Button variant="link" disabled={locked} onClick={() => { setQueue(queue.filter(other => other !== value)); setDirty(true); }}>{tr("inventory-remove-correction")}</Button></p>)}
  </section>;
}
