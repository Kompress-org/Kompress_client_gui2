import { useEffect, useState } from "react";
import { api } from "@/api/tauri";

let availability: Promise<boolean> | null = null;

function customEshopAvailability() {
  availability ??= api.customEshopEnabled().catch(() => false);
  return availability;
}

export function useCustomEshopAvailability() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void customEshopAvailability().then((value) => {
      if (!cancelled) setEnabled(value);
    });
    return () => { cancelled = true; };
  }, []);

  return enabled;
}
