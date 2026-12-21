import { useEffect, useState } from "react";
import { prepareDraft, type Prepared } from "./sources";
import { translate as tr, translateError } from "@/i18n";
import { Input } from "@/shared/ui/input";
import { Button } from "@/shared/ui/button";
import { dateFields, inputs, InvoiceProblem, type Invoice, type Row } from "./draft";
import { groupCaption, type Section } from "./standard/invoice";
import { FieldLabel, selectClass, titles } from "./MappingEditor";

function Fields({ group, row, change }: {
  group: Section; row: Row; change: (row: Row) => void;
}) {
  const fields = inputs[group];
  return <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
    {fields.map(field => <label key={field} className="grid gap-1">
      <FieldLabel group={group} field={field} />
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
  const changes = invoice.lineAdjustments ?? invoice.lines.map(() => []);
  const setChanges = (i: number, rows: Row[]) =>
    update({ ...invoice, lineAdjustments: changes.map((current, index) => index === i ? rows : current) });
  const exempt = [...invoice.lines, ...invoice.adjustments].some(row => row["VAT category"]?.trim() === "E");
  return <div className="grid gap-3 text-sm">
    <p>{tr("erp-review", { count: invoice.lines.length, id: invoice.header["Source record"] })}</p>
    {(["header", "seller", "buyer"] as const).map(group => <details className="rounded border p-3" open={group === "header"} key={group}>
      <summary className="cursor-pointer font-medium">{tr(titles[group])} {invoice[group].Name ?? ""}{group !== "header" && " · " + groupCaption(group)}</summary>
      <Fields group={group} row={invoice[group]} change={row => update({ ...invoice, [group]: row })} />
    </details>)}
    {(["payments", "references", "lines", "adjustments"] as const).map(group => invoice[group].map((row, i) => {
      return <details className="rounded border p-3" key={group + i} open={group !== "lines"}>
        <summary className="cursor-pointer">{group === "lines"
          ? <>{i + 1}. {row.Item} · {row.Quantity} {row.Unit} × {row["Unit price"]} {currency} · {row["VAT category"]} {row["VAT rate"] && row["VAT rate"] + "%"} {draft && <strong>{draft.lines[i]["Line amount"]} {currency}</strong>}</>
          : group === "adjustments" ? tr(row.Charge === "true" ? "erp-charge" : "erp-discount")
          : tr(titles[group]) + " " + (i + 1)} · {groupCaption(group)}</summary>
        <Fields group={group} row={row}
          change={next => update({ ...invoice, [group]: invoice[group].map((old, n) => n === i ? next : old) })} />
        {group === "lines" && <div className="mt-2 grid gap-2">
          {changes[i].map((row, j) => <div key={j} className="rounded border p-2">
            <Fields group="line_adjustments" row={row}
              change={next => setChanges(i, changes[i].map((old, n) => n === j ? next : old))} />
            <Button size="sm" variant="outline" onClick={() => setChanges(i, changes[i].filter((_, n) => n !== j))}>{tr("common-remove")}</Button>
          </div>)}
          <Button size="sm" variant="outline" className="justify-self-start" onClick={() => setChanges(i, [...changes[i], { Charge: "false" }])}>
            {tr("erp-adjust")} · {groupCaption("line_adjustments")}
          </Button>
        </div>}
        <Button size="sm" variant="outline" className="mt-2" onClick={() => update({
          ...invoice, [group]: invoice[group].filter((_, n) => n !== i),
          lineAdjustments: group === "lines" ? changes.filter((_, n) => n !== i) : changes,
        })}>{tr("common-remove")}</Button>
      </details>;
    }))}
    {(["payments", "references"] as const).map(group => <Button key={group} className="justify-self-start" variant="outline" size="sm"
      onClick={() => update({ ...invoice, [group]: [...invoice[group], {}] })}>+ {tr(titles[group])} · {groupCaption(group)}</Button>)}
    <Button className="justify-self-start" variant="outline" size="sm" onClick={() => update({ ...invoice, adjustments: [
      ...invoice.adjustments, { Charge: "false", "VAT category": invoice.lines[0]?.["VAT category"] ?? "", "VAT rate": invoice.lines[0]?.["VAT rate"] ?? "" },
    ] })}>{tr("erp-adjust")}</Button>
    {exempt && <label className="grid gap-1">{tr("erp-exemption")} (BT-120) *
      <Input value={invoice.exemptionReason ?? ""} onChange={event => update({ ...invoice, exemptionReason: event.target.value })} />
    </label>}
    {problem && <p role="status" className="text-warning-text">{problem}</p>}
    {draft && <div className="rounded bg-muted p-3 tabular-nums">
      <p>{groupCaption("vat")}</p>
      {draft.vat.map(row => <p key={row["VAT category"] + row["VAT rate"]}>
        {row["VAT category"]} {row["VAT rate"] && row["VAT rate"] + "%"} {row["Exemption reason"]} · {row["Taxable amount"]} {currency} + {row["Tax amount"]} {currency}
      </p>)}
      <strong>{tr("erp-payable")} {draft.header["Payable amount"]} {currency}</strong>
    </div>}
    <div className="flex gap-2">
      <Button disabled={!draft} onClick={() => { if (draft) save(draft); }}>{tr("erp-create")}</Button>
      <Button variant="outline" onClick={() => update(null)}>{tr("common-cancel")}</Button>
    </div>
  </div>;
}
