import { useAuth } from "@/auth/store";
import { currentGeneration } from "@/connection_management/context";
import { translate as tr } from "@/i18n";
import { requestConfirm } from "@/shared/utils/confirmService";
import { useWorkspace } from "@/workspace/store";
import { eshopApi, type Workspace } from "./api";
import { runManualSync } from "./manualSync";

export function synchronizeShop(profile: string, active: () => boolean, expected?: Workspace, accept?: (value: Workspace) => void) {
  const generation = currentGeneration();
  return runManualSync({
    api: eshopApi, profile, expected, accept,
    current: () => active() && generation === currentGeneration() && useAuth.getState().authenticated
      && useWorkspace.getState().selectedProfile === profile,
    confirm: (first, pending) => requestConfirm({
      title: tr("eshop-manual-title", { profile }),
      description: [
        first && tr("eshop-manual-first"),
        pending > 0 && tr("eshop-manual-pending", { count: pending }),
      ].filter(Boolean).join(" "),
      confirmLabel: tr("eshop-sync"), tone: "warning",
    }),
  });
}
