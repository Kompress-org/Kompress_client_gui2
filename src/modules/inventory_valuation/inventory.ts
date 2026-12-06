import type { Money } from "@/shared/utils/money";
export type InventoryColumnTarget = { record: { table_id: string; row_id: string }; column_id: string };
export enum InventoryTimeKind { Date = 1, Instant = 2 }
export enum InventoryOpeningMode { CreateQuantity = 1, AttachExisting = 2 }
export enum InventoryQuantityType { Integer = 1, Decimal = 2 }
export enum InventoryOperationKind { Movements = 1, Opening = 2, AcceptCosts = 3, CorrectMovements = 4 }
export enum InventoryEntryKind { Receipt = 1, Opening = 2, Delivery = 3, Scrap = 4, CustomerReturn = 5, SupplierReturn = 6, Transfer = 7, Dispatch = 8, Arrival = 9, StockCount = 10 }
export enum InventoryFinality { Provisional = 1, Final = 2 }
export enum InventoryOperationState { Ready = 1, Applied = 2, Cancelled = 3 }
export enum InventoryAccountingState { Pending = 1, Posted = 2, NoMonetaryEffect = 3 }
export enum InventoryOpeningAccounting { Unspecified = 0, Post = 1, ReconcileExisting = 2 }
export enum InventoryCorrectionMode { RestateHistory = 1, CorrectOpening = 2 }
export enum InventoryMovementKind { Receipt = 1, Opening = 2, Delivery = 3, Scrap = 4, CustomerReturn = 5, SupplierReturn = 6, Transfer = 7, Dispatch = 8, Arrival = 9, StockCount = 10, ValueAdjustment = 11 }
export type InventoryTime = { kind: InventoryTimeKind; value: string };
export type InventoryTable = { id: string; profile_name: string; name: string };
export enum InventoryLocationKind { Unlocated = 1, Site = 2, InTransit = 3 }
export type InventoryLocation = { kind: InventoryLocationKind; record: { table_id: string; row_id: string } | null; dispatch_event_id: string };
export type InventoryStockTarget = { id: string; location: InventoryLocation; table_name: string; opening_mode: InventoryOpeningMode; adopted_quantity: string; quantity_type: InventoryQuantityType };
export type InventoryLocationRequest = {
  column_target: InventoryColumnTarget | null;
  profile_name: string; request_key: string; pool_id: string; location: { table_id: string; row_id: string };
  ledger_name: string; existing_quantity: string; quantity_type: InventoryQuantityType; reason: string;
};
export function inventoryLocationKey(location: InventoryLocation): string {
  return `${location.kind}:${location.record?.table_id ?? ""}:${location.record?.row_id ?? ""}:${location.dispatch_event_id}`;
}
export type InventoryPool = {
  id: string; item: { table_id: string; row_id: string }; item_table_name: string;
  unit: string; currency: string; generation: string; calculation_id: string;
  ledger_name: string; opening_mode: InventoryOpeningMode; adopted_quantity: string;
  quantity_type: InventoryQuantityType;
  locations: InventoryStockTarget[];
};
export enum InventoryRefreshState { Unspecified = 0, Current = 1, Stale = 2, Incomplete = 3 }
export enum InventoryWarningTargetRole { FailedDocument = 1, QuantityRecord = 2, SupportingEvidence = 3, Configuration = 4 }
export enum InventoryWarningTargetAvailability { Available = 1, Deleted = 2, Unavailable = 3, Inaccessible = 4, NoRecord = 5 }
export type InventoryWarningTarget = { role: InventoryWarningTargetRole; availability: InventoryWarningTargetAvailability; record: InventorySourceRecord | null };
export type InventoryWorkspace = {
  refresh_state: InventoryRefreshState; warnings: { problem: string; correction: string; records: InventoryWarningTarget[] }[];
  configuration_tables: InventoryTable[]; item_tables: InventoryTable[]; pools: InventoryPool[];
  currency: string; cutover: InventoryTime | null; accounting_enabled: boolean; sales_enabled: boolean; configured: boolean;
  operations: { operation_id: string; state: InventoryOperationState; reason: string }[];
  document_tables: InventoryDocumentTable[]; bindings: InventoryBinding[];
};

