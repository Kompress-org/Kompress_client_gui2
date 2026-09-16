import { useId, useState } from "react";
import { useTranslation, translateError } from "@/i18n";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FilterControl, type Parameter, type ParameterChoice, type Scalar } from "@/lib/reporting/contracts";
import { inputScalar, scalarText } from "@/lib/reporting/runtime";

type Props = { parameter: Parameter; values: Scalar[]; choices?: ParameterChoice[]; disabled?: boolean; loading?: boolean; error?: string; onChange: (values: Scalar[]) => void; onValidityChange?: (valid: boolean) => void };

export function ReportFilterInput({ parameter, values, choices = parameter.choices, disabled, loading, error, onChange, onValidityChange }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const [inputError, setInputError] = useState("");
  const text = values[0] ? scalarText(values[0]) : "";
  const commit = (text: string) => {
    try {
      onChange(text === "" ? [] : [inputScalar(parameter.data_type, text)]);
      setInputError("");
      onValidityChange?.(true);
    } catch (error) { setInputError(translateError(error)); onValidityChange?.(false); }
  };
  const select = parameter.control === FilterControl.Select || parameter.control === FilterControl.Multiselect;
  const selected = values.map((value) => JSON.stringify(value));
  return <div className="min-w-44 space-y-1.5">
    <Label htmlFor={id}>{parameter.label}{parameter.required && <span aria-hidden="true"> *</span>}</Label>
    {select ? <select id={id} className="w-full rounded-md border bg-background px-3 py-2 text-sm" multiple={parameter.multiple}
      disabled={disabled || loading || !!error} required={parameter.required}
      value={parameter.multiple ? selected : selected[0] ?? ""}
      onChange={(event) => {
        const keys = new Set([...event.currentTarget.selectedOptions].map((option) => option.value));
        onChange(choices.filter((choice) => keys.has(JSON.stringify(choice.value))).map((choice) => choice.value));
      }}>
      {!parameter.multiple && <option value="">{t(loading ? "reports-loading-data" : "reports-choose-value")}</option>}
      {values.filter((value) => !choices.some((choice) => JSON.stringify(choice.value) === JSON.stringify(value))).map((value) => <option key={JSON.stringify(value)} value={JSON.stringify(value)} disabled>{scalarText(value)}</option>)}
      {choices.map((choice) => <option key={JSON.stringify(choice.value)} value={JSON.stringify(choice.value)}>{choice.label}</option>)}
    </select> : parameter.control === FilterControl.Checkbox ? <select id={id} className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={text} disabled={disabled} onChange={(event) => commit(event.target.value)}>
      <option value="">{t("reports-choose-value")}</option><option value="true">{t("reports-yes")}</option><option value="false">{t("reports-no")}</option>
    </select> : <Input key={text} id={id} defaultValue={text} disabled={disabled} required={parameter.required}
      type={parameter.control === FilterControl.Date ? "date" : "text"}
      inputMode={parameter.control === FilterControl.Number ? "decimal" : undefined}
      placeholder={parameter.control === FilterControl.Timestamp ? "2026-09-16T12:00:00+02:00" : undefined}
      onBlur={(event) => commit(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commit(event.currentTarget.value); } }} />}
    {(inputError || error) && <p className="text-xs text-destructive" role="alert">{inputError || error}</p>}
  </div>;
}
