import { translate as tr, translateError } from "@/i18n";
import type { ConfigIssue, SettingsResponse } from "./config";

/** Problems that change which keys the app uses. */
export function isKeyIssue(issue: ConfigIssue): boolean {
  return issue.path === null || issue.path === "editor.keybinding_mode";
}

export function configIssueLine(issue: ConfigIssue): string {
  return issue.path === null ? tr("config-issue-whole-file") : `${issue.path} = ${issue.value ?? ""}`;
}

export function configIssueText(issue: ConfigIssue): string {
  const outcome = issue.fallback === null
    ? tr("config-issue-no-fallback")
    : ["", "default", "defaults"].includes(issue.fallback)
      ? tr("config-issue-uses-default")
      : tr("config-issue-uses", { value: issue.fallback });
  return `${translateError(issue.message)} ${outcome}`;
}

/** Every config problem the app worked around, settings and keys alike. */
export function configProblemCount(settings: SettingsResponse): number {
  return settings.issues.length + settings.commands.issues.length + settings.keybindings.issues.length;
}
