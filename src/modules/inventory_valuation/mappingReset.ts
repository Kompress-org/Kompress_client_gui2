import type { InventoryBinding } from "./inventory";

export function clearedInventorySettings(draft: Partial<InventoryBinding>, patch: Partial<InventoryBinding>,
  defaults: Partial<InventoryBinding>, changed: keyof InventoryBinding | null) {
  return (Object.keys(patch) as (keyof InventoryBinding)[]).filter(key => key !== changed &&
    draft[key] !== patch[key] && draft[key] !== defaults[key]).length;
}
