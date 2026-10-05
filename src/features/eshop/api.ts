export type Field = { name: string; kind: number; nullable: boolean; required_on_create: boolean; writable: boolean; reference: string };
export type Resource = { name: string; fields: Field[]; keys: string[]; create: boolean; delete: boolean };
export type FieldBinding = { field: string; column_id: string; conversion: number };
export type Binding = { resource: string; table_id: string; revision: string; fields: FieldBinding[] };
export type Column = { id: string; name: string; field_type: string; currency: string; linked_table_id: string };
export type Table = { id: string; name: string; columns: Column[] };
export type ConflictField = { name: string; erp: string; shop: string; erp_empty: boolean; shop_empty: boolean };
export type Conflict = { id: string; resource: string; shop_key: string; table_id: string; row_id: string; explanation: string; shop_revision: string; fields: ConflictField[] };
/** Resolution values, as in `Resolution` of eshop.proto. */
export const Resolution = { UseErp: 1, UseShop: 2 } as const;
export type LinkedRecord = { resource: string; shop_key: string; table_id: string; row_id: string; shop_revision: string; label: string; status: string; shipment_state: string };
export type Rejection = { resource: string; table_id: string; row_id: string; explanation: string };
export type Workspace = { enabled: boolean; endpoint: string; credential_configured: boolean; instance_id: string; cursor: string; revision: string;
  resources: Resource[]; bindings: Binding[]; tables: Table[]; conflicts: Conflict[]; records: LinkedRecord[];
  pending: number; last_error: string; next_retry_at: string; rejections: Rejection[] };
/** Background sending states, as in `SyncState` of eshop.proto. */
export const SyncState = { Sent: 1, Retrying: 2, Waiting: 3, Attention: 4 } as const;
export type SyncStatus = { profile_name: string; state: number; pending: number; sent: number; attention: number; next_retry_at: string; message: string };
export type SyncResult = { received: number; published: number; has_more: boolean; workspace: Workspace };
export function eshopApi(invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>) {
  return {
    eshopWorkspace: (profile_name: string) => invoke<Workspace>("eshop_get_workspace", { payload: { profile_name } }),
    eshopConnect: (profile_name: string, endpoint: string, token: string, expected_revision: string) => invoke<Workspace>("eshop_connect", { payload: { profile_name, endpoint, token, expected_revision } }),
    eshopSaveBinding: (profile_name: string, binding: Binding) => invoke<Workspace>("eshop_save_binding", { payload: { profile_name, binding } }),
    eshopCreateTables: (profile_name: string) => invoke<Workspace>("eshop_create_tables", { payload: { profile_name } }),
    eshopSynchronize: (profile_name: string) => invoke<SyncResult>("eshop_synchronize", { payload: { profile_name } }),
    eshopRefreshTable: (profile_name: string, table_name: string) => invoke<{ bound: boolean; received: number }>("eshop_refresh_table", { payload: { profile_name, table_name } }),
    eshopWatchSync: (profile_name: string) => invoke<void>("eshop_watch_sync", { payload: { profile_name } }),
    eshopPublish: (profile_name: string, resource: string, row_ids: string[]) => invoke<SyncResult>("eshop_publish", { payload: { profile_name, resource, row_ids } }),
    /** Decide the whole record, or with `fields` each listed field on its own. */
    eshopResolve: (profile_name: string, conflict: Conflict, resolution: 1 | 2, fields: { name: string; resolution: 1 | 2 }[] = []) =>
      invoke<SyncResult>("eshop_resolve", { payload: { profile_name, conflict_id: conflict.id, expected_shop_revision: conflict.shop_revision, resolution, fields } }),
    eshopUploadImage: (profile_name: string, data: number[]) => invoke<{ filename: string; url: string }>("eshop_upload_image", { payload: { profile_name, data } }),
    eshopOrderAction: (profile_name: string, shop_key: string, expected_revision: string, operation: number, request_id: string) => invoke<SyncResult>("eshop_order_action", { payload: { profile_name, shop_key, expected_revision, operation, request_id } }),
  };
}
