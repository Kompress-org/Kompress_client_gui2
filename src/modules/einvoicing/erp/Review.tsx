import { useEffect, useState } from "react";
import { prepareDraft, type Prepared } from "./sources";
import { translate as tr, translateError } from "@/i18n";
import { Input } from "@/shared/ui/input";
import { Button } from "@/shared/ui/button";
import { dateFields, groups, InvoiceProblem, required, type Invoice, type Row } from "./draft";
import { adjustment } from "./setup";
import { selectClass, titles } from "./MappingEditor";

function Fields({ fields, row, mandatory, change }: {
  fields: string[]; row: Row; mandatory: string[]; change: (row: Row) => void;
}) {
  return <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
    {fields.map(field => <label key={field} className="grid gap-1">{field}{mandatory.includes(field) && " *"}
      {field === "Charge"
        ? <select className={selectClass} value={row.Charge} onChange={e => change({ ...row, Charge: e.target.value })}>
          <option value="false">{tr("erp-discount")}</option><option value="true">{tr("erp-charge")}</option>
        </select>
        : <Input type={dateFields.has(field) ? "date" : "text"} value={row[field] ?? ""}
          readOnly={field === "Currency code"}
          onChange={e => change({ ...row, [field]: e.target.value })} />}
    </label>)}
  </div>;
}

export function Review({ invoice, update, save }: {
  invoice: Invoice; update: (next: Invoice | null) => void; save: (draft: Prepared) => void;
}) {
  const [preview, setPreview] = useState<{ input: Invoice; draft?: Prepared; problem?: string }>();
  useEffect(() => {
    let current = true;
    void prepareDraft(invoice).then(draft => {
      if (current) setPreview({ input: invoice, draft });
    }).catch(e => {
      const problem = e instanceof InvoiceProblem ? tr(e.message, { field: e.field }) : translateError(e);
      if (current) setPreview({ input: invoice, problem });
    });
    return () => { current = false; };
  }, [invoice]);
  const { draft, problem } = preview?.input === invoice ? preview : {};
  const currency = invoice.header["Currency code"];
  return <div className="grid gap-3 text-sm">
    <p>{tr("erp-review", { count: invoice.lines.length, id: invoice.header["Source record"] })}</p>
    {(["header", "seller", "buyer"] as const).map(group => <details className="rounded border p-3" open={group === "header"} key={group}>
      <summary className="cursor-pointer font-medium">{tr(titles[group])} {invoice[group].Name ?? ""}</summary>
      <Fields fields={groups[group]} row={invoice[group]} mandatory={required[group]} change={row => update({ ...invoice, [group]: row })} />
    </details>)}
    {(["lines", "adjustments"] as const).map(group => invoice[group].map((row, i) => {
      const fields = group === "lines" ? groups.lines : adjustment;
      return <details className="rounded border p-3" key={group + i} open={group === "adjustments"}>
        <summary className="cursor-pointer">{group === "lines"
          ? <>{i + 1}. {row.Item} · {row.Quantity} {row.Unit} × {row["Unit price"]} {currency} · {row["VAT rate"]}% {draft && <strong>{draft.lines[i]["Line amount"]} {currency}</strong>}</>
          : tr(row.Charge === "true" ? "erp-charge" : "erp-discount")}</summary>
        <Fields fields={fields} mandatory={fields} row={row}
          change={next => update({ ...invoice, [group]: invoice[group].map((old, n) => n === i ? next : old) })} />
        <Button size="sm" variant="outline" className="mt-2" onClick={() => update({ ...invoice, [group]: invoice[group].filter((_, n) => n !== i) })}>{tr("common-remove")}</Button>
      </details>;
    }))}
    <Button className="justify-self-start" variant="outline" size="sm" onClick={() => update({ ...invoice, adjustments: [
      ...invoice.adjustments, { Charge: "false", "VAT category": invoice.lines[0]?.["VAT category"] ?? "", "VAT rate": invoice.lines[0]?.["VAT rate"] ?? "" },
    ] })}>{tr("erp-adjust")}</Button>
    {problem && <p role="status" className="text-warning-text">{problem}</p>}
    {draft && <div className="rounded bg-muted p-3 tabular-nums">
      {draft.vat.map(row => <p key={row["VAT category"] + row["VAT rate"]}>
        {row["VAT category"]} {row["VAT rate"]}% · {row["Taxable amount"]} {currency} + {row["Tax amount"]} {currency}
      </p>)}
      <strong>{tr("erp-payable")} {draft.header["Payable amount"]} {currency}</strong>
    </div>}
    <div className="flex gap-2">
      <Button disabled={!draft} onClick={() => { if (draft) save(draft); }}>{tr("erp-create")}</Button>
      <Button variant="outline" onClick={() => update(null)}>{tr("common-cancel")}</Button>
    </div>
  </div>;
}
