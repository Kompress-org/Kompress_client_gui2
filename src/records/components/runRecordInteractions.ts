import { translate as tr } from "@/i18n";
import { interactionsApi } from "@/interactions/api";
import type { TableInteractionRule, TriggeredWarning } from "@/interactions/types";
import { interactionColumnsFor, interactionValuesFor, type MoneyCurrency } from "@/records/lib/interactionColumns";
import type { FieldDefinition } from "@/records/lib/state";
import { requestInteractionDialog } from "@/shared/utils/confirmService";
import { confirmWarnings, type ConfirmWarningsResult } from "./confirmWarnings";

export type RunRecordInteractionsParams = {
  rules: TableInteractionRule[];
  tableName: string;
  isNewRow: boolean;
  fields: readonly FieldDefinition[];
  moneyCurrencies: Record<string, MoneyCurrency>;
  valueOf: (dataKey: string) => string;
  baselineOf?: (dataKey: string) => string;
  rowLabel?: string | null;
};

async function promptSaveWarning(warning: TriggeredWarning, rowLabel: string | null): Promise<boolean> {
  const choice = await requestInteractionDialog({
    title: warning.title,
    description: rowLabel ?? undefined,
    body: warning.body,
    tone: warning.tone,
    buttons: [
      { id: "cancel", label: tr("common-cancel"), variant: "outline" },
      { id: "proceed", label: tr("interactions-default-proceed-label"), variant: warning.tone === "danger" ? "destructive" : "default" },
    ],
  });
  return choice === "proceed";
}

/** Evaluates a table's save-warning rules and asks the user to confirm any that triggered. */
export async function runRecordInteractions(params: RunRecordInteractionsParams): Promise<ConfirmWarningsResult> {
  const { fields, moneyCurrencies, valueOf, baselineOf } = params;
  const warnings = await interactionsApi.evaluateTableWarnings({
    rules: params.rules,
    tableName: params.tableName,
    isNewRow: params.isNewRow,
    columns: interactionColumnsFor(fields, moneyCurrencies, valueOf),
    values: interactionValuesFor(fields, valueOf),
    originalValues: !params.isNewRow && baselineOf ? interactionValuesFor(fields, baselineOf) : {},
  });
  return confirmWarnings(warnings, promptSaveWarning, params.rowLabel ?? null);
}
