// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as proto_common from "../proto/common.ts";

export type AdoptLocationRequestInput = {
  profile_name: string;
  request_key: string;
  pool_id: string;
  location?: RecordReference | null;
  ledger_name: string;
  existing_quantity: string;
  quantity_type: StockQuantityType;
  reason: string;
  column_target?: QuantityColumnTargetInput | null;
};

export type Amounts = {
  acquisition: string;
  carrying: string;
  currency: string;
  provisional: boolean;
};

export type AppliedOperation = {
  operation_id: string;
  pools: AppliedPool[];
};

export type AppliedPool = {
  pool_id: string;
  calculation_id: string;
  generation: string;
};

export type ApplyRequest = {
  profile_name: string;
  operation_id: string;
  fingerprint: string;
};

export type CancelRequest = {
  profile_name: string;
  operation_id: string;
  reason: string;
};

export const CorrectionMode = { Unspecified: 0, RestateHistory: 1, CorrectOpening: 2 } as const;
export type CorrectionMode = (typeof CorrectionMode)[keyof typeof CorrectionMode];

export type CostAllocation = {
  incoming_event_id: string;
  portion: number;
  receipt_event_id: string;
  quantity: string;
  amounts: Amounts | null;
};

export const CostBasis = { Unspecified: 0, LineTotal: 1, UnitCost: 2 } as const;
export type CostBasis = (typeof CostBasis)[keyof typeof CostBasis];

export type CostCorrectionInput = {
  receipt_event_id: string;
  previous_revision_id: string;
  portions: CostPortionInput[];
  reason: string;
  mode: CorrectionMode;
};

export type CostPortion = {
  quantity: string;
  total: proto_common.Money | null;
  finality: Finality;
  estimate_reason: string;
  estimated_on: string;
};

export type CostPortionInput = {
  quantity: string;
  total?: proto_common.Money | null;
  finality: Finality;
  estimate_reason: string;
  estimated_on: string;
};

export type CreatePoolRequestInput = {
  profile_name: string;
  request_key: string;
  item?: RecordReference | null;
  unit: string;
  ledger_name: string;
  existing_quantity: string;
  reason: string;
  quantity_type: StockQuantityType;
  column_target?: QuantityColumnTargetInput | null;
};

export type DocumentBinding = {
  id: string;
  revision: string;
  name: string;
  source_table_id: string;
  header_table_id: string;
  header_link_column_id: string;
  item_column_id: string;
  quantity_column_id: string;
  date_column_id: string;
  location_column_id: string;
  destination_column_id: string;
  amount_column_id: string;
  original_column_id: string;
  posting_column_id: string;
  ownership_column_id: string;
  effect: DocumentEffect;
  trigger: DocumentTrigger;
  cost_basis: CostBasis;
  ownership: StockOwnership;
  base_unit: string;
  input_unit: string;
  unit_numerator: string;
  unit_denominator: string;
  enabled: boolean;
  provisional_column_id: string;
  estimate_reason_column_id: string;
  estimate_date_column_id: string;
  accounting_date_column_id: string;
};

export const DocumentEffect = { Unspecified: 0, Receipt: 1, Delivery: 2, Scrap: 3, CustomerReturn: 4, SupplierReturn: 5, Transfer: 6, Dispatch: 7, Arrival: 8, StockCount: 9, Opening: 14 } as const;
export type DocumentEffect = (typeof DocumentEffect)[keyof typeof DocumentEffect];

export type DocumentField = {
  id: string;
  name: string;
  kind: FieldKind;
  linked_table_id: string;
  currency: string;
  boolean_ledger: boolean;
  quantity_ledger: boolean;
};

export type DocumentTable = {
  table: TableReference | null;
  fields: DocumentField[];
};

export const DocumentTrigger = { Unspecified: 0, PostingFlag: 1, RowWrite: 2, QuantityContribution: 3 } as const;
export type DocumentTrigger = (typeof DocumentTrigger)[keyof typeof DocumentTrigger];

export type EffectiveTime = {
  kind: TimeKind;
  value: string;
};

