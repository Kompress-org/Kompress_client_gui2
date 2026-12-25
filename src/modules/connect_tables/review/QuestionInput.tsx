import { useState } from "react";
import { translate as tr } from "@/i18n";
import { mobileInputProps } from "@/records/lib/mobileInput";
import { temporalInputType } from "@/shared/temporal/temporal";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { amountOf, moneyIn } from "@/shared/utils/money";
import type { CellValue, Question } from "../api";
import { cellText } from "./values";

export function QuestionInput({ question, input, onChange }: {
  question: Question; input?: CellValue; onChange: (value: CellValue) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const [currency, setCurrency] = useState("");
  const type = question.field_type.split("(")[0].toLowerCase();
  const temporal = temporalInputType(type);
  const value = input ?? question.value;
  const kind = value?.kind;
  const suggested = question.value?.kind;
  const fixedCurrency = suggested && "Money" in suggested ? suggested.Money.currency : "";
  const money = kind && "Money" in kind ? kind.Money : null;
  const code = fixedCurrency || money?.currency || currency;
  const moneyField = type === "money" || !!money;
  const text = kind && "Temporal" in kind ? kind.Temporal : moneyField ? amountOf(money) : cellText(value);

  function edit(raw: string, unit = code) {
    setDraft(raw);
    if (!raw) return onChange({ kind: { Empty: {} } });
    if (moneyField) {
      const amount = unit && moneyIn(raw, unit);
      return onChange({ kind: amount ? { Money: amount } : { Empty: {} } });
    }
    if (temporal || type === "time" || type === "duration" || type === "period") return onChange({ kind: { Temporal: raw } });
    if (type === "numeric") return onChange({ kind: { Decimal: raw } });
    if (type === "int" || type === "bigint") {
      const valid = /^-?\d+$/.test(raw) && Number.isSafeInteger(Number(raw));
      return onChange({ kind: valid ? { Integer: Number(raw) } : { Empty: {} } });
    }
    onChange({ kind: { Text: raw } });
  }

  return <label className="grid min-w-0 content-start gap-1">
    <span className="font-medium">{question.label}
      {question.missing && <span className="ml-1 text-xs text-warning-text">{tr("connect-review-missing")}</span>}
    </span>
    {type === "boolean" ? <Select value={kind && "Boolean" in kind ? String(kind.Boolean) : ""}
      onValueChange={selected => onChange({ kind: { Boolean: selected === "true" } })}>
      <SelectTrigger aria-label={question.label} className="w-full"><SelectValue placeholder={tr("connect-review-choose")} /></SelectTrigger>
      <SelectContent>
        <SelectItem value="true">{tr("common-yes")}</SelectItem>
        <SelectItem value="false">{tr("common-no")}</SelectItem>
      </SelectContent>
    </Select> : <span className="flex items-center gap-2">
      <Input {...mobileInputProps({ dataType: type })} type={temporal} value={draft ?? text}
        aria-label={question.label} onChange={event => edit(event.target.value)} />
      {moneyField && (fixedCurrency || <Input className="w-20 shrink-0" aria-label={tr("connect-review-currency")}
        value={code} maxLength={3} onChange={event => {
          const unit = event.target.value.toUpperCase();
          setCurrency(unit);
          edit(draft ?? text, unit);
        }} />)}
    </span>}
  </label>;
}
