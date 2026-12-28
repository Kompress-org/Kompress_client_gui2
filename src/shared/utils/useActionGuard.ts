import { useCallback, useLayoutEffect, useMemo, useRef } from "react";

/** Ignore repeat clicks. Check isCurrent after each prompt, before acting on its answer. */
export function useActionGuard(...targets: unknown[]) {
  const pending = useRef(false);
  const current = useRef<symbol | null>(null);
  const target = useMemo(() => Symbol(), targets);
  useLayoutEffect(() => {
    current.current = target;
    return () => { current.current = null; };
  }, [target]);

  return useCallback(async (work: (isCurrent: () => boolean) => Promise<void>) => {
    if (pending.current || current.current !== target) return;
    pending.current = true;
    try { await work(() => current.current === target); }
    finally { pending.current = false; }
  }, [target]);
}