export type Empty = Record<string, never>;

export type Entry = {
  kind: EntryKind;
  effective: EffectiveTime | null;
  sequence: string;
  quantity: string;
  portions: CostPortion[];
  acquisition_time: EffectiveTime | null;
  acquisition_sequence: string;
  opening_mode: OpeningMode;
  external_identity: string;
  accounting_date: string;
  location: StockLocation | null;
  original_event_id: string;
  destination: StockLocation | null;
  replaces_event_id: string;
};

export const EntryKind = { Unspecified: 0, Receipt: 1, Opening: 2, Delivery: 3, Scrap: 4, CustomerReturn: 5, SupplierReturn: 6, Transfer: 7, Dispatch: 8, Arrival: 9, StockCount: 10 } as const;
export type EntryKind = (typeof EntryKind)[keyof typeof EntryKind];

export const FieldKind = { Unspecified: 0, Text: 1, Integer: 2, Decimal: 3, Money: 4, Date: 5, Instant: 6, Boolean: 7, Link: 8 } as const;
export type FieldKind = (typeof FieldKind)[keyof typeof FieldKind];

export const Finality = { Unspecified: 0, Provisional: 1, Final: 2 } as const;
export type Finality = (typeof Finality)[keyof typeof Finality];

export type Layer = {
  incoming_event_id: string;
  portion: number;
  receipt_event_id: string;
  quantity: string;
  amounts: Amounts | null;
  available_from: EffectiveTime | null;
};

export const LocationKind = { Unspecified: 0, Unlocated: 1, Site: 2, InTransit: 3 } as const;
export type LocationKind = (typeof LocationKind)[keyof typeof LocationKind];

export type Movement = {
  event_id: string;
  kind: MovementKind;
  effective: EffectiveTime | null;
  sequence: string;
  effect: Amounts | null;
  allocations: CostAllocation[];
  accepted_cost_revision_id: string;
  physical: PhysicalQuantity[];
  evidence: MovementEvidence | null;
  cost_revision_reason: string;
  entry: Entry | null;
};

export type MovementEvidence = {
  line: SourceRecord | null;
  header: SourceRecord | null;
  operation_id: string;
  reason: string;
  external_reference: string;
};

export type MovementImpact = {
  event_id: string;
  before: Amounts | null;
  after: Amounts | null;
  carrying_delta: string;
  allocations_changed: boolean;
  evidence: MovementEvidence | null;
};

export const MovementKind = { Unspecified: 0, Receipt: 1, Opening: 2, Delivery: 3, Scrap: 4, CustomerReturn: 5, SupplierReturn: 6, Transfer: 7, Dispatch: 8, Arrival: 9, StockCount: 10, ValueAdjustment: 11 } as const;
export type MovementKind = (typeof MovementKind)[keyof typeof MovementKind];

export type MovementRevision = {
  event_id: string;
  operation_id: string;
  calculation_id: string;
  reason: string;
  before: Entry | null;
  after: Entry | null;
};

export const OpeningMode = { Unspecified: 0, CreateQuantity: 1, AttachExisting: 2 } as const;
export type OpeningMode = (typeof OpeningMode)[keyof typeof OpeningMode];

export const OperationKind = { Unspecified: 0, AcceptCosts: 3 } as const;
export type OperationKind = (typeof OperationKind)[keyof typeof OperationKind];

export type OperationPreview = {
  operation_id: string;
  fingerprint: string;
  state: OperationState;
  reason: string;
  pools: PoolImpact[];
};

export type OperationRequest = {
  profile_name: string;
  operation_id: string;
};

export const OperationState = { Unspecified: 0, Ready: 1, Applied: 2, Cancelled: 3 } as const;
export type OperationState = (typeof OperationState)[keyof typeof OperationState];

export type OperationSummary = {
  operation_id: string;
  state: OperationState;
  reason: string;
};

export type PhysicalQuantity = {
  location: StockLocation | null;
  quantity: string;
};

