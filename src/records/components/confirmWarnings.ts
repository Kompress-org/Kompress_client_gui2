import type { TriggeredWarning } from "../../interactions/types";

export type WarningPromptFn = (warning: TriggeredWarning, rowLabel: string | null) => Promise<boolean>;

export type ConfirmWarningsResult =
  | { status: "proceed" }
  | { status: "cancel"; focusColumn: string | null };

/**
 * Prompts the user for each triggered save warning in order. Stops on the
 * first cancellation and returns that warning's optional focus column.
 */
export async function confirmWarnings(
  warnings: readonly TriggeredWarning[],
  promptFn: WarningPromptFn,
  rowLabel: string | null = null,
): Promise<ConfirmWarningsResult> {
  for (const warning of warnings) {
    const confirmed = await promptFn(warning, rowLabel);
    if (!confirmed) {
      return { status: "cancel", focusColumn: warning.focus_column ?? null };
    }
  }
  return { status: "proceed" };
}
