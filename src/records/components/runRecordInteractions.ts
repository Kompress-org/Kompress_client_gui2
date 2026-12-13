import { translate as tr } from "@/i18n";
import { interactionsApi, showInteractionDialog } from "@/interactions/api";
import type { InteractionTriggerEvent, TableInteractionRule } from "@/interactions/types";
import { interactionColumnsFor, interactionValuesFor, type MoneyCurrency } from "@/records/lib/interactionColumns";
import type { FieldDefinition } from "@/records/lib/state";
import {
  runTableInteractions,
  type RunTableInteractionsParams,
  type RunTableInteractionsResult,
} from "./runTableInteractions";

export type RunRecordInteractionsParams = {
  rules: TableInteractionRule[];
  tableName: string;
  event: InteractionTriggerEvent;
  isNewRow: boolean;
  fields: readonly FieldDefinition[];
  moneyCurrencies: Record<string, MoneyCurrency>;
  valueOf: (dataKey: string) => string;
  baselineOf?: (dataKey: string) => string;
  rowLabel?: string | null;
  onApplyFields?: RunTableInteractionsParams["onApplyFields"];
};

/** Runs a table's interaction rules against a form or grid row using the shared dialog and Tauri bridge. */
export function runRecordInteractions(params: RunRecordInteractionsParams): Promise<RunTableInteractionsResult> {
  const { fields, moneyCurrencies, valueOf, baselineOf } = params;
  return runTableInteractions({
    rules: params.rules,
    tableName: params.tableName,
    event: params.event,
    isNewRow: params.isNewRow,
    columns: interactionColumnsFor(fields, moneyCurrencies, valueOf),
    values: interactionValuesFor(fields, valueOf),
    originalValues: !params.isNewRow && baselineOf ? interactionValuesFor(fields, baselineOf) : {},
    rowLabel: params.rowLabel,
    loopMessage: tr("interactions-loop-limit"),
    stepFn: interactionsApi.stepTableInteractions,
    promptFn: showInteractionDialog,
    onApplyFields: params.onApplyFields,
  });
}
