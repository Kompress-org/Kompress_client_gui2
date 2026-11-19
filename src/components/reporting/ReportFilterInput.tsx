import { ToolbarField } from "@/components/layout/Toolbar";
import { useEffect, useId, useState } from "react";
import { useTranslation, translateError } from "@/i18n";
import { Input } from "@/components/ui/input";
import { ChoiceField, ChoiceOption } from "./EditorFields";
import { Label } from "@/components/ui/label";
import { DataType, FilterControl, type Parameter, type ParameterChoice, type Scalar } from "@/lib/reporting/contracts";
import { inputScalar, scalarText } from "@/lib/reporting/runtime";

type Props = { parameter: Parameter; values: Scalar[]; choices?: ParameterChoice[]; disabled?: boolean; loading?: boolean; error?: string; onChange: (values: Scalar[]) => void; onValidityChange?: (valid: boolean) => void };

export function ReportFilterInput({ parameter, values, choices = parameter.choices, disabled, loading, error, onChange, onValidityChange }: Props) {
  const { t, language } = useTranslation();
  const id = useId();
  const [inputError, setInputError] = useState("");
  const text = values[0] ? scalarText(values[0]) : "";
  const decimal = new Intl.NumberFormat(language).formatToParts(1.1).find((part) => part.type === "decimal")?.value ?? ".";
  const displayText = parameter.data_type === DataType.Decimal ? text.replace(".", decimal) : text;
  const [input, setInput] = useState(displayText);
  const [search, setSearch] = useState("");
  useEffect(() => { setInput(displayText); setInputError(""); onValidityChange?.(true); }, [displayText]);
  const commit = (text: string) => {
    setInput(text);
    try {
      const normalized = parameter.data_type === DataType.Decimal ? text.replace(decimal, ".") : text;
      onChange(text === "" ? [] : [inputScalar(parameter.data_type, normalized)]);
      setInputError("");
      onValidityChange?.(true);
    } catch (error) {
      setInputError(parameter.data_type === DataType.Integer || parameter.data_type === DataType.Decimal ? t("reports-invalid-number") : parameter.data_type === DataType.Date ? t("reports-invalid-date") : translateError(error));
      onValidityChange?.(false);
    }
  };
  const select = parameter.control === FilterControl.Select || parameter.control === FilterControl.Multiselect;
  const selected = values.map((value) => JSON.stringify(value));
  const visible = choices.filter((choice) => choice.label.toLocaleLowerCase(language).includes(search.toLocaleLowerCase(language)) || selected.includes(JSON.stringify(choice.value)));
  return <ToolbarField>
    {!select && parameter.control !== FilterControl.Checkbox && <Label htmlFor={id}>{parameter.label}{parameter.required && <span aria-hidden="true"> *</span>}</Label>}
    {select && choices.length > 8 && <Input aria-label={t("reports-search-choices", { filter: parameter.label })} placeholder={t("reports-search-choices", { filter: parameter.label })} value={search} onChange={(event) => setSearch(event.target.value)} disabled={disabled || loading} />}
    {select ? <ChoiceField id={id} label={parameter.label} value={parameter.multiple ? selected : selected[0] ?? ""} multiple={parameter.multiple} emptyLabel={t(loading ? "reports-loading-data" : parameter.required ? "reports-choose-value" : "reports-all-values")} disabled={disabled || loading || !!error} required={parameter.required} onChange={(keys) => onChange(keys.flatMap((key) => {
      const value = choices.find((choice) => JSON.stringify(choice.value) === key)?.value ?? values.find((value) => JSON.stringify(value) === key);
      return value ? [value] : [];
    }))}>
      {!parameter.multiple && <ChoiceOption value="">{t(loading ? "reports-loading-data" : parameter.required ? "reports-choose-value" : "reports-all-values")}</ChoiceOption>}
      {values.filter((value) => !choices.some((choice) => JSON.stringify(choice.value) === JSON.stringify(value))).map((value) => <ChoiceOption key={JSON.stringify(value)} value={JSON.stringify(value)} disabled>{t("reports-choice-unavailable")}</ChoiceOption>)}
      {visible.map((choice) => <ChoiceOption key={JSON.stringify(choice.value)} value={JSON.stringify(choice.value)}>{choice.label}</ChoiceOption>)}
    </ChoiceField> : parameter.control === FilterControl.Checkbox ? <ChoiceField id={id} label={parameter.label} value={text} disabled={disabled} required={parameter.required} onChange={([value]) => commit(value)}>
      <ChoiceOption value="">{t(parameter.required ? "reports-choose-value" : "reports-all-values")}</ChoiceOption><ChoiceOption value="true">{t("reports-yes")}</ChoiceOption><ChoiceOption value="false">{t("reports-no")}</ChoiceOption>
    </ChoiceField> : <Input id={id} value={input} disabled={disabled} required={parameter.required} aria-invalid={!!inputError} aria-describedby={inputError || error ? `${id}-error` : undefined}
      type={parameter.data_type === DataType.Date ? "date" : parameter.data_type === DataType.Timestamp ? "datetime-local" : "text"}
      inputMode={parameter.control === FilterControl.Number ? "decimal" : undefined}
      placeholder={parameter.control === FilterControl.Timestamp ? "2026-09-16T12:00:00+02:00" : undefined}
      onChange={(event) => commit(event.target.value)} />}
    {(inputError || error) && <p id={`${id}-error`} className="text-xs text-destructive-text" role="alert">{inputError || error}</p>}
  </ToolbarField>;
}
