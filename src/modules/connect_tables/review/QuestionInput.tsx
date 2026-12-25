import { useState } from "react";
import { translate as tr } from "@/i18n";
import { mobileInputProps } from "@/records/lib/mobileInput";
import { temporalInputType } from "@/shared/temporal/temporal";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { amountOf, moneyIn } from "@/shared/utils/money";
import { linkTargetFromFieldType } from "@/tables/lib/linkProjections";
import type { CellValue, Question } from "../api";
import { RowSearch } from "./RowSearch";
import { cellText } from "./values";

function readValue(type: string, raw: string, currency: string): CellValue {
  if (!raw) return { kind: { Empty: {} } };
  if (type === "money") {
    const amount = currency && moneyIn(raw, currency);
    return { kind: amount ? { Money: amount } : { Empty: {} } };
  }
  if (temporalInputType(type) || type === "time" || type === "duration" || type === "period") return { kind: { Temporal: raw } };
  if (type === "numeric") return { kind: { Decimal: raw } };
  if (type === "int" || type === "bigint") {
    const valid = /^-?\d+$/.test(raw) && Number.isSafeInteger(Number(raw));
    return { kind: valid ? { Integer: Number(raw) } : { Empty: {} } };
  }
  return { kind: { Text: raw } };
}

export function QuestionInput({ profile, question, input, onChange }: {
  profile: string; question: Question; input?: CellValue; onChange: (value: CellValue) => void;
}) {
  const [draft, setDraft] = useState<{ raw: string; currency: string; value: CellValue }>();
  const type = question.field_type.split("(")[0].toLowerCase();
  const link = linkTargetFromFieldType(question.field_type);
  const value = input ?? question.value;
  const kind = value?.kind;
  const money = kind && "Money" in kind ? kind.Money : null;
  const [fixedCurrency] = useState(money?.currency);
  const active = draft?.value === input ? draft : undefined;
  const code = active?.currency ?? money?.currency ?? fixedCurrency ?? "";
  const text = active?.raw ?? (kind && "Temporal" in kind ? kind.Temporal : money ? amountOf(money) : cellText(value));

  function edit(raw: string, currency = code) {
    const value = readValue(type, raw, currency);
    setDraft({ raw, currency, value });
    onChange(value);
  }

  return <div className="grid min-w-0 content-start gap-1">
    <span className="font-medium">{question.label}
      {question.missing && <span className="ml-1 text-xs text-warning-text">{tr("connect-review-missing")}</span>}
    </span>
    {link ? <div className="flex flex-wrap items-center gap-2">
      {text}
      <RowSearch profile={profile} table={link} title={question.label} pick={id => onChange({ kind: { Link: { id } } })} />
    </div> : type === "boolean" ? <Select value={kind && "Boolean" in kind ? String(kind.Boolean) : ""}
      onValueChange={selected => onChange({ kind: { Boolean: selected === "true" } })}>
      <SelectTrigger aria-label={question.label} className="w-full"><SelectValue placeholder={tr("connect-review-choose")} /></SelectTrigger>
      <SelectContent>
        <SelectItem value="true">{tr("common-yes")}</SelectItem>
        <SelectItem value="false">{tr("common-no")}</SelectItem>
      </SelectContent>
    </Select> : <span className="flex items-center gap-2">
      <Input {...mobileInputProps({ dataType: type })} type={temporalInputType(type)} value={text}
        aria-label={question.label} onChange={event => edit(event.target.value)} />
      {type === "money" && (fixedCurrency || <Input className="w-20 shrink-0" aria-label={tr("connect-review-currency")}
        value={code} maxLength={3} onChange={event => edit(text, event.target.value.toUpperCase())} />)}
    </span>}
  </div>;
}
