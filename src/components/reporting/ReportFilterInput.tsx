import { useEffect, useId, useState } from "react";
import { useTranslation, translateError } from "@/i18n";
import { Input } from "@/components/ui/input";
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
  return <div className="min-w-44 space-y-1.5">
    <Label htmlFor={id}>{parameter.label}{parameter.required && <span aria-hidden="true"> *</span>}</Label>
    {select && choices.length > 8 && <Input aria-label={t("reports-search-choices", { filter: parameter.label })} placeholder={t("reports-search-choices", { filter: parameter.label })} value={search} onChange={(event) => setSearch(event.target.value)} disabled={disabled || loading} />}
    {select && parameter.multiple ? <details className="rounded-md border bg-background text-sm"><summary id={id} className="cursor-pointer px-3 py-2">{values.length ? t("reports-selected-count", { count: values.length }) : t(parameter.required ? "reports-choose-value" : "reports-all-values")}</summary>
      <div className="max-h-52 space-y-2 overflow-auto border-t p-3">{visible.map((choice) => <label key={JSON.stringify(choice.value)} className="flex items-center gap-2"><input type="checkbox" disabled={disabled || loading || !!error} checked={selected.includes(JSON.stringify(choice.value))} onChange={(event) => onChange(event.target.checked ? [...values, choice.value] : values.filter((value) => JSON.stringify(value) !== JSON.stringify(choice.value)))} />{choice.label}</label>)}</div>
    </details> : select ? <select id={id} className="w-full rounded-md border bg-background px-3 py-2 text-sm"
      disabled={disabled || loading || !!error} required={parameter.required}
      value={selected[0] ?? ""}
      onChange={(event) => {
        const keys = new Set([...event.currentTarget.selectedOptions].map((option) => option.value));
        onChange(choices.filter((choice) => keys.has(JSON.stringify(choice.value))).map((choice) => choice.value));
      }}>
      <option value="">{t(loading ? "reports-loading-data" : parameter.required ? "reports-choose-value" : "reports-all-values")}</option>
      {values.filter((value) => !choices.some((choice) => JSON.stringify(choice.value) === JSON.stringify(value))).map((value) => <option key={JSON.stringify(value)} value={JSON.stringify(value)} disabled>{t("reports-choice-unavailable")}</option>)}
      {visible.map((choice) => <option key={JSON.stringify(choice.value)} value={JSON.stringify(choice.value)}>{choice.label}</option>)}
    </select> : parameter.control === FilterControl.Checkbox ? <select id={id} className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={text} disabled={disabled} onChange={(event) => commit(event.target.value)}>
      <option value="">{t(parameter.required ? "reports-choose-value" : "reports-all-values")}</option><option value="true">{t("reports-yes")}</option><option value="false">{t("reports-no")}</option>
    </select> : <Input id={id} value={input} disabled={disabled} required={parameter.required} aria-invalid={!!inputError} aria-describedby={inputError || error ? `${id}-error` : undefined}
      type={parameter.control === FilterControl.Date ? "date" : "text"}
      inputMode={parameter.control === FilterControl.Number ? "decimal" : undefined}
      placeholder={parameter.control === FilterControl.Timestamp ? "2026-09-16T12:00:00+02:00" : undefined}
      onChange={(event) => commit(event.target.value)} />}
    {(inputError || error) && <p id={`${id}-error`} className="text-xs text-destructive" role="alert">{inputError || error}</p>}
  </div>;
}
