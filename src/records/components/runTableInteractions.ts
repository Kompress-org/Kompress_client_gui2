import type {
  FieldValueUpdate,
  InteractionColumn,
  InteractionStepOutcome,
  InteractionStepRequest,
  InteractionTriggerEvent,
  PendingDialogChoice,
  RenderedDialog,
  TableInteractionRule,
} from "@/interactions/types";

export const MAX_INTERACTION_STEPS = 16;

export type InteractionStepFn = (request: InteractionStepRequest) => Promise<InteractionStepOutcome>;
/** Shows a dialog and resolves with the pressed button's id, or null when it was dismissed. */
export type InteractionPromptFn = (dialog: RenderedDialog, rowLabel: string | null) => Promise<string | null>;

export type RunTableInteractionsParams = {
  rules: TableInteractionRule[];
  tableName: string;
  event: InteractionTriggerEvent;
  isNewRow: boolean;
  columns: InteractionColumn[];
  values: Record<string, string>;
  originalValues: Record<string, string>;
  stepFn: InteractionStepFn;
  promptFn: InteractionPromptFn;
  /**
   * Puts filled fields into the form. It may return the form's values after
   * dependent fields were recalculated, which the next step then reads.
   */
  onApplyFields?: (updates: FieldValueUpdate[], values: Record<string, string>) =>
    | Record<string, string>
    | void
    | Promise<Record<string, string> | void>;
  /** Names the row the dialogs are about, such as a grid row. */
  rowLabel?: string | null;
  /** The message of the block returned when the rules do not settle. */
  loopMessage?: string;
  maxSteps?: number;
};

export type RunTableInteractionsResult =
  | { status: "proceed"; values: Record<string, string> }
  | { status: "cancel"; focusColumn: string | null; values: Record<string, string> }
  | { status: "stay_on_form"; values: Record<string, string> }
  | { status: "block"; message: string; values: Record<string, string> };

function outcomeRule(outcome: InteractionStepOutcome): string | null {
  return outcome.kind === "proceed" ? null : outcome.rule_name;
}

/**
 * Steps a save or delete through the table's interaction rules, showing
 * dialogs and filling fields as they say, until the rules let it go on or
 * stop it.
 */
export async function runTableInteractions(params: RunTableInteractionsParams): Promise<RunTableInteractionsResult> {
  const { stepFn, promptFn, onApplyFields } = params;
  let values = { ...params.values };
  const completedRules: string[] = [];
  const choices: Record<string, string> = {};
  let pendingChoice: PendingDialogChoice | null = null;
  const maxSteps = params.maxSteps ?? MAX_INTERACTION_STEPS;

  const complete = (ruleName: string) => {
    if (!completedRules.includes(ruleName)) completedRules.push(ruleName);
  };

  for (let step = 0; step < maxSteps; step += 1) {
    const outcome = await stepFn({
      rules: params.rules,
      tableName: params.tableName,
      event: params.event,
      isNewRow: params.isNewRow,
      columns: params.columns,
      values: { ...values },
      originalValues: params.originalValues,
      completedRules: [...completedRules],
      choices: { ...choices },
      pendingChoice,
    });

    // The step settled the pressed button's rule unless it is still about
    // that rule, so it is not checked again in this save.
    if (pendingChoice && outcomeRule(outcome) !== pendingChoice.rule_name) complete(pendingChoice.rule_name);
    pendingChoice = null;

    switch (outcome.kind) {
      case "proceed":
        return { status: "proceed", values };
      case "cancel":
        return { status: "cancel", focusColumn: outcome.focus_column ?? null, values };
      case "block":
        return { status: "block", message: outcome.message, values };
      case "apply_fields": {
        const next = { ...values };
        for (const update of outcome.values) next[update.column] = update.value;
        values = next;
        const recalculated = await onApplyFields?.(outcome.values, { ...values });
        if (recalculated) values = { ...recalculated };
        if (outcome.next === "stay_on_form") return { status: "stay_on_form", values };
        complete(outcome.rule_name);
        break;
      }
      case "show_dialog": {
        const buttonId = await promptFn(outcome.dialog, params.rowLabel ?? null);
        if (buttonId === null) return { status: "cancel", focusColumn: null, values };
        choices[outcome.dialog.id] = buttonId;
        pendingChoice = { rule_name: outcome.rule_name, dialog_id: outcome.dialog.id, button_id: buttonId };
        break;
      }
    }
  }

  return {
    status: "block",
    message: params.loopMessage ?? `Interaction rules did not settle after ${maxSteps} steps.`,
    values,
  };
}
