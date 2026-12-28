import { useCallback } from "react";
import { currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { runGuardedAction, type ActionReview } from "./guardedAction";
import { useActionGuard } from "./useActionGuard";

/** Keep one action guard through preflight, confirmation and the write.
 * A connection switch can invalidate the target even before React rerenders. */
export function useGuardedAction(...dependencies: unknown[]) {
  const generation = currentGeneration();
  const guard = useActionGuard(generation, ...dependencies);

  return useCallback(async (review: ActionReview, action: (isCurrent: () => boolean) => unknown) => {
    let ran = false;
    await guard(async current => {
      const isCurrent = () => current() && isCurrentGeneration(generation) && !isSwitching();
      ran = await runGuardedAction(isCurrent, review, action);
    });
    return ran;
  }, [generation, guard]);
}
