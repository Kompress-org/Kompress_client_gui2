import { parseSetup } from "./contracts";
export function salesApi(invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>) {
  return {
    salesSetup: (profile_name: string) => invoke("sales_setup", { payload: { profile_name } }).then(parseSetup),
  };
}
