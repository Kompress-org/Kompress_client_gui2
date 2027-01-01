import { invoke } from "@/shared/api/transport";
import type {
  EvaluateWarningsRequest,
  InteractionColumn,
  SetTableInteractionsPayload,
  TableInteractionRule,
  TableInteractionsPayload,
  TriggeredWarning,
} from "./types";

export const interactionsApi = {
  getTableInteractions: (profileName: string, tableName: string) =>
    invoke<TableInteractionsPayload>("get_table_interactions", { profileName, tableName }),
  setTableInteractions: (
    profileName: string,
    tableName: string,
    rules: TableInteractionRule[],
    expectedTableRevision: string,
  ) =>
    invoke<SetTableInteractionsPayload>("set_table_interactions", {
      profileName,
      tableName,
      rules,
      expectedTableRevision,
    }),
  evaluateTableWarnings: (request: EvaluateWarningsRequest) =>
    invoke<TriggeredWarning[]>("evaluate_table_warnings", { ...request }),
  validateTableInteractionRules: (
    tableName: string,
    rules: TableInteractionRule[],
    columns: InteractionColumn[],
  ) =>
    invoke<null>("validate_table_interaction_rules", { tableName, rules, columns }),
};
