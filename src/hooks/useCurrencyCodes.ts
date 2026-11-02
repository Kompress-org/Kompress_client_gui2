import { useEffect, useState } from "react";
import { api } from "@/api/tauri";

/** The ISO currency codes the server accepts, for a currency picker. */
export function useCurrencyCodes(): string[] {
  const [codes, setCodes] = useState<string[]>([]);
  useEffect(() => {
    let current = true;
    void api.listColumnTypes().then((types) => {
      if (current) setCodes((types?.currency_codes ?? types?.currencyCodes ?? []).map(String));
    }, () => {});
    return () => { current = false; };
  }, []);
  return codes;
}
