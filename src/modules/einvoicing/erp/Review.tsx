import { useEffect, useState } from "react";
import { isCanonicalDate } from "@/shared/temporal/temporal";
import { placeLabel, problemText, titles } from "./labels";
import { calculateInvoice } from "./api";
import { InvoiceProblem, type Calculated, type FieldPlace } from "./wire";
import { translate as tr, translateError } from "@/i18n";
import { Input } from "@/shared/ui/input";
import { Button } from "@/shared/ui/button";
import { dateFields, inputs, type Invoice, type Row } from "./draft";
import { groupCaption, type Section } from "./standard/invoice";
import { FieldLabel, selectClass } from "./MappingEditor";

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
        : <Input type={dateFields.has(field) && (!row[field] || isCanonicalDate(row[field])) ? "date" : "text"} value={row[field] ?? ""}
          readOnly={field === "Currency code"}
          onChange={e => change({ ...row, [field]: e.target.value })} />}
    </label>)}
  </div>;
}

export function Review({ record, invoice, missing, existing, update, save }: {
  record: string; invoice: Invoice; missing: FieldPlace[]; existing: string[];
  update: (next: Invoice | null) => void; save: (repeat: boolean) => void;
}) {
  // Keep the same details element across edits and when a prior row is removed.
  const [keys] = useState(() => {
    const ids = new WeakMap<Row, number>();
    let sequence = 0;
    function id(row: Row) {
      if (!ids.has(row)) ids.set(row, ++sequence);
      return ids.get(row)!;
    }
    function edit(row: Row, next: Row) {
      ids.set(next, id(row));
      return next;
    }
    return { id, edit };
  });
  const [preview, setPreview] = useState<{ input: Invoice; draft?: Calculated; problem?: string }>();
  const [repeat, setRepeat] = useState(false);
  // Name everything the record left empty at once, until the first edit.
  const [loaded] = useState(invoice);
  useEffect(() => {
    let current = true;
    void calculateInvoice(invoice).then(draft => {
      if (current) setPreview({ input: invoice, draft });
    }).catch(e => {
      const problem = e instanceof InvoiceProblem ? problemText(e.problem) : translateError(e);
      if (current) setPreview({ input: invoice, problem });
    });
    return () => { current = false; };
  }, [invoice]);
  const current = preview?.input === invoice;
  const draft = current ? preview?.draft : undefined;
  const problem = invoice === loaded && missing.length
    ? tr("erp-missing", { field: missing.map(placeLabel).join(", ") })
    : current ? preview?.problem : undefined;
  const summary = preview?.draft;
  const currency = invoice.header["Currency code"];
  const changes = invoice.lineAdjustments;
  const setChanges = (i: number, rows: Row[]) =>
    update({ ...invoice, lineAdjustments: changes.map((current, index) => index === i ? rows : current) });
  const exempt = [...invoice.lines, ...invoice.adjustments].some(row => row["VAT category"]?.trim() === "E");
  return <div className="grid gap-3 text-sm">
    <p>{tr("erp-review", { count: invoice.lines.length, id: record })}</p>
    {(["header", "seller", "buyer"] as const).map(group => <details className="rounded border p-3" open={group === "header"} key={group}>
      <summary className="cursor-pointer font-medium">{tr(titles[group])} {invoice[group].Name ?? ""}{group !== "header" && " · " + groupCaption(group)}</summary>
      <Fields group={group} row={invoice[group]} change={row => update({ ...invoice, [group]: row })} />
    </details>)}
    {(["payments", "references", "lines", "adjustments"] as const).map(group => invoice[group].map((row, i) => {
      return <details className="rounded border p-3" key={keys.id(row)} open={group !== "lines"}>
        <summary className="cursor-pointer">{group === "lines"
          ? <>{i + 1}. {row.Item} · {row.Quantity} {row.Unit} × {row["Unit price"]} {currency} · {row["VAT category"]} {row["VAT rate"] && row["VAT rate"] + "%"} {draft && <strong>{draft.line_amounts[i].amount} {draft.line_amounts[i].currency}</strong>}</>
          : group === "adjustments" ? tr(row.Charge === "true" ? "erp-charge" : "erp-discount")
          : tr(titles[group]) + " " + (i + 1)} · {groupCaption(group)}</summary>
        <Fields group={group} row={row}
          change={next => update({ ...invoice, [group]: invoice[group].map((old, n) => n === i ? keys.edit(old, next) : old) })} />
        {group === "lines" && <div className="mt-2 grid gap-2">
          {changes[i].map((row, j) => <div key={keys.id(row)} className="rounded border p-2">
            <Fields group="line_adjustments" row={row}
              change={next => setChanges(i, changes[i].map((old, n) => n === j ? keys.edit(old, next) : old))} />
            <Button size="sm" variant="outline" onClick={() => setChanges(i, changes[i].filter((_, n) => n !== j))}>{tr("common-remove")}</Button>
          </div>)}
          <Button size="sm" variant="outline" className="justify-self-start" onClick={() => setChanges(i, [...changes[i], { Charge: "false" }])}>
            {tr("erp-adjust")} · {groupCaption("line_adjustments")}
          </Button>
        </div>}
        <Button size="sm" variant="outline" className="mt-2" disabled={group === "lines" && invoice.lines.length <= 1} onClick={() => update({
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
    {exempt && <label className="grid gap-1">{tr("erp-exemption")}{" *"}
      <Input value={invoice.exemptionReason} onChange={event => update({ ...invoice, exemptionReason: event.target.value })} />
    </label>}
    {problem && <p role="status" className="text-warning-text">{problem}</p>}
    {summary && <div aria-busy={!current} className="rounded bg-muted p-3 tabular-nums aria-busy:opacity-50">
      <p>{groupCaption("vat")}</p>
      {summary.vat.map(row => <p key={row.vat_category + row.vat_rate}>
        {row.vat_category} {row.vat_rate && row.vat_rate + "%"} {row.exemption_reason} · {row.taxable_amount.amount} {row.taxable_amount.currency} + {row.tax_amount.amount} {row.tax_amount.currency}
      </p>)}
      <strong>{tr("erp-payable")} {summary.payable_amount.amount} {summary.payable_amount.currency}</strong>
    </div>}
    {existing.length > 0 && <label className="flex items-start gap-2 text-warning-text">
      <input type="checkbox" className="mt-1" checked={repeat} onChange={event => setRepeat(event.target.checked)} />
      {tr("erp-repeat", { count: existing.length })}
    </label>}
    <div className="flex gap-2">
      <Button disabled={!draft || (existing.length > 0 && !repeat)} onClick={() => save(repeat)}>{tr("erp-create")}</Button>
      <Button variant="outline" onClick={() => update(null)}>{tr("common-cancel")}</Button>
    </div>
  </div>;
}
