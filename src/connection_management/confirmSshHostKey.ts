import { translate as tr } from "@/i18n";
import { requestInteractionDialog } from "@/shared/utils/confirmService";
import type { SshHostKeyMismatch } from "./errors";

export async function confirmSshHostKey(
  endpoint: string, mismatch: SshHostKeyMismatch, aboveConnectionLock = false,
) {
  const choice = await requestInteractionDialog({
    title: tr("conn-err-ssh-host-key-title"),
    tone: "danger",
    aboveConnectionLock,
    description: tr("conn-ssh-replace-warning"),
    body: [
      `${tr("conn-ssh-host")} · ${mismatch.hostPort}\n${endpoint}`,
      tr("conn-ssh-expected-key", { value: mismatch.expected }),
      tr("conn-ssh-actual-key", { value: mismatch.actual }),
    ].join("\n\n"),
    buttons: [
      { id: "cancel", label: tr("common-cancel"), variant: "outline" },
      { id: "trust", label: tr("conn-ssh-trust-host-key"), variant: "destructive" },
    ],
  });
  return choice === "trust";
}
