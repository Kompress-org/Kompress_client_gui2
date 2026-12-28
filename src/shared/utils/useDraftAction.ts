import { useCallback, type DependencyList } from "react";
import { runGuardedAction, type ActionReview } from "./guardedAction.ts";
import { useActionGuard } from "./useActionGuard.ts";

/** A draft can need a dialog, an existing unsaved-work check, or no review at all. */
export function useDraftAction(dependencies: DependencyList) {
  const guard = useActionGuard(...dependencies);
  return useCallback(async (review: ActionReview, action: () => void | Promise<void>) => {
    let applied = false;
    await guard(async current => {
      applied = await runGuardedAction(current, review, () => action());
    });
    return applied;
  }, [guard]);
}
