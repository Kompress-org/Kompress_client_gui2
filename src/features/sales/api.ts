import { parseSetup, parseBinding, type Binding } from "./contracts";
export function salesApi(invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>) {
  return {
    salesSetup: (profile_name: string) => invoke("sales_setup", { payload: { profile_name } }).then(parseSetup),
    salesSaveBinding: (profile_name: string, binding: Binding) => invoke("sales_save_binding", { payload: { profile_name, binding } }).then(parseBinding),
    salesRemoveBinding: (profile_name: string, binding: Binding) => invoke("sales_remove_binding", { payload: { profile_name, table_id: binding.table_id, expected_revision: binding.revision } }).then(parseSetup),
  };
}
