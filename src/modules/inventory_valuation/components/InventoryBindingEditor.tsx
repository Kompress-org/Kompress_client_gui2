import { requireRowRevision } from "@/records/lib/rowRevision";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { recordsApi } from "@/records/api";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { Input } from "@/shared/ui/input";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { clearedInventorySettings } from "../mappingReset";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import {
  InventoryCostBasis, InventoryDocumentEffect as Effect, InventoryDocumentTrigger as Trigger,
  InventoryFieldKind as Kind, InventoryOwnership, InventoryTimeKind, INVENTORY_BINDINGS, inventoryBindingRecord,
  type InventoryBinding, type InventoryDocumentField, type InventoryDocumentTable,
} from "@/modules/inventory_valuation/inventory";

export function newInventoryBinding(): InventoryBinding {
  return {
    id: "", revision: "", name: "", source_table_id: "", header_table_id: "", header_link_column_id: "",
    item_column_id: "", quantity_column_id: "", date_column_id: "", location_column_id: "", destination_column_id: "",
    amount_column_id: "", original_column_id: "", posting_column_id: "", ownership_column_id: "",
    effect: Effect.Receipt, trigger: Trigger.QuantityContribution, cost_basis: InventoryCostBasis.LineTotal, ownership: InventoryOwnership.Profile,
    base_unit: "", input_unit: "", unit_numerator: "1", unit_denominator: "1", enabled: true,
    provisional_column_id: "", estimate_reason_column_id: "", estimate_date_column_id: "", accounting_date_column_id: "",
  };
}

export const inventoryDocumentLabels: Record<Effect, string> = {
  [Effect.Opening]: "inventory-opening", [Effect.Receipt]: "inventory-receipt", [Effect.Delivery]: "inventory-delivery", [Effect.Scrap]: "inventory-scrap",
  [Effect.CustomerReturn]: "inventory-customer-return", [Effect.SupplierReturn]: "inventory-supplier-return",
  [Effect.Transfer]: "inventory-transfer", [Effect.Dispatch]: "inventory-dispatch", [Effect.Arrival]: "inventory-arrival",
  [Effect.StockCount]: "inventory-count",
};

