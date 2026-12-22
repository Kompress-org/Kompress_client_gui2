import { useEffect } from "react";

// The server contacts the provider. Refresh only the stored results while they are visible.
export function useDeliveryRefresh(enabled: boolean, refresh: () => void) {
  useEffect(() => {
    if (!enabled) return;
    const read = () => { if (!document.hidden) refresh(); };
    const timer = window.setInterval(read, 60_000);
    document.addEventListener("visibilitychange", read);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [enabled, refresh]);
}
