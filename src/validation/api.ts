import { invoke } from "@/shared/api/transport";

export const validationApi = {
  getTableValidation: (profileName: string, tableName: string) => invoke<any>("get_table_validation", { profileName, tableName }),
  updateFieldValidation: (profileName: string, tableName: string, dataKey: string, validation: any) =>
    invoke<any>("update_field_validation", { profileName, tableName, dataKey, validation }),
  upsertRule: (payload: any) => invoke<any>("upsert_rule", { payload }),
  upsertSet: (payload: any) => invoke<any>("upsert_set", { payload }),
  applySet: (payload: any) => invoke<any>("apply_set", { payload }),
  listValidationRules: (profileName: string) => invoke<any>("list_validation_rules", { profileName }),
  listValidationSets: (profileName: string) => invoke<any>("list_validation_sets", { profileName }),
};
