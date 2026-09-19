import { useTranslation } from "@/i18n";
import { DataType, PeriodBoundary, type DashboardDefinition, type ReportPeriod } from "@/lib/reporting/contracts";
import { ChoiceOption, ChoiceField, EnumField, TextField } from "./EditorFields";
import { uiText } from "@/lib/uiText";

const PeriodMode = { None: 0, DateRange: 1, Accounting: 2, AsOf: 3 } as const;

export function PeriodEditor({ dashboard, onChange }: { dashboard: DashboardDefinition; onChange: (period: ReportPeriod | null) => void }) {
  const { t } = useTranslation();
  const period = dashboard.period;
  const selection = period?.selection;
  const mode = !selection ? PeriodMode.None : "DateRange" in selection ? PeriodMode.DateRange : "AsOfFilter" in selection ? PeriodMode.AsOf : PeriodMode.Accounting;
  const options = (type: DataType) => <><ChoiceOption value="">{t("reports-choose-value")}</ChoiceOption>{dashboard.filters.filter(({ parameter }) => parameter.data_type === type && !parameter.multiple && !parameter.choices.length && !parameter.lookup).map(({ parameter }) => <ChoiceOption key={parameter.key} value={parameter.key}>{parameter.label}</ChoiceOption>)}</>;
  return <section className="space-y-3 rounded-lg border p-4">
    <p className={uiText.help}>{t("reports-period-help")}</p>
    <EnumField label={t("reports-period")} value={mode} values={PeriodMode} group="periodmode" onChange={(mode) => {
      if (mode === PeriodMode.None) { onChange(null); return; }
      onChange({ date_basis: period?.date_basis ?? "", selection: mode === PeriodMode.DateRange ? { DateRange: { start_filter: "", end_filter: "", end_boundary: PeriodBoundary.Inclusive } }
        : mode === PeriodMode.AsOf ? { AsOfFilter: "" } : { AccountingPeriodFilter: "" } });
    }} />
    {period && selection && <div className="grid gap-3 md:grid-cols-2">
      <TextField label={t("reports-date-basis")} value={period.date_basis} onChange={(date_basis) => onChange({ ...period, date_basis })} />
      {"DateRange" in selection ? <>
        <ChoiceField label={t("reports-period-start-filter")} value={selection.DateRange.start_filter} onChange={([start_filter]) => onChange({ ...period, selection: { DateRange: { ...selection.DateRange, start_filter } } })}>{options(DataType.Date)}</ChoiceField>
        <ChoiceField label={t("reports-period-end-filter")} value={selection.DateRange.end_filter} onChange={([end_filter]) => onChange({ ...period, selection: { DateRange: { ...selection.DateRange, end_filter } } })}>{options(DataType.Date)}</ChoiceField>
        <EnumField label={t("reports-period-end-boundary")} value={selection.DateRange.end_boundary} values={PeriodBoundary} group="boundary" onChange={(end_boundary) => onChange({ ...period, selection: { DateRange: { ...selection.DateRange, end_boundary } } })} />
      </> : "AsOfFilter" in selection ? <ChoiceField label={t("reports-period-filter")} value={selection.AsOfFilter} onChange={([AsOfFilter]) => onChange({ ...period, selection: { AsOfFilter } })}>{options(DataType.Date)}</ChoiceField>
        : <ChoiceField label={t("reports-period-filter")} value={selection.AccountingPeriodFilter} onChange={([AccountingPeriodFilter]) => onChange({ ...period, selection: { AccountingPeriodFilter } })}>{options(DataType.Integer)}</ChoiceField>}
    </div>}
  </section>;
}
