import { invoke } from "@/shared/api/transport";

export const historyApi = {
  searchHistory: (profileName: string, tableName: string, query: string) =>
    invoke<any>("search_history", { profileName, tableName, query }),
};