export type Pool = {
  id: string;
  item: RecordReference | null;
  item_table_name: string;
  unit: string;
  currency: string;
  generation: string;
  calculation_id: string;
  ledger_name: string;
  opening_mode: OpeningMode;
  adopted_quantity: string;
  quantity_type: StockQuantityType;
  locations: StockTarget[];
};

export type PoolChangeInput = {
  pool_id: string;
  costs: CostCorrectionInput[];
};

export type PoolImpact = {
  pool_id: string;
  calculation_id: string;
  before: Amounts | null;
  after: Amounts | null;
  movements: MovementImpact[];
  events: Movement[];
  corrections: MovementRevision[];
  physical_before: PhysicalQuantity[];
  physical_after: PhysicalQuantity[];
  pool: Pool | null;
};

export type Position = {
  pool: Pool | null;
  calculation_id: string;
  remaining: Amounts | null;
  physical: PhysicalQuantity[];
  layers: Layer[];
  movements: Movement[];
  corrections: MovementRevision[];
  refresh_state: RefreshState;
};

export type PositionRequestInput = {
  profile_name: string;
  pool_id: string;
  calculation_id: string;
  cutoff?: EffectiveTime | null;
};

export type PreviewRequestInput = {
  profile_name: string;
  request_key: string;
  kind: OperationKind;
  reason: string;
  pools: PoolChangeInput[];
};

export type QuantityColumnTargetInput = {
  record?: RecordReference | null;
  column_id: string;
};

export type RecordReference = {
  table_id: string;
  row_id: string;
};

export const RefreshState = { Unspecified: 0, Current: 1, Stale: 2, Incomplete: 3 } as const;
export type RefreshState = (typeof RefreshState)[keyof typeof RefreshState];

export type RefreshWarning = {
  problem: string;
  correction: string;
  records: WarningTarget[];
};

export type SourceRecord = {
  table: TableReference | null;
  row_id: string;
  accepted_revision: string;
};

export type StockLocation = {
  kind: LocationKind;
  record: RecordReference | null;
  dispatch_event_id: string;
};

export const StockOwnership = { Unspecified: 0, Profile: 1, Flag: 2 } as const;
export type StockOwnership = (typeof StockOwnership)[keyof typeof StockOwnership];

export const StockQuantityType = { Unspecified: 0, Integer: 1, Decimal: 2 } as const;
export type StockQuantityType = (typeof StockQuantityType)[keyof typeof StockQuantityType];

export type StockTarget = {
  id: string;
  location: StockLocation | null;
  table_name: string;
  opening_mode: OpeningMode;
  adopted_quantity: string;
  quantity_type: StockQuantityType;
};

export type TableReference = {
  id: string;
  profile_name: string;
  name: string;
};

export const TimeKind = { Unspecified: 0, Date: 1, Instant: 2 } as const;
export type TimeKind = (typeof TimeKind)[keyof typeof TimeKind];

export type WarningTarget = {
  role: WarningTargetRole;
  availability: WarningTargetAvailability;
  record: SourceRecord | null;
};

export const WarningTargetAvailability = { Unspecified: 0, Available: 1, Deleted: 2, Unavailable: 3, Inaccessible: 4, NoRecord: 5 } as const;
export type WarningTargetAvailability = (typeof WarningTargetAvailability)[keyof typeof WarningTargetAvailability];

export const WarningTargetRole = { Unspecified: 0, FailedDocument: 1, QuantityRecord: 2, SupportingEvidence: 3, Configuration: 4 } as const;
export type WarningTargetRole = (typeof WarningTargetRole)[keyof typeof WarningTargetRole];

export type Workspace = {
  configuration_tables: TableReference[];
  item_tables: TableReference[];
  pools: Pool[];
  currency: string;
  cutover: EffectiveTime | null;
  accounting_enabled: boolean;
  sales_enabled: boolean;
  configured: boolean;
  operations: OperationSummary[];
  document_tables: DocumentTable[];
  bindings: DocumentBinding[];
  refresh_state: RefreshState;
  warnings: RefreshWarning[];
};

export type WorkspaceRequest = {
  profile_name: string;
};
