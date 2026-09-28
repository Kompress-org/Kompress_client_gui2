import { parseSale, parseSettings, parseWorkspace, parseChoices, parsePrice, parseDocument, parseAvailability, type Sale, type Settings, type ActionInput } from "./contracts";
export function salesApi(invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>) {
  return {
    salesAvailable: (profile_name: string) => invoke("sales_available", { payload: { profile_name, after_id: "", limit: 1 } }).then(parseAvailability),
    salesWorkspace: (profile_name: string, after_id = "") => invoke("sales_workspace", { payload: { profile_name, after_id, limit: 100 } }).then(parseWorkspace),
    salesSettings: (profile_name: string, settings: Settings) => invoke("sales_save_settings", { payload: { profile_name, settings } }).then(parseSettings),
    salesSaveQuote: (profile_name: string, operation_id: string, quote: Sale) => invoke("sales_save_quote", { payload: { profile_name, operation_id, quote } }).then(parseSale),
    salesAct: (payload: ActionInput) => invoke("sales_act", { payload }).then(parseSale),
    salesGet: (profile_name: string, sale_id: string, revision = "") => invoke("sales_get", { payload: { profile_name, sale_id, revision } }).then(parseSale),
    salesChoices: (profile_name: string, table_id: string, search: string) => invoke("sales_choices", { payload: { profile_name, table_id, search } }).then(parseChoices),
    salesPrice: (profile_name: string, quote: Sale, line_id: string) => invoke("sales_price", { payload: { profile_name, quote, line_id } }).then(parsePrice),
    salesDocument: (profile_name: string, sale_id: string, revision = "") => invoke("sales_document", { payload: { profile_name, sale_id, revision } }).then(parseDocument),
  };
}
