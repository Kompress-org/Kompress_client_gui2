import { translateSystemMessage } from "@/i18n";
import { InventoryQuantityTargetPicker } from "@/modules/inventory_valuation/components/InventoryQuantityTargetPicker";
import type { InventoryColumnTarget } from "@/modules/inventory_valuation/inventory";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { inventoryValuationApi } from "@/modules/inventory_valuation/api";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { INVENTORY_VALUATION_MODULE, moduleScope } from "@/modules/shared/modules";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { InventoryBindingEditor, inventoryDocumentLabels, newInventoryBinding } from "@/modules/inventory_valuation/components/InventoryBindingEditor";
import { InventoryLocationSetup } from "@/modules/inventory_valuation/components/InventoryLocationSetup";
import { RecordLinkInput } from "@/records/components/RecordLinkInput";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { Hint } from "@/shared/ui/hint";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { formatTemporal } from "@/shared/temporal/temporal";
import { confirmDiscardUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import {
  InventoryWarningTargetRole, InventoryWarningTargetAvailability, InventoryRefreshState, InventoryAccountingState, InventoryCorrectionMode, InventoryEntryKind, InventoryFinality, InventoryMovementKind,
  InventoryOpeningAccounting, InventoryOperationKind, InventoryOperationState, InventoryTimeKind, InventoryQuantityType,
  inventoryMovementLabels,
  type InventoryAmounts, type InventoryCostPortion, type InventoryEntry, type InventoryPoolRequest,
  type InventoryPosition, type InventoryPreview, type InventoryRequest, type InventoryTable, type InventoryTime, type InventoryWorkspace, type InventoryBinding,
  type InventoryMovementEvidence, type InventorySourceRecord,
  InventoryLocationKind, inventoryLocationKey, type InventoryLocation,
} from "@/modules/inventory_valuation/inventory";

function Field({ title, children }: { title: ReactNode; children: ReactNode }) {
  return <label className="grid gap-1 text-sm max-sm:min-w-0"><span>{title}</span>{children}</label>;
}
const selectClass = "h-9 rounded-md border border-input bg-background px-2 text-sm max-sm:w-full max-sm:min-w-0";
const noDisplayColumns: string[] = [];
function Amount({ value }: { value: InventoryAmounts | null }) {
  return value ? <span>{value.carrying} {value.currency}{value.acquisition !== value.carrying ? ` (${tr("inventory-acquisition-value")}: ${value.acquisition} ${value.currency})` : ""}{value.provisional ? ` · ${tr("inventory-provisional")}` : ""}</span> : <span>—</span>;
}
function MovementDetails({ value, locationLabel }: { value: InventoryEntry | null; locationLabel: (location: InventoryLocation) => string }) {
  if (!value) return <span>—</span>;
  return <span>{formatTemporal(value.effective.value)} · {value.location && `${locationLabel(value.location)} · `}{value.quantity || value.portions.map(portion => portion.quantity).join(" + ")}
    {value.destination && ` → ${locationLabel(value.destination)}`}
    {value.portions.map((portion, index) => <span key={index}> · {portion.total.amount} {portion.total.currency}</span>)}
    {value.original_event_id && ` · #${value.original_event_id}`}
  </span>;
}
function Evidence({ value, onOpen, compact = false }: { value: InventoryMovementEvidence | null | undefined; onOpen: (record: InventorySourceRecord) => void; compact?: boolean }) {
  if (!value) return null;
  return <div className="space-y-1 text-sm">
    {[{ record: value.line, label: "inventory-source-record" }, { record: value.header, label: "inventory-source-document" }].map(({ record, label }) => record && <div key={label}>
      <Button variant="link" className="h-auto p-0" onClick={() => onOpen(record)}>{tr(label)}: {record.table.name} #{record.row_id}</Button>
      {!compact && <span className="ml-2 text-muted-foreground">{tr("inventory-accepted-revision")}: {record.accepted_revision}</span>}
    </div>)}
    {!value.line && <span>{tr("inventory-manual-origin")} #{value.operation_id}</span>}
    {!compact && <><p>{value.reason}</p>{value.external_reference && <p>{tr("inventory-external-reference")}: {value.external_reference}</p>}</>}
  </div>;
}
function TemporalInput({ kind, value, onChange, disabled = false }: { kind: InventoryTimeKind; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  if (kind === InventoryTimeKind.Date) return <Input type="date" value={value} onChange={event => onChange(event.target.value)} disabled={disabled} />;
  const match = /^(.*T[\d:.]*)(Z|[+-][\d:]{0,5})?$/.exec(value);
  const local = match?.[1] ?? value;
  const offset = match?.[2] ?? "";
  return <div className="grid grid-cols-[1fr_6rem] gap-1 max-sm:grid-cols-[minmax(0,1fr)_5rem]">
    <Input type="datetime-local" value={local} onChange={event => onChange(event.target.value + offset)} disabled={disabled} />
    <Input aria-label={tr("inventory-offset")} placeholder="+02:00" value={offset} onChange={event => onChange(local + event.target.value)} disabled={disabled || !local} />
  </div>;
}

export default function InventoryPage() {
  useTranslation();
  const profile = useWorkspace().selectedProfile;
  const auth = useAuth();
  const connection = useConnection();
  const modules = useModuleConfiguration(moduleScope(profile));
  const blocked = moduleUnavailable(modules, INVENTORY_VALUATION_MODULE);
  const scope = JSON.stringify([profile, auth.serverId, auth.userId, connection.endpoint, connection.status]);
  return <PageLayout>
    <PageHeader title={tr("inventory-title")} hint="inventory-description" />
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {profile && <ModuleNotice state={modules} module={INVENTORY_VALUATION_MODULE} />}
    {profile && !blocked && <InventoryWorkspaceView key={scope} profile={profile} />}
  </PageLayout>;
}

function InventoryWorkspaceView({ profile }: { profile: string }) {
  useTranslation();
  const navigate = useNavigate();
  const alive = useRef(true);
  const loadSequence = useRef(0);
  const positionSequence = useRef(0);
  const [workspace, setWorkspace] = useState<InventoryWorkspace | null>(null);
  const [poolId, setPoolId] = useState("");
  const [position, setPosition] = useState<InventoryPosition | null>(null);
  const [preview, setPreview] = useState<InventoryPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [adoptionDirty, setAdoptionDirty] = useState(false);
  const [movementDirty, setMovementDirty] = useState(false);
  const [historicalId, setHistoricalId] = useState("");
  const [cutoff, setCutoff] = useState("");
  const [tableId, setTableId] = useState("");
  const [rowId, setRowId] = useState("");
  const [itemDisplay, setItemDisplay] = useState<string[]>([]);
  const [editingBinding, setEditingBinding] = useState<InventoryBinding | null>(null);
  const [unit, setUnit] = useState("");
  const [ledger, setLedger] = useState("");
  const [columnTarget, setColumnTarget] = useState<InventoryColumnTarget | null>(null);
  const [quantityType, setQuantityType] = useState(InventoryQuantityType.Decimal);
  const [existingQuantity, setExistingQuantity] = useState("0");
  const [adoptionReason, setAdoptionReason] = useState("");
  const [kind, setKind] = useState<InventoryEntryKind | "cost">("cost");
  const [stockTargetId, setStockTargetId] = useState("");
  const [locationBusy, setLocationBusy] = useState(false);
  const [effective, setEffective] = useState("");
  const [sequence, setSequence] = useState("1");
  const [quantity, setQuantity] = useState("");
  const [amount, setAmount] = useState("");
  const [finality, setFinality] = useState(InventoryFinality.Final);
  const [estimatedOn, setEstimatedOn] = useState("");
  const [reason, setReason] = useState("");
  const [receiptId, setReceiptId] = useState("");
  const [externalIdentity, setExternalIdentity] = useState("");
  const [accountingDate, setAccountingDate] = useState("");
  const [openingAccounting, setOpeningAccounting] = useState(InventoryOpeningAccounting.Unspecified);
  const [adjustmentDate, setAdjustmentDate] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const operationRequest = useRef<{ input: string; key: string } | null>(null);
  const adoptionRequest = useRef<{ input: string; key: string } | null>(null);
  const pool = workspace?.pools.find(pool => pool.id === poolId);
  const stockTarget = pool?.locations.find(target => target.id === stockTargetId) ?? pool?.locations.find(target => target.location.kind === InventoryLocationKind.Unlocated);
  const precision = workspace?.cutover?.kind ?? InventoryTimeKind.Date;
  const movementById = new Map(position?.movements.map(movement => [movement.event_id, movement]));
  const selectedReceipt = movementById.get(receiptId);
  const hasCost = kind === "cost" || kind === InventoryEntryKind.Receipt || kind === InventoryEntryKind.Opening;
  const locked = busy || locationBusy || preview !== null;
  const itemTable = workspace?.item_tables.find(table => table.id === tableId);
  const itemFormatting = useRecordFormatting(itemTable?.profile_name ?? profile);

  async function load() {
    const request = ++loadSequence.current;
    try {
      const result = await inventoryValuationApi.inventoryWorkspace(profile);
      if (!alive.current || request !== loadSequence.current) return;
      setWorkspace(result);
      setEffective(value => value || result.cutover?.value || "");
      setTableId(value => value || result.item_tables[0]?.id || "");
      setPoolId(value => result.pools.some(pool => pool.id === value) ? value : result.pools[0]?.id || "");
    } catch (error) { if (alive.current && request === loadSequence.current) setError(translateError(error)); }
  }
  async function loadPosition(id: string, revision = "", at = "") {
    const request = ++positionSequence.current;
    setPosition(null);
    if (!id) return;
    try {
      const result = await inventoryValuationApi.inventoryPosition(profile, id, revision, at ? { kind: precision, value: at } : null);
      if (alive.current && request === positionSequence.current) setPosition(result);
    } catch (error) { if (alive.current && request === positionSequence.current) setError(translateError(error)); }
  }
  useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; loadSequence.current++; positionSequence.current++; }; }, [profile]);
  useEffect(() => registerUnsavedDiscardHandler(() => {
    setAdoptionDirty(false); setMovementDirty(false); setQuantity(""); setAmount(""); setReason("");
    setRowId(""); setItemDisplay([]); setUnit(""); setLedger(""); setColumnTarget(null); setAdoptionReason(""); setPreview(null);
    operationRequest.current = null; adoptionRequest.current = null;
  }), []);
  useEffect(() => { setReceiptId(""); setStockTargetId(""); setHistoricalId(""); setCutoff(""); void loadPosition(poolId); }, [poolId]);

  function locationLabel(location: InventoryLocation): string {
    if (location.kind === InventoryLocationKind.Unlocated) return tr("inventory-unlocated");
    if (location.kind === InventoryLocationKind.InTransit) return `${tr("inventory-in-transit")} #${location.dispatch_event_id}`;
    const table = workspace?.item_tables.find(table => table.id === location.record?.table_id);
    return `${table?.name ?? tr("inventory-location")} #${location.record?.row_id ?? ""}`;
  }

  function retryKey(ref: { current: { input: string; key: string } | null }, input: unknown) {
    const text = JSON.stringify(input);
    if (ref.current?.input !== text) ref.current = { input: text, key: crypto.randomUUID() };
    return ref.current.key;
  }
  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (error) { if (alive.current) setError(translateError(error)); }
    finally { if (alive.current) setBusy(false); }
  }
  async function open(table: InventoryTable) {
    if (!await confirmDiscardUnsavedChanges() || !alive.current) return;
    if (useWorkspace.getState().openRecordBuffer(table.profile_name, table.name)) navigate("/record?view=grid");
  }
  async function editBinding(binding: InventoryBinding) {
    if (!await confirmDiscardUnsavedChanges() || !alive.current) return;
    setEditingBinding(binding);
  }
  async function openSource(record: InventorySourceRecord) {
    if (!await confirmDiscardUnsavedChanges() || !alive.current) return;
    if (useWorkspace.getState().openExactRecord(record.table.profile_name, record.table.name, record.row_id)) navigate("/record?view=form");
  }
  async function createPool() {
    const input: InventoryPoolRequest = {
      column_target: columnTarget,
      profile_name: profile, request_key: "", item: { table_id: tableId, row_id: rowId }, unit, ledger_name: columnTarget ? "" : ledger,
      existing_quantity: existingQuantity, reason: adoptionReason, quantity_type: quantityType,
    };
    input.request_key = retryKey(adoptionRequest, input);
    const result = await inventoryValuationApi.inventoryCreatePool(input);
    if (!alive.current) return;
    setPoolId(result.id); setMessage(tr("inventory-pool-created"));
    setAdoptionDirty(false);
    adoptionRequest.current = null;
    await load();
  }
  async function makePreview() {
    if (!pool || !workspace) return;
    const time: InventoryTime = { kind: precision, value: effective };
    const portion: InventoryCostPortion = { quantity, total: { amount, currency: pool.currency }, finality,
      estimate_reason: finality === InventoryFinality.Provisional ? reason : "", estimated_on: finality === InventoryFinality.Provisional ? estimatedOn : "" };
    const opening = kind === InventoryEntryKind.Opening;
    const entry: InventoryEntry | null = kind === "cost" ? null : {
      original_event_id: "", destination: null, replaces_event_id: "",
      location: stockTarget?.location ?? null,
      kind, effective: time, sequence, quantity: hasCost ? "" : quantity, portions: hasCost ? [portion] : [],
      acquisition_time: opening ? time : null, acquisition_sequence: opening ? sequence : "", opening_mode: opening ? stockTarget?.opening_mode ?? pool.opening_mode : 0,
      external_identity: externalIdentity, accounting_date: accountingDate,
    };
    const input: InventoryRequest = {
      profile_name: profile, request_key: "", kind: kind === "cost" ? InventoryOperationKind.AcceptCosts : opening ? InventoryOperationKind.Opening : InventoryOperationKind.Movements,
      reason, pools: [{ corrections: [], pool_id: pool.id, entries: entry ? [entry] : [], costs: kind === "cost" ? [{
        receipt_event_id: receiptId, previous_revision_id: selectedReceipt?.accepted_cost_revision_id ?? "", portions: [portion], reason,
        mode: selectedReceipt?.kind === InventoryMovementKind.Opening ? InventoryCorrectionMode.CorrectOpening : InventoryCorrectionMode.RestateHistory,
      }] : [] }],
      accounting: workspace.accounting_enabled ? { adjustment_date: adjustmentDate, adjustment_reason: adjustmentReason, opening: opening ? openingAccounting : InventoryOpeningAccounting.Unspecified } : null,
    };
    input.request_key = retryKey(operationRequest, input);
    const result = await inventoryValuationApi.inventoryPreview(input);
    if (alive.current) { setPreview(result); await load(); }
  }
  async function applyPreview() {
    if (!preview) return;
    const result = await inventoryValuationApi.inventoryApply(profile, preview.operation_id, preview.fingerprint);
    if (!alive.current) return;
    setPreview({ ...preview, state: InventoryOperationState.Applied });
    setMessage(tr("inventory-applied", { id: result.operation_id }));
    setMovementDirty(false);
    operationRequest.current = null;
    await load(); await loadPosition(poolId);
  }
  async function cancelPreview() {
    if (!preview) return;
    await inventoryValuationApi.inventoryCancel(profile, preview.operation_id, cancelReason);
    if (!alive.current) return;
    setPreview(null); operationRequest.current = null; await load();
  }

  return <div className="space-y-5" data-dirty={adoptionDirty || movementDirty ? "true" : undefined}>
    <PageHeaderRow><Button variant="outline" disabled={busy} onClick={() => void perform(async () => { await inventoryValuationApi.inventoryRefresh(profile); await load(); await loadPosition(poolId, historicalId, cutoff); })}>{tr("inventory-refresh")}</Button></PageHeaderRow>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {message && <p role="status">{message}</p>}
    {!workspace && <p role="status">{tr("msg-loading")}</p>}
    {workspace && <>
      {workspace.refresh_state !== InventoryRefreshState.Current && <p role="status">{tr("inventory-refresh-needed")}</p>}
      {workspace.warnings.map((warning, index) => <div role="alert" key={index} className="rounded-lg border p-4 max-sm:p-3"><p>{translateSystemMessage(warning.problem)}</p><p>{translateSystemMessage(warning.correction)}</p>{warning.records.map((target, targetIndex) => {
        const label = tr(target.role === InventoryWarningTargetRole.FailedDocument ? "inventory-warning-failed-document" : target.role === InventoryWarningTargetRole.QuantityRecord ? "inventory-warning-quantity-record" : target.role === InventoryWarningTargetRole.Configuration ? "inventory-warning-configuration" : "inventory-warning-evidence");
        const record = target.record;
        return <div key={targetIndex}>{record && target.availability === InventoryWarningTargetAvailability.Available
          ? <Button variant="link" className="h-auto p-0" onClick={() => openSource(record)}>{label}: {record.table.profile_name} / {record.table.name} #{record.row_id}</Button>
          : <p>{label}: {tr(target.availability === InventoryWarningTargetAvailability.Deleted ? (target.role === InventoryWarningTargetRole.Configuration ? "inventory-warning-configuration-deleted" : "inventory-warning-deleted") : target.availability === InventoryWarningTargetAvailability.Inaccessible ? "inventory-warning-inaccessible" : target.availability === InventoryWarningTargetAvailability.NoRecord ? "inventory-warning-no-record" : "inventory-warning-unavailable")}</p>}</div>;
      })}</div>)}
      <section className="space-y-2 rounded-lg border p-4 max-sm:p-3">
        <h2 className="font-semibold">{tr("inventory-configuration")}</h2>
        <div className="flex flex-wrap gap-2">{workspace.configuration_tables.map(table => <Button key={table.id} variant="outline" onClick={() => void open(table)}>{tr(table.name === "stock_settings" ? "inventory-settings" : table.name === "stock_inputs" ? "inventory-bindings" : "inventory-accounting-rules")}</Button>)}</div>
        {!workspace.configured && <p>{tr("inventory-configure-first")}</p>}
        {workspace.cutover && <p>{workspace.currency} · {tr("inventory-cutover")}: {formatTemporal(workspace.cutover.value)}</p>}
      </section>
      {workspace.configured && <>
        <section className="space-y-3 rounded-lg border p-4 max-sm:p-3">
          <div className="flex items-center justify-between gap-2 max-sm:flex-wrap"><h2 className="flex items-center gap-1.5 font-semibold">{tr("inventory-document-workflows")}<Hint id="inventory-document-workflow-help" /></h2><Button disabled={locked || editingBinding !== null} variant="outline" onClick={() => void editBinding(newInventoryBinding())}>{tr("inventory-add-workflow")}</Button></div>
          {workspace.bindings.map(binding => <div key={binding.id} className="flex items-center justify-between gap-3 max-sm:flex-wrap max-sm:gap-2">
            <span>{binding.name} · {tr(inventoryDocumentLabels[binding.effect])} · {tr(binding.enabled ? "inventory-workflow-enabled" : "inventory-workflow-disabled")}</span>
            <Button disabled={locked || editingBinding !== null} variant="outline" onClick={() => void editBinding(binding)}>{tr("inventory-edit-workflow")}</Button>
          </div>)}
          {editingBinding && <InventoryBindingEditor key={`${editingBinding.id}:${editingBinding.revision}`} profile={profile} initial={editingBinding} tables={workspace.document_tables} precision={precision} onSaved={() => { setEditingBinding(null); void load(); }} onCancel={() => setEditingBinding(null)} />}
        </section>
        <details className="rounded-lg border p-4 max-sm:p-3"><summary className="cursor-pointer font-semibold"><span className="inline-flex items-center gap-1.5">{tr("inventory-add-item")}<Hint id="inventory-adoption-help" /></span></summary>
          <fieldset disabled={locked} className="grid gap-3 md:grid-cols-2" onChangeCapture={() => setAdoptionDirty(true)}>
            <Field title={tr("inventory-item-table")}><select className={selectClass} value={tableId} onChange={event => { setTableId(event.target.value); setRowId(""); setItemDisplay([]); }}><option value="">—</option>{workspace.item_tables.map(table => <option key={table.id} value={table.id}>{table.profile_name} / {table.name}</option>)}</select></Field>
            {itemTable && <Field title={tr("inventory-item")}><RecordLinkInput key={itemTable.id} profile={itemTable.profile_name} targetTable={itemTable.name} displayColumns={noDisplayColumns} selected={!!rowId} selectedDisplay={itemFormatting.label({ row_display_values: itemDisplay }, rowId, itemTable.name)} onSelect={(id, values) => { if (locked) return; setRowId(id); setItemDisplay(values); setAdoptionDirty(true); }} onClearSelection={() => { if (locked) return; setRowId(""); setItemDisplay([]); setAdoptionDirty(true); }} /></Field>}
            <Field title={tr("inventory-unit")}><Input value={unit} onChange={event => setUnit(event.target.value)} /></Field>
            <InventoryQuantityTargetPicker profile={profile} tables={workspace.document_tables} value={columnTarget} onChange={value => { setColumnTarget(value); setAdoptionDirty(true); }} />
            {!columnTarget && <Field title={tr("inventory-quantity-type")}><select className={selectClass} value={quantityType} onChange={event => setQuantityType(Number(event.target.value) as InventoryQuantityType)}><option value={InventoryQuantityType.Decimal}>{tr("inventory-decimal")}</option><option value={InventoryQuantityType.Integer}>{tr("inventory-integer")}</option></select></Field>}
            {!columnTarget && <Field title={tr("inventory-ledger")}><Input value={ledger} onChange={event => setLedger(event.target.value)} /></Field>}
            <Field title={tr("inventory-existing-quantity")}><Input value={existingQuantity} onChange={event => setExistingQuantity(event.target.value)} inputMode="decimal" /></Field>
            <Field title={tr("inventory-reason")}><Input value={adoptionReason} onChange={event => setAdoptionReason(event.target.value)} /></Field>
            <Button disabled={!rowId || !tableId || !unit || (columnTarget ? !columnTarget.record.row_id || !columnTarget.column_id : !ledger.trim()) || !adoptionReason} onClick={() => void perform(createPool)}>{tr("inventory-add-item")}</Button>
          </fieldset>
        </details>
        <section className="space-y-3 rounded-lg border p-4 max-sm:p-3">
          <Field title={<span className="inline-flex items-center gap-1.5">{tr("inventory-item")}{pool && <Hint id="inventory-pool-help" />}</span>}><select className={selectClass} disabled={locked} value={poolId} onChange={event => { const id = event.target.value; void confirmDiscardUnsavedChanges().then(discard => { if (discard && alive.current) setPoolId(id); }); }}><option value="">—</option>{workspace.pools.map(pool => <option key={pool.id} value={pool.id}>{pool.item_table_name} #{pool.item.row_id} · {pool.unit}</option>)}</select></Field>
          {pool && <>
            {!pool.calculation_id && <p>{tr("inventory-no-valuation", { quantity: pool.adopted_quantity, unit: pool.unit })}</p>}
            <fieldset disabled={locked} className="grid gap-3 md:grid-cols-3" onChangeCapture={() => setMovementDirty(true)}>
              <Field title={<span className="inline-flex items-center gap-1.5">{tr("inventory-operation")}{kind === InventoryEntryKind.Opening && <Hint id="inventory-aggregate-opening" />}</span>}><select className={selectClass} value={kind} onChange={event => setKind(event.target.value === "cost" ? "cost" : Number(event.target.value) as InventoryEntryKind)}>
                <option value="cost">{tr("inventory-finalize")}</option>
              </select></Field>
              {kind !== "cost" && <Field title={tr("inventory-location")}><select className={selectClass} value={stockTarget?.id ?? ""} onChange={event => setStockTargetId(event.target.value)}>{pool.locations.map(target => <option key={target.id} value={target.id}>{locationLabel(target.location)}</option>)}</select></Field>}
              {kind !== "cost" && <><Field title={tr("inventory-effective")}><TemporalInput kind={precision} value={effective} onChange={setEffective} /></Field><Field title={tr("inventory-sequence")}><Input value={sequence} onChange={event => setSequence(event.target.value)} inputMode="numeric" /></Field></>}
              {kind === "cost" && <Field title={tr("inventory-original-receipt")}><select className={selectClass} value={receiptId} onChange={event => setReceiptId(event.target.value)}><option value="">—</option>{position?.movements.filter(row => row.kind === InventoryMovementKind.Receipt || row.kind === InventoryMovementKind.Opening).map(row => <option key={row.event_id} value={row.event_id}>#{row.event_id} · {formatTemporal(row.effective.value)}</option>)}</select></Field>}
              <Field title={<span className="inline-flex items-center gap-1.5">{tr("inventory-quantity")} ({pool.unit}){kind === "cost" && <Hint id="inventory-correction-help" />}</span>}><Input value={quantity} onChange={event => setQuantity(event.target.value)} inputMode="decimal" /></Field>
              {hasCost && <><Field title={`${tr("inventory-total-cost")} (${pool.currency})`}><Input value={amount} onChange={event => setAmount(event.target.value)} inputMode="decimal" /></Field><Field title={tr("inventory-finality")}><select className={selectClass} value={finality} onChange={event => setFinality(Number(event.target.value) as InventoryFinality)}><option value={InventoryFinality.Final}>{tr("inventory-final")}</option><option value={InventoryFinality.Provisional}>{tr("inventory-provisional")}</option></select></Field>{finality === InventoryFinality.Provisional && <Field title={tr("inventory-estimated-on")}><Input type="date" value={estimatedOn} onChange={event => setEstimatedOn(event.target.value)} /></Field>}</>}
              <Field title={tr("inventory-reason")}><Input value={reason} onChange={event => setReason(event.target.value)} /></Field>
              {kind !== "cost" && <Field title={tr("inventory-external-reference")}><Input value={externalIdentity} onChange={event => setExternalIdentity(event.target.value)} /></Field>}
              {workspace.accounting_enabled && <>
                {precision === InventoryTimeKind.Instant && kind !== "cost" && <Field title={tr("inventory-accounting-date")}><Input type="date" value={accountingDate} onChange={event => setAccountingDate(event.target.value)} /></Field>}
                {kind === InventoryEntryKind.Opening && <Field title={tr("inventory-opening-accounting")}><select className={selectClass} value={openingAccounting} onChange={event => setOpeningAccounting(Number(event.target.value) as InventoryOpeningAccounting)}><option value={InventoryOpeningAccounting.Unspecified}>—</option><option value={InventoryOpeningAccounting.Post}>{tr("inventory-post-opening")}</option><option value={InventoryOpeningAccounting.ReconcileExisting}>{tr("inventory-existing-opening")}</option></select></Field>}
                <Field title={tr("inventory-adjustment-date")}><Input type="date" value={adjustmentDate} onChange={event => setAdjustmentDate(event.target.value)} /></Field>
                <Field title={tr("inventory-adjustment-reason")}><Input value={adjustmentReason} onChange={event => setAdjustmentReason(event.target.value)} /></Field>
              </>}
            </fieldset>
            {!preview && <Button disabled={busy || !quantity || !reason || (hasCost && !amount) || (kind === "cost" && !receiptId)} onClick={() => void perform(makePreview)}>{tr("inventory-preview")}</Button>}
          </>}
        </section>
        {preview && <section className="space-y-3 rounded-lg border p-4 max-sm:p-3" aria-live="polite">
          <h2 className="font-semibold">{tr("inventory-review")} #{preview.operation_id}</h2><p>{preview.reason}</p>
          {preview.pools.map(change => <div key={change.pool_id} className="space-y-2">
            <p>{tr("inventory-item")}: #{change.pool_id}</p>
            <p>{tr("inventory-remaining")}: <Amount value={change.before} /> → <Amount value={change.after} /></p>
            {change.physical_before.map(stock => <p key={`before:${inventoryLocationKey(stock.location)}`}>{tr("inventory-before")}: {locationLabel(stock.location)} · {stock.quantity}</p>)}
            {change.physical_after.map(stock => <p key={`after:${inventoryLocationKey(stock.location)}`}>{tr("inventory-after")}: {locationLabel(stock.location)} · {stock.quantity}</p>)}
            {change.corrections.map(correction => <div key={correction.event_id}><p>#{correction.event_id} · {correction.after ? tr("inventory-corrected") : tr("inventory-movement-cancelled")} · {correction.reason}</p>
              <p>{tr("inventory-before")}: <MovementDetails value={correction.before} locationLabel={locationLabel} /></p>
              <p>{tr("inventory-after")}: <MovementDetails value={correction.after} locationLabel={locationLabel} /></p>
            </div>)}
            {change.events.map(event => <p key={event.event_id}>#{event.event_id} · {tr(inventoryMovementLabels[event.kind])} · {formatTemporal(event.effective.value)} · {event.physical.map(value => `${locationLabel(value.location)}: ${value.quantity}`).join(", ")}</p>)}
            {change.movements.map(movement => <div key={movement.event_id}><p>#{movement.event_id}: <Amount value={movement.before} /> → <Amount value={movement.after} /> ({movement.carrying_delta}){movement.allocations_changed && ` · ${tr("inventory-allocation-changed")}`}</p><Evidence value={movement.evidence} onOpen={record => void openSource(record)} /></div>)}
            {change.accounting.map(effect => <p key={effect.obligation_id}>{tr("inventory-accounting")}: #{effect.event_id} · {effect.carrying_delta} {effect.currency} · {tr(effect.state === InventoryAccountingState.Pending ? "inventory-pending" : effect.state === InventoryAccountingState.NoMonetaryEffect ? "inventory-no-monetary-effect" : "inventory-to-post")} {effect.posting_date && formatTemporal(effect.posting_date)}</p>)}
          </div>)}
          {preview.state === InventoryOperationState.Ready ? <>
            <Button disabled={busy} onClick={() => void perform(applyPreview)}>{tr("inventory-accept-apply")}</Button>
            <Field title={tr("inventory-cancel-reason")}><Input disabled={busy} value={cancelReason} onChange={event => setCancelReason(event.target.value)} /></Field>
            <Button variant="outline" disabled={busy || !cancelReason.trim()} onClick={() => void perform(cancelPreview)}>{tr("inventory-cancel-preview")}</Button>
          </> : <Button variant="outline" disabled={busy} onClick={() => { setPreview(null); operationRequest.current = null; }}>{tr("inventory-new-operation")}</Button>}
        </section>}
        {!!workspace.operations.length && <details className="rounded-lg border p-4 max-sm:p-3"><summary>{tr("inventory-recent-operations")}</summary><div className="mt-2 flex flex-wrap gap-2">{workspace.operations.map(operation => <Button key={operation.operation_id} variant="outline" disabled={locked} className="max-sm:h-auto max-sm:max-w-full max-sm:whitespace-normal max-sm:text-left" onClick={() => void perform(async () => { const result = await inventoryValuationApi.inventoryOperation(profile, operation.operation_id); if (alive.current) setPreview(result); })}>#{operation.operation_id} · {operation.reason} · {tr(operation.state === InventoryOperationState.Ready ? "inventory-pending" : operation.state === InventoryOperationState.Applied ? "inventory-posted" : "inventory-cancelled")}</Button>)}</div></details>}
        {pool && <InventoryLocationSetup key={pool.id} profile={profile} pool={pool} tables={workspace.item_tables} documents={workspace.document_tables} disabled={locked} onBusy={setLocationBusy} onSaved={() => { void load(); }} />}
        {pool && <section className="space-y-3 rounded-lg border p-4 max-sm:p-3">
          <h2 className="font-semibold">{tr("inventory-position")}</h2>
          <div className="grid gap-3 md:grid-cols-3"><Field title={tr("inventory-recorded-calculation")}><Input disabled={busy} value={historicalId} onChange={event => setHistoricalId(event.target.value)} inputMode="numeric" /></Field><Field title={tr("inventory-as-of")}><TemporalInput kind={precision} value={cutoff} onChange={setCutoff} disabled={busy} /></Field><Button disabled={busy} onClick={() => void perform(() => loadPosition(poolId, historicalId, cutoff))}>{tr("inventory-load-history")}</Button></div>
          {position && <>
            {position.refresh_state !== InventoryRefreshState.Current && <p role="alert">{tr("inventory-result-incomplete")}</p>}
            <p>{tr("inventory-calculation")}: {position.calculation_id || "—"} · {tr("inventory-remaining")}: <Amount value={position.remaining} /></p>
            {position.physical.map(location => <p key={inventoryLocationKey(location.location)}>{locationLabel(location.location)}: {location.quantity} {pool.unit}</p>)}
            <h3 className="font-medium">{tr("inventory-layers")}</h3>
            {position.layers.map(layer => <div key={`${layer.incoming_event_id}:${layer.portion}`} className="rounded border p-2">
              <p>#{layer.receipt_event_id} / {layer.portion} · {layer.quantity} {pool.unit} · <Amount value={layer.amounts} /> · {formatTemporal(layer.available_from.value)}</p>
              <Evidence value={movementById.get(layer.receipt_event_id)?.evidence} onOpen={record => void openSource(record)} compact />
              {layer.incoming_event_id !== layer.receipt_event_id && <><p>{tr("inventory-restored-by")}</p><Evidence value={movementById.get(layer.incoming_event_id)?.evidence} onOpen={record => void openSource(record)} compact /></>}
            </div>)}
            {!!position.corrections.length && <details className="rounded border p-3"><summary>{tr("inventory-correction-history")}</summary>{position.corrections.map((correction, index) => <div key={`${correction.operation_id}:${correction.event_id}:${index}`} className="py-2">
              <p>#{correction.event_id} · {correction.reason} · {correction.after ? tr("inventory-corrected") : tr("inventory-movement-cancelled")}</p>
              <p>{tr("inventory-before")}: <MovementDetails value={correction.before} locationLabel={locationLabel} /></p>
              <p>{tr("inventory-after")}: <MovementDetails value={correction.after} locationLabel={locationLabel} /></p>
            </div>)}</details>}
            <h3 className="flex items-center gap-1.5 font-medium">{tr("inventory-movements")}<Hint id="inventory-correct-in-erp" /></h3>
            {position.movements.map(movement => <details key={movement.event_id} className="rounded border p-2">
              <summary>#{movement.event_id} · {tr(inventoryMovementLabels[movement.kind])} · {formatTemporal(movement.effective.value)} / {movement.sequence} · <Amount value={movement.effect} /></summary>
              <Evidence value={movement.evidence} onOpen={record => void openSource(record)} />
              {movement.accepted_cost_revision_id && <p>{tr("inventory-accepted-cost-revision")}: #{movement.accepted_cost_revision_id} · {movement.cost_revision_reason}</p>}
              {movement.physical.map(quantity => <p key={inventoryLocationKey(quantity.location)}>{locationLabel(quantity.location)}: {quantity.quantity} {pool.unit}</p>)}
              {movement.allocations.map((allocation, index) => <div key={index} className="mt-2 border-l pl-3"><p>#{allocation.receipt_event_id} / {allocation.portion}: {allocation.quantity} {pool.unit} · <Amount value={allocation.amounts} /></p>
                <Evidence value={movementById.get(allocation.receipt_event_id)?.evidence} onOpen={record => void openSource(record)} compact />
                {allocation.incoming_event_id !== allocation.receipt_event_id && <><p>{tr("inventory-restored-by")}</p><Evidence value={movementById.get(allocation.incoming_event_id)?.evidence} onOpen={record => void openSource(record)} compact /></>}
              </div>)}
            </details>)}
          </>}
        </section>}
      </>}
    </>}
  </div>;
}