export enum InventoryFieldKind { Text = 1, Integer = 2, Decimal = 3, Money = 4, Date = 5, Instant = 6, Boolean = 7, Link = 8 }
export enum InventoryDocumentEffect { Receipt = 1, Delivery = 2, Scrap = 3, CustomerReturn = 4, SupplierReturn = 5, Transfer = 6, Dispatch = 7, Arrival = 8, StockCount = 9, AcquisitionInvoice = 10, SalesInvoice = 11, SalesCredit = 12, NoInventoryEffect = 13, Opening = 14 }
export enum InventoryDocumentTrigger { PostingFlag = 1, RowWrite = 2, QuantityContribution = 3 }
export enum InventoryCostBasis { LineTotal = 1, UnitCost = 2 }
export enum InventoryOwnership { Profile = 1, Flag = 2 }
export type InventoryDocumentField = { id: string; name: string; kind: InventoryFieldKind; linked_table_id: string; currency: string; boolean_ledger: boolean; quantity_ledger: boolean };
export type InventoryDocumentTable = { table: InventoryTable; fields: InventoryDocumentField[] };
export type InventoryBinding = {
  id: string; revision: string; name: string; source_table_id: string; header_table_id: string; header_link_column_id: string;
  item_column_id: string; quantity_column_id: string; date_column_id: string; location_column_id: string; destination_column_id: string;
  amount_column_id: string; original_column_id: string; posting_column_id: string; ownership_column_id: string;
  effect: InventoryDocumentEffect; trigger: InventoryDocumentTrigger; cost_basis: InventoryCostBasis; ownership: InventoryOwnership;
  base_unit: string; input_unit: string; unit_numerator: string; unit_denominator: string; enabled: boolean;
  provisional_column_id: string; estimate_reason_column_id: string; estimate_date_column_id: string; accounting_date_column_id: string;
};
export const INVENTORY_BINDINGS = "stock_inputs";
const effectValues: Record<InventoryDocumentEffect, string> = {
  [InventoryDocumentEffect.Receipt]: "receipt", [InventoryDocumentEffect.Delivery]: "delivery", [InventoryDocumentEffect.Scrap]: "scrap",
  [InventoryDocumentEffect.CustomerReturn]: "customer_return", [InventoryDocumentEffect.SupplierReturn]: "supplier_return",
  [InventoryDocumentEffect.Transfer]: "transfer", [InventoryDocumentEffect.Dispatch]: "dispatch", [InventoryDocumentEffect.Arrival]: "arrival",
  [InventoryDocumentEffect.StockCount]: "stock_count", [InventoryDocumentEffect.AcquisitionInvoice]: "acquisition_invoice",
  [InventoryDocumentEffect.SalesInvoice]: "sales_invoice", [InventoryDocumentEffect.SalesCredit]: "sales_credit",
  [InventoryDocumentEffect.NoInventoryEffect]: "no_inventory_effect", [InventoryDocumentEffect.Opening]: "opening",
};
const triggerValues: Record<InventoryDocumentTrigger, string> = {
  [InventoryDocumentTrigger.PostingFlag]: "boolean_transition", [InventoryDocumentTrigger.RowWrite]: "row_write", [InventoryDocumentTrigger.QuantityContribution]: "quantity_contribution",
};
const costBasisValues: Record<InventoryCostBasis, string> = { [InventoryCostBasis.LineTotal]: "line_total", [InventoryCostBasis.UnitCost]: "unit_cost" };
const ownershipValues: Record<InventoryOwnership, string> = { [InventoryOwnership.Profile]: "profile_owned", [InventoryOwnership.Flag]: "require_owned_flag" };
/** The `stock_inputs` record for a workflow; empty mappings save as cleared columns. */
export function inventoryBindingRecord(binding: InventoryBinding): Record<string, string> {
  return {
    name: binding.name, source_table_id: binding.source_table_id, header_table_id: binding.header_table_id, header_link_column_id: binding.header_link_column_id,
    item_column_id: binding.item_column_id, quantity_column_id: binding.quantity_column_id, date_column_id: binding.date_column_id,
    location_column_id: binding.location_column_id, destination_column_id: binding.destination_column_id, amount_column_id: binding.amount_column_id,
    original_column_id: binding.original_column_id, posting_column_id: binding.posting_column_id, ownership_column_id: binding.ownership_column_id,
    provisional_column_id: binding.provisional_column_id, estimate_reason_column_id: binding.estimate_reason_column_id,
    estimate_date_column_id: binding.estimate_date_column_id, accounting_date_column_id: binding.accounting_date_column_id,
    effect: effectValues[binding.effect], posting_trigger: triggerValues[binding.trigger],
    amount_semantics: costBasisValues[binding.cost_basis], ownership: ownershipValues[binding.ownership],
    base_unit: binding.base_unit, input_unit: binding.input_unit, unit_numerator: binding.unit_numerator, unit_denominator: binding.unit_denominator,
    enabled: binding.enabled ? "true" : "false",
  };
}
export type InventoryAmounts = { acquisition: string; carrying: string; currency: string; provisional: boolean };
export type InventorySourceRecord = { table: InventoryTable; row_id: string; accepted_revision: string };
export type InventoryMovementEvidence = {
  line: InventorySourceRecord | null; header: InventorySourceRecord | null;
  operation_id: string; reason: string; external_reference: string;
};
export type InventoryAllocation = { incoming_event_id: string; receipt_event_id: string; portion: number; quantity: string; amounts: InventoryAmounts };
export type InventoryMovement = {
  event_id: string; kind: InventoryMovementKind; effective: InventoryTime; sequence: string;
  effect: InventoryAmounts | null; allocations: InventoryAllocation[]; accepted_cost_revision_id: string;
  physical: { location: InventoryLocation; quantity: string }[];
  evidence: InventoryMovementEvidence | null; cost_revision_reason: string; entry: InventoryEntry | null;
};
export type InventoryPosition = {
  refresh_state: InventoryRefreshState;
  pool: InventoryPool; calculation_id: string; remaining: InventoryAmounts | null;
  physical: { location: InventoryLocation; quantity: string }[];
  layers: { incoming_event_id: string; receipt_event_id: string; portion: number; quantity: string; amounts: InventoryAmounts; available_from: InventoryTime }[];
  movements: InventoryMovement[]; corrections: InventoryMovementRevision[];
};
export type InventoryPreview = {
  operation_id: string; fingerprint: string; state: InventoryOperationState; reason: string;
  pools: {
    pool_id: string; pool: InventoryPool | null; calculation_id: string; before: InventoryAmounts; after: InventoryAmounts;
    movements: { event_id: string; before: InventoryAmounts | null; after: InventoryAmounts | null; carrying_delta: string; allocations_changed: boolean; evidence: InventoryMovementEvidence | null }[];
    events: InventoryMovement[]; corrections: InventoryMovementRevision[];
    physical_before: { location: InventoryLocation; quantity: string }[]; physical_after: { location: InventoryLocation; quantity: string }[];
    accounting: { event_id: string; obligation_id: string; carrying_delta: string; posting_delta: string; currency: string; state: InventoryAccountingState; business_date: string; posting_date: string }[];
  }[];
};
export type InventoryCostPortion = { quantity: string; total: Money; finality: InventoryFinality; estimate_reason: string; estimated_on: string };
export type InventoryEntry = {
  location: InventoryLocation | null;
  kind: InventoryEntryKind; effective: InventoryTime; sequence: string; quantity: string; portions: InventoryCostPortion[];
  acquisition_time: InventoryTime | null; acquisition_sequence: string; opening_mode: InventoryOpeningMode | 0;
  external_identity: string; accounting_date: string; original_event_id: string; destination: InventoryLocation | null; replaces_event_id: string;
};
export type InventoryCostCorrection = { receipt_event_id: string; previous_revision_id: string; portions: InventoryCostPortion[]; reason: string; mode: InventoryCorrectionMode };
export type InventoryRequest = {
  profile_name: string; request_key: string; kind: InventoryOperationKind; reason: string;
  pools: { pool_id: string; entries: InventoryEntry[]; costs: InventoryCostCorrection[]; corrections: InventoryMovementCorrection[] }[];
  accounting: { adjustment_date: string; adjustment_reason: string; opening: InventoryOpeningAccounting } | null;
};
export type InventoryPoolRequest = {
  column_target: InventoryColumnTarget | null;
  profile_name: string; request_key: string; item: { table_id: string; row_id: string }; unit: string;
  ledger_name: string; existing_quantity: string; reason: string;
  quantity_type: InventoryQuantityType;
};
export type InventoryApplied = { operation_id: string; pools: { pool_id: string; calculation_id: string; generation: string }[] };

export const inventoryMovementLabels: Record<InventoryMovementKind, string> = {
  [InventoryMovementKind.Receipt]: "inventory-receipt", [InventoryMovementKind.Opening]: "inventory-opening",
  [InventoryMovementKind.Delivery]: "inventory-delivery", [InventoryMovementKind.Scrap]: "inventory-scrap",
  [InventoryMovementKind.CustomerReturn]: "inventory-customer-return", [InventoryMovementKind.SupplierReturn]: "inventory-supplier-return",
  [InventoryMovementKind.Transfer]: "inventory-transfer", [InventoryMovementKind.Dispatch]: "inventory-dispatch",
  [InventoryMovementKind.Arrival]: "inventory-arrival", [InventoryMovementKind.StockCount]: "inventory-count", [InventoryMovementKind.ValueAdjustment]: "inventory-value-adjustment",
};

export enum InventoryMovementCorrectionAction { Replace = 1, Void = 2 }
export type InventoryMovementCorrection = { event_id: string; expected_calculation_id: string; action: InventoryMovementCorrectionAction; replacement: InventoryEntry | null };
export type InventoryMovementRevision = { event_id: string; operation_id: string; calculation_id: string; reason: string; before: InventoryEntry | null; after: InventoryEntry | null };
