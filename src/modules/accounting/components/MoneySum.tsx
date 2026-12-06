import { useEffect, useState, type ReactNode } from "react";
import { accountingApi } from "@/modules/accounting/api";

/** The exact total of amounts in one currency, as calculated by the desktop backend. */
export function MoneySum({ currency, amounts, children }: { currency: string; amounts: string[]; children: (total: string) => ReactNode }) {
  const request = JSON.stringify([currency, amounts]);
  const [total, setTotal] = useState<{ request: string; value: string } | null>(null);
  useEffect(() => {
    let current = true;
    accountingApi.moneySum(currency, amounts).then(
      (value) => { if (current) setTotal({ request, value }); },
      () => { if (current) setTotal({ request, value: "—" }); });
    return () => { current = false; };
  }, [request]);
  return <>{children(total?.request === request ? total.value : "…")}</>;
}
