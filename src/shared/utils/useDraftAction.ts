import { useCallback, type DependencyList } from "react";
import { requestConfirm, type ConfirmRequest } from "./confirmService.ts";
import { useActionGuard } from "./useActionGuard.ts";

type Confirmation = ConfirmRequest | (() => Promise<boolean>) | null;

/** A draft can need a dialog, an existing unsaved-work check, or no review at all. */
export function useDraftAction(dependencies: DependencyList) {
  const guard = useActionGuard(...dependencies);
  return useCallback(async (confirmation: Confirmation, action: () => void | Promise<void>) => {
    let applied = false;
    await guard(async current => {
      if (confirmation) {
        const accepted = await (typeof confirmation === "function" ? confirmation() : requestConfirm(confirmation));
        if (!accepted || !current()) return;
      }
      await action();
      applied = true;
    });
    return applied;
  }, [guard]);
}
