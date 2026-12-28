import { translate as uiMessage } from "@/i18n";
import type { ConfirmRequest } from "@/shared/utils/confirmService";

export function authenticatorChange(username: string, count: number, action: "disable" | "replace"): ConfirmRequest {
  const disable = action === "disable";
  const label = uiMessage(disable ? "ui-message-1c91497982ab" : "ui-message-f203d58751e7");
  return {
    title: label,
    description: uiMessage(disable ? "impact-access-disable" : "impact-access-codes", { username, count }),
    confirmLabel: label,
    destructive: true,
  };
}

export function roleAssignment(username: string, currentRole: string | undefined, role: string): ConfirmRequest {
  return {
    title: uiMessage("users-th-change"),
    description: uiMessage("impact-access-role", { username, currentRole: currentRole?.trim() || uiMessage("msg-no-role"), role }),
    confirmLabel: uiMessage("users-th-change"),
    tone: "warning",
  };
}

export function passwordReset(username: string): ConfirmRequest {
  return {
    title: uiMessage("users-th-reset"),
    description: uiMessage("impact-access-password", { username }),
    confirmLabel: uiMessage("users-th-reset"),
    destructive: true,
  };
}
