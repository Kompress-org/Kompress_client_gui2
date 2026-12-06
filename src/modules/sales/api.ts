import { invoke } from "@/shared/api/transport";
import { parseSetup } from "./contracts";

export const salesApi = {
  salesSetup: (profile_name: string) => invoke("sales_setup", { payload: { profile_name } }).then(parseSetup),
};
