import { invoke } from "@/shared/api/transport";
import type {
  InventoryApplied, InventoryLocationRequest, InventoryPool, InventoryPoolRequest,
  InventoryPosition, InventoryPreview, InventoryRequest, InventoryTime, InventoryWorkspace,
} from "@/modules/inventory_valuation/inventory";

export const inventoryValuationApi = {
  inventoryWorkspace: (profileName: string) => invoke<InventoryWorkspace>("inventory_workspace", { payload: { profile_name: profileName } }),
  inventoryRefresh: (profileName: string) => invoke<InventoryWorkspace>("inventory_refresh", { payload: { profile_name: profileName } }),
  inventoryCreatePool: (payload: InventoryPoolRequest) => invoke<InventoryPool>("inventory_create_pool", { payload }),
  inventoryAdoptLocation: (payload: InventoryLocationRequest) => invoke<InventoryPool>("inventory_adopt_location", { payload }),
  inventoryPreview: (payload: InventoryRequest) => invoke<InventoryPreview>("inventory_preview", { payload }),
  inventoryOperation: (profileName: string, operationId: string) =>
    invoke<InventoryPreview>("inventory_get_operation", { payload: { profile_name: profileName, operation_id: operationId } }),
  inventoryApply: (profileName: string, operationId: string, fingerprint: string) =>
    invoke<InventoryApplied>("inventory_apply", { payload: { profile_name: profileName, operation_id: operationId, fingerprint } }),
  inventoryCancel: (profileName: string, operationId: string, reason: string) =>
    invoke<Record<string, never>>("inventory_cancel", { payload: { profile_name: profileName, operation_id: operationId, reason } }),
  inventoryPosition: (profileName: string, poolId: string, calculationId = "", cutoff: InventoryTime | null = null) =>
    invoke<InventoryPosition>("inventory_position", { payload: { profile_name: profileName, pool_id: poolId, calculation_id: calculationId, cutoff } }),
};
