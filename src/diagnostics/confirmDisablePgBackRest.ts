import { translate as tr } from "@/i18n";
import type { ConfirmRequest } from "@/shared/utils/confirmService";

export async function confirmDisablePgBackRest(
  endpoint: string, stanza: string, confirm: (request: ConfirmRequest) => Promise<boolean>, isCurrent: () => boolean,
) {
  return await confirm({
    title: tr("server-pgbackrest-disable-action"),
    description: tr("server-pgbackrest-disable-scope", { endpoint, stanza }),
    confirmLabel: tr("server-pgbackrest-disable-action"),
    destructive: true,
  }) && isCurrent();
}
