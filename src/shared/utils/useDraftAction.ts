import { useCallback, useLayoutEffect, useMemo, useState, type DependencyList } from "react";
import { requestConfirm, type ConfirmRequest } from "./confirmService.ts";

type Confirmation = ConfirmRequest | (() => Promise<boolean>) | null;

export function createDraftAction() {
  let target: object | null = null;
  let pending = false;
  function bind(scope: object = {}) {
    target = scope;
    return () => { if (target === scope) target = null; };
  }
  async function run(confirmation: Confirmation, action: () => void | Promise<void>, scope = target) {
    if (!target || target !== scope || pending) return false;
    const original = target;
    pending = true;
    try {
      if (confirmation) {
        const accepted = await (typeof confirmation === "function" ? confirmation() : requestConfirm(confirmation));
        if (!accepted || target !== original) return false;
      }
      await action();
      return true;
    } finally {
      pending = false;
    }
  }
  return { bind, run };
}

/** Keep one action in flight. Changing the draft or target invalidates a pending answer. */
export function useDraftAction(dependencies: DependencyList) {
  const [guard] = useState(createDraftAction);
  const scope = useMemo(() => ({}), dependencies);
  useLayoutEffect(() => guard.bind(scope), [guard, scope]);
  return useCallback((confirmation: Confirmation, action: () => void | Promise<void>) =>
    guard.run(confirmation, action, scope), [guard, scope]);
}
