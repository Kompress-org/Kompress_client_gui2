import { formatTemporal } from "@/shared/temporal/temporal";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "@/i18n";
import { ChoiceField, ChoiceOption } from "./EditorFields";
import { Label } from "@/shared/ui/label";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { PERIOD_CLOSED, type AccountingPeriod } from "@/modules/accounting/lib/accounting";
import { DataType, PeriodBoundary, type ParameterBinding, type ReportPeriod } from "@/lib/reporting/contracts";
import { inputScalar } from "@/lib/reporting/runtime";
import { bindingText, CalendarUnit, calendarRange, offsetDate, rangeBindings, rangeUnit, readRange, shiftRange } from "@/lib/reporting/viewer";
import { uiText } from "@/shared/utils/uiText";

type Props = { period: ReportPeriod; filters: ParameterBinding[]; periods: AccountingPeriod[]; loading: boolean; error: string; disabled: boolean; onChange: (bindings: ParameterBinding[]) => void; onValidityChange: (valid: boolean) => void };

export function ReportPeriodInput({ period, filters, periods, loading, error, disabled, onChange, onValidityChange }: Props) {
  const { t, language } = useTranslation();
  const selection = period.selection;
  const range = "DateRange" in selection ? readRange(selection.DateRange, filters) : null;
  const startValue = "DateRange" in selection ? bindingText(filters, selection.DateRange.start_filter) : "";
  const [unit, setUnit] = useState<CalendarUnit>(() => rangeUnit(range));
  const [month, setMonth] = useState(startValue.slice(0, 7));
  const [year, setYear] = useState(range?.start.slice(0, 4) ?? "");
  const [inputError, setInputError] = useState("");
  useEffect(() => { if (range) setYear(range.start.slice(0, 4)); }, [range?.start]);
  useEffect(() => { setMonth(startValue.slice(0, 7)); }, [startValue]);
  const dateLabel = (value: string) => formatTemporal(value);
  const arrow = (direction: -1 | 1, enabled: boolean, run: () => void) => <Button type="button" variant="outline" size="icon" disabled={disabled || !enabled} aria-label={t(direction === -1 ? "reports-period-previous" : "reports-period-next")} onClick={() => { onValidityChange(true); run(); }}>{direction === -1 ? <ChevronLeft /> : <ChevronRight />}</Button>;
  const attempt = (change: () => void) => {
    try { change(); setInputError(""); onValidityChange(true); }
    catch { setInputError(t("reports-invalid-date")); onValidityChange(false); }
  };
  const bind = (key: string, kind: DataType, value: string, exclusiveEnd = false) => attempt(() => {
    onChange([{ key, values: value ? [inputScalar(kind, exclusiveEnd ? offsetDate(value, 1) : value)] : [] }]);
  });
  if ("AccountingPeriodFilter" in selection) {
    const ordered = [...periods].sort((a, b) => a.period_start.localeCompare(b.period_start) || a.period_end.localeCompare(b.period_end));
    const selected = bindingText(filters, selection.AccountingPeriodFilter);
    const index = ordered.findIndex((period) => period.id === selected);
    return <div className="min-w-0 space-y-1.5"><Label htmlFor="report-accounting-period">{t("reports-period")}</Label><div className="flex flex-wrap items-center gap-2">
      {arrow(-1, index > 0, () => bind(selection.AccountingPeriodFilter, DataType.Integer, ordered[index - 1].id))}
      <ChoiceField id="report-accounting-period" label={t("reports-period")} hideLabel disabled={disabled || loading || !!error} value={selected} onChange={([value]) => bind(selection.AccountingPeriodFilter, DataType.Integer, value)}>
        <ChoiceOption value="">{t(loading ? "reports-loading-data" : "reports-choose-period")}</ChoiceOption>
        {selected && index < 0 && <ChoiceOption value={selected} disabled>{t("reports-period-unavailable")}</ChoiceOption>}
        {ordered.map((period) => <ChoiceOption key={period.id} value={period.id}>{dateLabel(period.period_start)} – {dateLabel(period.period_end)} · {t(period.status === PERIOD_CLOSED ? "reports-period-closed" : "reports-period-open")}</ChoiceOption>)}
      </ChoiceField>
      {arrow(1, index >= 0 && index < ordered.length - 1, () => bind(selection.AccountingPeriodFilter, DataType.Integer, ordered[index + 1].id))}
    </div>{error && <p className="text-sm text-destructive-text" role="alert">{error}</p>}{!loading && !error && !ordered.length && <p className={uiText.help}>{t("reports-no-periods")}</p>}</div>;
  }
  if ("AsOfFilter" in selection) return <label className="space-y-1.5 text-sm font-medium"><span>{t("reports-as-of")}</span><Input type="date" value={bindingText(filters, selection.AsOfFilter)} disabled={disabled} onChange={(event) => bind(selection.AsOfFilter, DataType.Date, event.target.value)} />{inputError && <span role="alert" className="text-destructive-text">{inputError}</span>}</label>;
  const config = selection.DateRange;
  const start = bindingText(filters, config.start_filter);
  const rawEnd = bindingText(filters, config.end_filter);
  const end = rawEnd && config.end_boundary === PeriodBoundary.Exclusive ? offsetDate(rawEnd, -1) : rawEnd;
  const choose = (anchor: string, nextUnit: Exclude<CalendarUnit, typeof CalendarUnit.Custom>) => attempt(() => onChange(rangeBindings(config, calendarRange(anchor, nextUnit))));
  const shifted = (direction: -1 | 1) => {
    try { return range ? rangeBindings(config, shiftRange(range, unit, direction)) : null; } catch { return null; }
  };
  const previous = shifted(-1), next = shifted(1);
  const changeYear = (value: string) => {
    setYear(value);
    const valid = /^[1-9]\d{3}$/.test(value);
    setInputError(valid ? "" : t("reports-invalid-year"));
    onValidityChange(valid);
    if (valid && unit !== CalendarUnit.Custom) choose(`${value}-${range?.start.slice(5, 7) ?? "01"}-01`, unit);
  };
  return <fieldset disabled={disabled} className="min-w-0 space-y-1.5"><legend className="mb-1.5 text-sm font-medium">{t("reports-period")}</legend>
    <div className="flex flex-wrap items-center gap-2">
      {arrow(-1, !!previous, () => previous && attempt(() => onChange(previous)))}
      <ChoiceField label={t("reports-period-size")} hideLabel value={String(unit)} disabled={disabled} onChange={([value]) => {
        const next = Object.values(CalendarUnit).find((unit) => unit === Number(value));
        if (next === undefined) return;
        setUnit(next); onValidityChange(true); setInputError(""); setYear(start.slice(0, 4));
        if (next !== CalendarUnit.Custom && start) choose(start, next);
      }}>{Object.entries(CalendarUnit).map(([name, value]) => <ChoiceOption key={value} value={value}>{t(`reports-period-${name.toLowerCase()}`)}</ChoiceOption>)}</ChoiceField>
      {unit === CalendarUnit.Month && <Input className="w-auto" type="month" aria-label={t("reports-period-month")} value={month} onChange={(event) => { setMonth(event.target.value); if (event.target.value) choose(`${event.target.value}-01`, CalendarUnit.Month); else attempt(() => onChange([{ key: config.start_filter, values: [] }, { key: config.end_filter, values: [] }])); }} />}
      {(unit === CalendarUnit.Quarter || unit === CalendarUnit.Year) && <>
        {unit === CalendarUnit.Quarter && <ChoiceField label={t("reports-period-quarter")} hideLabel disabled={disabled} value={String(start ? Math.floor((Number(start.slice(5, 7)) - 1) / 3) + 1 : 1)} onChange={([value]) => { if (/^[1-9]\d{3}$/.test(year)) choose(`${year}-${String((Number(value) - 1) * 3 + 1).padStart(2, "0")}-01`, CalendarUnit.Quarter); }}>{[1, 2, 3, 4].map((quarter) => <ChoiceOption key={quarter} value={quarter}>{t("reports-quarter-number", { quarter })}</ChoiceOption>)}</ChoiceField>}
        <Input className="w-28" type="number" min={1000} max={9999} aria-label={t("reports-period-year")} value={year} onChange={(event) => changeYear(event.target.value)} />
      </>}
      {unit === CalendarUnit.Custom && <>
        <label className="text-sm">{t("reports-period-from")}<Input type="date" value={start} onChange={(event) => bind(config.start_filter, DataType.Date, event.target.value)} /></label>
        <label className="text-sm">{t("reports-period-to")}<Input type="date" value={end} min={start || undefined} onChange={(event) => bind(config.end_filter, DataType.Date, event.target.value, config.end_boundary === PeriodBoundary.Exclusive)} /></label>
      </>}
      {arrow(1, !!next, () => next && attempt(() => onChange(next)))}
    </div>
    {start && end && start > end && <p className="text-sm text-destructive-text" role="alert">{t("reports-period-invalid")}</p>}
    {inputError && <p className="text-sm text-destructive-text" role="alert">{inputError}</p>}
  </fieldset>;
}
