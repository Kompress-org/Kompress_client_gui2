import { currentGeneration, isSwitching } from "@/connection_management/context";
import { translate as tr, translateError } from "@/i18n";
import { showErrorDialog } from "@/shared/utils/errorDialog";
import { requestConfirm } from "@/shared/utils/confirmService";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { confirmLeaveWorkspace, discardWorkspaceChanges, hasUnsavedWorkspaceChanges, waitForSavingBuffers } from "@/shared/utils/unsaved";
import { useWorkspace } from "@/workspace/store";
import { authApi } from "./api";
import { useAuth } from "./store";
import { hasUnsavedCodes, reviewSignOut, signOutDescription } from "./two_factor/recoveryCopies";

export function useSignOut() {
  const codes = useAuth(state => state.enrollmentCodes);
  const guard = useActionGuard(codes);
  return (leave: () => void) => guard(async active => {
    const generation = currentGeneration();
    const current = () => active() && !isSwitching() && currentGeneration() === generation && useAuth.getState().enrollmentCodes === codes;
    if (hasUnsavedCodes(codes) && !waitForSavingBuffers()) return;
    const approved = await reviewSignOut(codes, current, hasUnsavedWorkspaceChanges, confirmLeaveWorkspace, dirty => requestConfirm({
      title: tr("lock-discard-title"),
      description: signOutDescription(codes, dirty ? tr("sign-out-discard-work") : "", count => tr("recovery-close-detail", { count })),
      confirmLabel: tr("nav-sign-out"), destructive: true,
    }));
    if (!approved || !current() || !waitForSavingBuffers()) return;
    try {
      await authApi.logout();
    } catch (cause) {
      showErrorDialog(translateError(cause), tr("msg-error"));
      return;
    }
    discardWorkspaceChanges();
    useAuth.getState().clear();
    useWorkspace.getState().clearRecordBuffers();
    leave();
  });
}
