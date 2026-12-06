import { useEffect, useState } from "react";

export const DEFAULT_PLACEHOLDER_DELAY_MS = 150;

export function useDeferredLoading(loading: boolean, delayMs = DEFAULT_PLACEHOLDER_DELAY_MS): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!loading) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), delayMs);
    return () => clearTimeout(timer);
  }, [loading, delayMs]);

  return loading && visible;
}
