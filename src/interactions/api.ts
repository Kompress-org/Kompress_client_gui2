import { invoke } from "@/shared/api/transport";
import { requestInteractionDialog } from "@/shared/utils/confirmService";
import type {
  ConditionGroup,
  InteractionColumn,
  InteractionStepOutcome,
  InteractionStepRequest,
  RenderedDialog,
  SetTableInteractionsPayload,
  TableInteractionRule,
  TableInteractionsPayload,
} from "./types";

export const interactionsApi = {
  getTableInteractions: (profileName: string, tableName: string) =>
    invoke<TableInteractionsPayload>("get_table_interactions", { profileName, tableName }),
  setTableInteractions: (profileName: string, tableName: string, rules: TableInteractionRule[], expectedRowVersion: string) =>
    invoke<SetTableInteractionsPayload>("set_table_interactions", { profileName, tableName, rules, expectedRowVersion }),
  stepTableInteractions: (request: InteractionStepRequest) =>
    invoke<InteractionStepOutcome>("step_table_interactions", { ...request }),
  convertConditionToSteel: (tableName: string, condition: ConditionGroup, columns: InteractionColumn[]) =>
    invoke<string>("convert_interaction_condition_to_steel", { tableName, condition, columns }),
  validateTableInteractionRules: (tableName: string, rules: TableInteractionRule[], columns: InteractionColumn[]) =>
    invoke<null>("validate_table_interaction_rules", { tableName, rules, columns }),
};

/** Shows a rule's dialog; `rowLabel` names the grid row it is about. */
export function showInteractionDialog(dialog: RenderedDialog, rowLabel: string | null): Promise<string | null> {
  return requestInteractionDialog({
    title: dialog.title,
    description: rowLabel ?? undefined,
    body: dialog.body,
    tone: dialog.tone,
    buttons: dialog.buttons,
  });
}
