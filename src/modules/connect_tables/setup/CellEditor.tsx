import { useEffect, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { recordsApi } from "@/records/api";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { RecordLinkInput } from "@/records/components/RecordLinkInput";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { temporalInputType } from "@/shared/temporal/temporal";
import { Input } from "@/shared/ui/input";
import { hasId, parseInt64, type Int64 } from "@/shared/utils/int64";
import { amountOf } from "@/shared/utils/money";
import type { CellValue } from "../api";
import { Choose } from "./controls";
import { CellKind, useTables, type Field } from "./tables";

function FixedLink({ table, id, onChange }: { table: string; id?: Int64; onChange: (value: CellValue | null) => void }) {
  const { entries, profile, report } = useTables();
  const entry = entries.find(item => item.name === table);
  const formatting = useRecordFormatting(profile);
  const [values, setValues] = useState<string[]>([]);

  useEffect(() => {
    if (!entry || !id || !hasId(id)) return;
    let active = true;
    void recordsApi.getRecord(profile, table, id).then(response => {
      if (!active) return;
      const data = response.row?.data ?? response.data ?? {};
      setValues(entry.display.map(name => data[name] ?? ""));
    }).catch(cause => { if (active) report(translateError(cause)); });
    return () => { active = false; };
  }, [entry, id, profile, table, report]);

  return <RecordLinkInput profile={profile} targetTable={table} displayColumns={entry?.display ?? []}
    selected={hasId(id)} selectedDisplay={hasId(id) ? formatting.label({ row_display_values: values }, table, table) : ""}
    onClearSelection={() => onChange(null)} onSelect={(raw, display) => {
      const id = normalizeRecordId(raw);
      if (!id) return report(tr("msg-cannot-open-the-selected-record"));
      setValues(display);
      onChange({ kind: { Link: { id } } });
    }} />;
}

export function CellEditor({ field, label, value, onChange, number }: {
  field?: Field; label: string; value?: CellValue | null; onChange: (value: CellValue | null) => void; number?: boolean;
}) {
  const kind = value?.kind;
  const type = number ? CellKind.Decimal : field?.kind;
  if (field?.link && !number) return <FixedLink table={field.link} id={kind && "Link" in kind ? kind.Link.id : undefined} onChange={onChange} />;
  if (type === CellKind.Boolean || kind && "Boolean" in kind) {
    return <Choose label={label} options={[true, false]} selected={kind && "Boolean" in kind ? kind.Boolean : undefined}
      text={yes => tr(yes ? "common-yes" : "common-no")} onChange={Boolean => onChange({ kind: { Boolean } })} />;
  }
  if (type === CellKind.Money || kind && "Money" in kind) {
    const money = kind && "Money" in kind ? kind.Money : { amount: "", currency: field?.currency ?? "" };
    return <div className="flex flex-wrap items-center gap-1">
      <Input className="h-8 flex-[1_1_6rem]" inputMode="decimal" aria-label={label} value={amountOf(money)}
        onChange={e => onChange({ kind: { Money: { ...money, amount: e.target.value } } })} />
      {field?.currency ? <span>{money.currency}</span> : <Input className="h-8 w-20" maxLength={3}
        aria-label={tr("connect-setup-currency")} value={money.currency}
        onChange={e => onChange({ kind: { Money: { ...money, currency: e.target.value.toUpperCase() } } })} />}
    </div>;
  }
  const text = !kind ? "" : "Integer" in kind ? kind.Integer : "Decimal" in kind ? kind.Decimal
    : "Temporal" in kind ? kind.Temporal : "Text" in kind ? kind.Text : "";
  const integer = type === CellKind.Integer || !!kind && "Integer" in kind;
  const decimal = type === CellKind.Decimal || !!kind && "Decimal" in kind;
  const temporal = type === CellKind.Temporal || !!kind && "Temporal" in kind;
  return <Input aria-label={label} className="h-8" value={text} placeholder={label}
    type={temporal ? temporalInputType(field?.type ?? "") : integer ? "number" : "text"}
    inputMode={decimal ? "decimal" : undefined} onChange={e => {
      const raw = e.target.value;
      if (!raw) onChange(null);
      else if (integer) {
        // A number field also lets through 1e3 and 12.0, which are whole numbers as well.
        const whole = parseInt64(raw) ?? (Number.isSafeInteger(Number(raw)) ? String(Number(raw)) : undefined);
        if (whole) onChange({ kind: { Integer: whole } });
      } else onChange({ kind: temporal ? { Temporal: raw } : decimal ? { Decimal: raw } : { Text: raw } });
    }} />;
}
