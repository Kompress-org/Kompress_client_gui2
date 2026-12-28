import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { runGuardedAction, type ActionReview } from "./guardedAction";

/** Pass stable target and draft dependencies, as for useCallback. A change or
 * unmount invalidates even a confirmation that is already on screen. */
export function useGuardedAction(...dependencies: unknown[]) {
  const pending = useRef(false);
  const generation = currentGeneration();
  const target = useMemo(() => ({ generation }), [generation, ...dependencies]);
  const active = useRef<object | null>(null);
  useLayoutEffect(() => {
    active.current = target;
    return () => { active.current = null; };
  }, [target]);

  return useCallback((review: ActionReview, action: (isCurrent: () => boolean) => unknown) => {
    const isCurrent = () => active.current === target && isCurrentGeneration(target.generation) && !isSwitching();
    return runGuardedAction(pending, isCurrent, review, action);
  }, [target]);
}
