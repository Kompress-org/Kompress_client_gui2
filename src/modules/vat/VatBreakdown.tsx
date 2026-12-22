import { useEffect, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { amountOf, type Money } from "@/shared/utils/money";
import { useEnabledModules } from "@/workspace/useModuleConfiguration";
import type { DocumentSource } from "@/documents/lib/documentSnapshot";
import { vatCategoryCodes } from "./configuration";

type Breakdown = {
  rates: { category: string; rate: string; reason: string; base: Money | null; exact_tax: string; tax: Money | null }[];
  net: Money | null;
  tax: Money | null;
  gross: Money | null;
  problem: { message_key: string; message_args: Record<string, string> } | null;
};

export function useDraftVat(profile: string, source?: DocumentSource) {
  const enabled = useEnabledModules(profile).includes("vat");
  const [result, setResult] = useState<Breakdown>();
  const [error, setError] = useState("");
  useEffect(() => {
    setResult(undefined);
    setError("");
    if (!source || !enabled) return;
    let current = true;
    void invoke<Breakdown>("vat_breakdown", { profileName: profile, header: source.table_name, recordId: source.record_id })
      .then(value => { if (current) setResult(value); })
      .catch(cause => { if (current) setError(translateError(cause)); });
    return () => { current = false; };
  }, [profile, source, enabled]);
  const problem = result?.problem;
  return {
    result,
    loading: !!source && enabled && !result && !error,
    error: problem ? translateError({ message_key: problem.message_key, args: problem.message_args }) : error,
  };
}

export function VatBreakdown({ value }: { value: Breakdown }) {
  if (!value.gross || !value.tax || !value.net) return null;
  return <div className="overflow-x-auto text-sm">
    <table className="w-full text-right tabular-nums [&_td]:p-1 [&_th]:p-1">
      <caption className="text-left font-medium">{tr("vat-title")} · {value.gross.currency}</caption>
      <thead><tr className="border-b">
        <th className="text-left">{tr("vat-category")}</th><th>{tr("vat-rate")}</th><th>{tr("vat-base")}</th>
        <th>{tr("vat-exact")}</th><th>{tr("vat-rounded")}</th>
      </tr></thead>
      <tbody>{value.rates.map(row => <tr key={JSON.stringify([row.category, row.rate])}>
        <td className="text-left">
          {vatCategoryCodes.includes(row.category) ? tr(`vat-code-${row.category.toLowerCase()}`) : row.category}
          {row.reason && <p className="text-xs text-muted-foreground">{row.reason}</p>}
        </td>
        <td>{row.rate}</td><td>{amountOf(row.base)}</td><td>{row.exact_tax}</td><td>{amountOf(row.tax)}</td>
      </tr>)}</tbody>
      <tfoot className="border-t font-semibold">
        <tr><th className="text-left" colSpan={2}>{tr("vat-net")}</th><td>{amountOf(value.net)}</td>
          <th>{tr("vat-tax")}</th><td>{amountOf(value.tax)}</td></tr>
        <tr><th colSpan={4}>{tr("vat-gross")}</th><td>{amountOf(value.gross)}</td></tr>
      </tfoot>
    </table>
  </div>;
}
