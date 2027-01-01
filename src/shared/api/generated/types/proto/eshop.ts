// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type Binding = {
  id: string;
  resource: string;
  table_id: string;
  enabled: boolean;
  field_count: number;
};

export type Column = {
  id: string;
  name: string;
  field_type: string;
  currency: string;
  linked_table_id: string;
};

export type Conflict = {
  id: string;
  resource: string;
  shop_key: string;
  table_id: string;
  row_id: string;
  explanation: string;
  shop_revision: string;
  fields: ConflictField[];
};

export type ConflictField = {
  name: string;
  erp: string;
  shop: string;
  erp_empty: boolean;
  shop_empty: boolean;
};

export type ConnectRequest = {
  profile_name: string;
  endpoint: string;
  token: string;
  expected_revision: string;
  currency: string;
};

export type Field = {
  name: string;
  kind: FieldKind;
  nullable: boolean;
  required_on_create: boolean;
  writable: boolean;
  reference: string;
};

export type FieldChoice = {
  name: string;
  resolution: Resolution;
};

export const FieldKind = { Unspecified: 0, Text: 1, Integer: 2, Boolean: 3, Timestamp: 4 } as const;
export type FieldKind = (typeof FieldKind)[keyof typeof FieldKind];

export type LinkedRecord = {
  resource: string;
  shop_key: string;
  table_id: string;
  row_id: string;
  shop_revision: string;
  label: string;
  status: string;
  shipment_state: string;
};

export type OrderActionRequest = {
  profile_name: string;
  shop_key: string;
  expected_revision: string;
  request_id: string;
  operation: OrderOperation;
};

export const OrderOperation = { Unspecified: 0, MarkPaid: 1, MarkShipped: 2, MarkDelivered: 3, Cancel: 4, Dispatch: 5 } as const;
export type OrderOperation = (typeof OrderOperation)[keyof typeof OrderOperation];

export type PublishRequest = {
  profile_name: string;
  resource: string;
  row_ids: string[];
};

export type RefreshTableRequest = {
  profile_name: string;
  table_name: string;
};

export type RefreshTableResult = {
  bound: boolean;
  received: number;
};

export type Rejection = {
  resource: string;
  table_id: string;
  row_id: string;
  explanation: string;
};

export const Resolution = { Unspecified: 0, UseErp: 1, UseShop: 2 } as const;
export type Resolution = (typeof Resolution)[keyof typeof Resolution];

export type ResolveRequest = {
  profile_name: string;
  conflict_id: string;
  resolution: Resolution;
  expected_shop_revision: string;
  fields: FieldChoice[];
};

export type Resource = {
  name: string;
  fields: Field[];
  keys: string[];
  create: boolean;
  delete: boolean;
};

export type SyncResult = {
  received: number;
  published: number;
  has_more: boolean;
  workspace: Workspace | null;
};

export type Table = {
  id: string;
  name: string;
  columns: Column[];
};

export type UploadImageRequest = {
  profile_name: string;
  data: number[];
};

export type UploadImageResponse = {
  filename: string;
  url: string;
};

export type Workspace = {
  enabled: boolean;
  endpoint: string;
  credential_configured: boolean;
  instance_id: string;
  cursor: string;
  revision: string;
  resources: Resource[];
  bindings: Binding[];
  tables: Table[];
  conflicts: Conflict[];
  records: LinkedRecord[];
  pending: number;
  last_error: string;
  next_retry_at: string;
  rejections: Rejection[];
  currency: string;
};

export type WorkspaceRequest = {
  profile_name: string;
};
