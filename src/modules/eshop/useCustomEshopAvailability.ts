import { useEffect, useState } from "react";
import { eshopApi } from "@/modules/eshop/api";

let availability: Promise<boolean> | null = null;

function customEshopAvailability() {
  availability ??= eshopApi.customEshopEnabled().catch(() => false);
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