type Option = { value: string; label: string };
function Select({ title, value, options, onChange, required = false }: { title: ReactNode; value: string; options: Option[]; onChange: (value: string) => void; required?: boolean }) {
  return <label className="grid gap-1 text-sm"><span>{title}</span><select className="h-9 rounded-md border border-input bg-background px-2" required={required} value={value} onChange={event => onChange(event.target.value)}>
    <option value="">—</option>{value && !options.some(option => option.value === value) && <option value={value}>{tr("inventory-field-unavailable")}</option>}
    {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select></label>;
}

export function InventoryBindingEditor({ profile, initial, tables, precision, onSaved, onCancel }: {
  profile: string; initial: InventoryBinding; tables: InventoryDocumentTable[]; precision: InventoryTimeKind;
  onSaved: () => void; onCancel: () => void;
}) {
  useTranslation();
  const [draft, setDraft] = useState(initial);
  const [provisional, setProvisional] = useState(!!initial.provisional_column_id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const alive = useRef(true);
  const saving = useRef(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial) || provisional !== !!initial.provisional_column_id;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => registerUnsavedDiscardHandler(() => { setDraft(initial); setProvisional(!!initial.provisional_column_id); }), [initial]);
  const update = (patch: Partial<InventoryBinding>) => setDraft(current => ({ ...current, ...patch }));
  const guard = useDraftAction([profile, initial, draft, provisional, busy]);
  function resetMappings(changed: keyof InventoryBinding | null, patch: Partial<InventoryBinding>, nextProvisional = provisional) {
    if (busy || saving.current || (changed && draft[changed] === patch[changed])) return;
    const count = clearedInventorySettings(draft, patch, newInventoryBinding(), changed);
    void guard(count ? {
      title: tr("inventory-confirm-reset", { name: draft.name || tr("inventory-document-workflow") }),
      description: tr("inventory-reset-warning", { count }),
      confirmLabel: tr("inventory-reset-mappings"), destructive: true,
    } : null, () => {
      setProvisional(nextProvisional);
      update(patch);
    });
  }
  const documentTables = tables.filter(table => table.table.profile_name === profile);
  const source = documentTables.find(table => table.table.id === draft.source_table_id);
  const header = documentTables.find(table => table.table.id === draft.header_table_id);
  const receipt = draft.effect === Effect.Receipt || draft.effect === Effect.Opening;
  const count = draft.effect === Effect.StockCount;
  const original = [Effect.CustomerReturn, Effect.SupplierReturn, Effect.Arrival].includes(draft.effect);
  const transfer = [Effect.Transfer, Effect.Dispatch].includes(draft.effect);
  const fields = (owners: (InventoryDocumentTable | undefined)[], kinds: Kind[], filter: (field: InventoryDocumentField) => boolean = () => true): Option[] => owners.flatMap(owner => owner?.fields
    .filter(field => kinds.includes(field.kind) && filter(field))
    .map(field => ({ value: field.id, label: `${owner.table.name} · ${field.name}${field.currency ? ` (${field.currency})` : ""}` })) ?? []);
  const sourceFields = (kinds: Kind[]) => fields([source], kinds);
  const allFields = (kinds: Kind[]) => fields([source, header], kinds);
  const mapped = (key: keyof InventoryBinding, label: string, options: Option[], required = false) => <Select title={tr(label)} value={String(draft[key])} options={options} required={required} onChange={value => update({ [key]: value })} />;
  async function save() {
    if (saving.current) return;
    saving.current = true; setBusy(true); setError("");
    const data = inventoryBindingRecord(draft);
    try {
      if (draft.id) await recordsApi.updateRecord(profile, INVENTORY_BINDINGS, draft.id, data, requireRowRevision(draft.revision));
      else await recordsApi.createRecord(profile, INVENTORY_BINDINGS, data);
      if (alive.current) onSaved();
    }
    catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { saving.current = false; if (alive.current) setBusy(false); }
  }
  return <form className="space-y-3 rounded-lg border p-4 max-sm:p-3" data-dirty={dirty ? "true" : undefined} onSubmit={event => { event.preventDefault(); void save(); }}>
    <h3 className="flex items-center gap-1.5 font-semibold">{tr("inventory-document-workflow")}<Hint id={["inventory-document-workflow-help", draft.effect === Effect.Opening && "inventory-opening-document-help"]} /></h3>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    <fieldset disabled={busy} className="grid gap-3 md:grid-cols-2">
      <label className="grid gap-1 text-sm">{tr("inventory-workflow-name")}<Input required maxLength={200} value={draft.name} onChange={event => update({ name: event.target.value })} /></label>
      <Select title={tr("inventory-operation")} value={String(draft.effect)} required options={[Effect.Opening, Effect.Receipt, Effect.Delivery, Effect.Scrap, Effect.CustomerReturn, Effect.SupplierReturn, Effect.Transfer, Effect.Dispatch, Effect.Arrival, Effect.StockCount].map(effect => ({ value: String(effect), label: tr(inventoryDocumentLabels[effect]) }))} onChange={value => {
        resetMappings("effect", { effect: Number(value) as Effect, trigger: Number(value) === Effect.Opening ? Trigger.RowWrite : draft.trigger, amount_column_id: "", original_column_id: "", destination_column_id: "", provisional_column_id: "", estimate_reason_column_id: "", estimate_date_column_id: "" }, false);
      }} />
      <Select title={tr("inventory-source-table")} value={draft.source_table_id} required options={documentTables.map(table => ({ value: table.table.id, label: table.table.name }))} onChange={source_table_id => {
        const blank = newInventoryBinding();
        resetMappings("source_table_id", { ...blank, id: draft.id, revision: draft.revision, name: draft.name, effect: draft.effect, trigger: draft.effect === Effect.Opening ? Trigger.RowWrite : blank.trigger, enabled: draft.enabled, source_table_id }, false);
      }} />
      <Select title={tr("inventory-header-table")} value={draft.header_table_id} options={documentTables.filter(table => table.table.id !== draft.source_table_id).map(table => ({ value: table.table.id, label: table.table.name }))} onChange={header_table_id => resetMappings("header_table_id", { header_table_id, header_link_column_id: "", date_column_id: "", posting_column_id: "", location_column_id: "", destination_column_id: "", ownership_column_id: "", accounting_date_column_id: "", provisional_column_id: "", estimate_reason_column_id: "", estimate_date_column_id: "" })} />
      {header && mapped("header_link_column_id", "inventory-header-link", fields([source], [Kind.Link], field => field.linked_table_id === header.table.id), true)}
      {mapped("item_column_id", "inventory-item-link", sourceFields([Kind.Link]), true)}
      {mapped("quantity_column_id", count ? "inventory-counted-quantity-field" : "inventory-quantity-field", sourceFields([Kind.Integer, Kind.Decimal]), true)}
      {mapped("date_column_id", draft.effect === Effect.Opening ? "inventory-acquisition-date-field" : "inventory-business-date-field", allFields([precision === InventoryTimeKind.Date ? Kind.Date : Kind.Instant]), true)}
      <Select title={tr("inventory-trigger")} value={String(draft.trigger)} options={[
        { value: String(Trigger.QuantityContribution), label: tr("inventory-trigger-contribution") },
        { value: String(Trigger.RowWrite), label: tr("inventory-trigger-row") },
        { value: String(Trigger.PostingFlag), label: tr("inventory-posting-flag") },
      ]} onChange={value => resetMappings("trigger", { trigger: Number(value) as Trigger, posting_column_id: "" })} />
      {draft.trigger === Trigger.PostingFlag && mapped("posting_column_id", "inventory-posting-flag", fields([header ?? source], [Kind.Boolean]), true)}
      {mapped("location_column_id", "inventory-location-field", allFields([Kind.Link]), transfer)}
      {transfer && mapped("destination_column_id", "inventory-destination-field", allFields([Kind.Link]), true)}
      {original && mapped("original_column_id", "inventory-original-line-field", sourceFields([Kind.Link]), true)}
      {(receipt || count) && <>
        {mapped("amount_column_id", count ? "inventory-surplus-cost-field" : "inventory-cost-field", sourceFields([Kind.Money]), true)}
        <Select title={count ? <span className="inline-flex items-center gap-1.5">{tr("inventory-cost-basis")}<Hint id="inventory-count-mapping-help" /></span> : tr("inventory-cost-basis")} value={String(draft.cost_basis)} required options={[{ value: String(InventoryCostBasis.LineTotal), label: tr("inventory-line-total") }, { value: String(InventoryCostBasis.UnitCost), label: tr("inventory-input-unit-cost") }]} onChange={value => update({ cost_basis: Number(value) as InventoryCostBasis })} />
      </>}
      {receipt && <>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={provisional} onChange={event => {
          if (event.target.checked) setProvisional(true);
          else resetMappings(null, { provisional_column_id: "", estimate_reason_column_id: "", estimate_date_column_id: "" }, false);
        }} />{tr("inventory-provisional-mapping")}</label>
        {provisional && <>
          {mapped("provisional_column_id", "inventory-provisional-flag", allFields([Kind.Boolean]), true)}
          {mapped("estimate_reason_column_id", "inventory-estimate-reason-field", allFields([Kind.Text]), true)}
          {mapped("estimate_date_column_id", "inventory-estimate-date-field", allFields([Kind.Date]), true)}
        </>}
      </>}
      {mapped("accounting_date_column_id", "inventory-accounting-date-field", allFields([Kind.Date]))}
      <Select title={tr("inventory-stock-ownership")} value={String(draft.ownership)} required options={[{ value: String(InventoryOwnership.Profile), label: tr("inventory-profile-owned") }, { value: String(InventoryOwnership.Flag), label: tr("inventory-owned-flag") }]} onChange={value => resetMappings("ownership", { ownership: Number(value) as InventoryOwnership, ownership_column_id: "" })} />
      {draft.ownership === InventoryOwnership.Flag && mapped("ownership_column_id", "inventory-owned-flag", allFields([Kind.Boolean]), true)}
      <label className="grid gap-1 text-sm">{tr("inventory-unit")}<Input required value={draft.base_unit} onChange={event => update({ base_unit: event.target.value })} /></label>
      <label className="grid gap-1 text-sm"><span className="flex items-center gap-1.5">{tr("inventory-document-unit")}<Hint id="inventory-unit-conversion-help" /></span><Input required value={draft.input_unit} onChange={event => update({ input_unit: event.target.value })} /></label>
      <label className="grid gap-1 text-sm">{tr("inventory-unit-numerator")}<Input required inputMode="decimal" value={draft.unit_numerator} onChange={event => update({ unit_numerator: event.target.value })} /></label>
      <label className="grid gap-1 text-sm">{tr("inventory-unit-denominator")}<Input required inputMode="decimal" value={draft.unit_denominator} onChange={event => update({ unit_denominator: event.target.value })} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} onChange={event => update({ enabled: event.target.checked })} />{tr("inventory-enable-workflow")}</label>
      <div className="flex gap-2"><Button type="submit">{tr("inventory-save-workflow")}</Button><Button type="button" variant="outline" onClick={() => void guard(() => confirmUnsavedChanges(dirty), onCancel)}>{tr("common-cancel")}</Button></div>
    </fieldset>
  </form>;
}
