import { useState } from "react";
import { translate as tr } from "@/i18n";
import { RecordLinkInput } from "@/records/components/RecordLinkInput";
import { isNumberDataType, mobileInputProps } from "@/records/lib/mobileInput";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { temporalInputType } from "@/shared/temporal/temporal";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { parseInt64 } from "@/shared/utils/int64";
import { amountOf, moneyIn } from "@/shared/utils/money";
import { linkTargetFromFieldType } from "@/tables/lib/linkProjections";
import type { CellValue, Question } from "../api";
import type { Field } from "../setup/tables";
import { cellText } from "./values";

const displayColumns: string[] = [];

function readValue(type: string, raw: string, currency: string): CellValue {
  if (!raw) return { kind: { Empty: {} } };
  if (type === "money") {
    const amount = currency && moneyIn(raw.replace(",", "."), currency);
    return { kind: amount ? { Money: amount } : { Empty: {} } };
  }
  if (temporalInputType(type) || type === "time" || type === "duration" || type === "period") return { kind: { Temporal: raw } };
  if (type === "numeric") return { kind: { Decimal: raw.replace(",", ".") } };
  if (type === "int" || type === "bigint") {
    const Integer = parseInt64(raw);
    return { kind: Integer === undefined ? { Empty: {} } : { Integer } };
  }
  return { kind: { Text: raw } };
}

export function QuestionInput({ profile, question, input, field, display, onChange }: {
  profile: string; question: Omit<Question, "key">; input?: CellValue; field?: Field; display?: string;
  onChange: (value?: CellValue) => void;
}) {
  const [draft, setDraft] = useState<{ raw: string; currency: string; value: CellValue }>();
  const type = question.field_type.split("(")[0].toLowerCase();
  const link = field ? field.link : linkTargetFromFieldType(question.field_type);
  const value = input ?? question.value;
  const kind = value?.kind;
  const money = kind && "Money" in kind ? kind.Money : null;
  const [initialCurrency] = useState(money?.currency);
  const fixedCurrency = field?.currency || initialCurrency;
  const active = draft?.value === input ? draft : undefined;
  const code = active?.currency ?? money?.currency ?? fixedCurrency ?? "";
  const text = active?.raw ?? (kind && "Temporal" in kind ? kind.Temporal : money ? amountOf(money) : cellText(value, display));

  function edit(raw: string, currency = code) {
    if (!raw && currency === code) {
      setDraft(undefined);
      onChange();
      return;
    }
    const value = readValue(type, raw, currency);
    setDraft({ raw, currency, value });
    onChange(value);
  }

  return <div className="grid min-w-0 content-start gap-1" data-missing={question.missing ? field ? "column" : "question" : undefined}>
    <span className="font-medium">{question.label}
      {question.missing && <span className="ml-1 text-xs text-warning-text">{tr("connect-review-missing")}</span>}
    </span>
    {link ? <RecordLinkInput profile={profile} targetTable={link} selected={!!input} displayColumns={displayColumns}
      selectedDisplay={text} placeholder={question.label} onClearSelection={() => onChange()}
      onSelect={raw => {
        const id = normalizeRecordId(raw);
        if (id) onChange({ kind: { Link: { id } } });
      }} /> : type === "boolean" ? <Select value={kind && "Boolean" in kind ? String(kind.Boolean) : ""}
      onValueChange={selected => onChange(selected === "clear" ? undefined : { kind: { Boolean: selected === "true" } })}>
      <SelectTrigger size="sm" aria-label={question.label} className="w-full min-w-0"><SelectValue placeholder={tr("connect-review-choose")} /></SelectTrigger>
      <SelectContent>
        <SelectItem value="true">{tr("common-yes")}</SelectItem>
        <SelectItem value="false">{tr("common-no")}</SelectItem>
        <SelectItem value="clear">{tr("connect-review-clear")}</SelectItem>
      </SelectContent>
    </Select> : <span className="flex items-center gap-2">
      <Input {...mobileInputProps({ dataType: type })} type={temporalInputType(type)} value={text}
        className={isNumberDataType(type) ? "h-8 text-right tabular-nums" : "h-8"}
        aria-invalid={question.missing} aria-label={question.label} onChange={event => edit(event.target.value)} />
      {type === "money" && (fixedCurrency || <Input className="h-8 w-20 shrink-0" maxLength={3}
        aria-label={tr("connect-review-currency")} value={code}
        onChange={event => edit(text, event.target.value.toUpperCase())} />)}
    </span>}
  </div>;
}
