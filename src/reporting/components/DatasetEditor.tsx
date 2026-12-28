import { useEffect, useRef, useState } from "react";
import { reportingApi } from "@/reporting/api";
import { useTranslation, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { DataType, NumberFormat, type DatasetDefinition } from "@/reporting/lib/contracts";
import { newColumn, newParameter, nextKey, replaceAt } from "@/reporting/lib/designer";
import { Aggregate, Comparison, guidedSql, readGuidedQuery, type GuidedQuery } from "@/reporting/lib/guidedQuery";
import { tableQuery } from "@/reporting/lib/queryColumns";
import { ParameterEditor } from "./ParameterEditor";
import { ViewPeriodSettings } from "./ViewPeriodSettings";
import { EditorSection, ChoiceOption, ChoiceField, EnumField, TextField } from "./EditorFields";
import { Hint } from "@/shared/ui/hint";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { replacesQuerySetup } from "@/reporting/lib/draftChanges";
import { useReportRemoval } from "./useReportRemoval";

type CatalogColumn = { name: string; field_type: string; currency?: string };
type CatalogTable = { name: string; columns: CatalogColumn[] };
const columnLabel = (column: CatalogColumn) => [column.name, column.field_type, column.currency].filter(Boolean).join(" · ");
export function DatasetEditor({ profile, dataset, onChange, onRun, running = false, error = "", showViewPeriodSettings = true }: { profile: string; dataset: DatasetDefinition; onChange: (dataset: DatasetDefinition) => void; onRun?: (dataset: DatasetDefinition) => void; running?: boolean; error?: string; showViewPeriodSettings?: boolean }) {
  const { t } = useTranslation();
  const chooseTable = useDraftAction([dataset, profile, running]);
  const remove = useReportRemoval(dataset, profile, running);
  const [catalog, setCatalog] = useState<CatalogTable[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const [search, setSearch] = useState("");
  const sql = useRef<HTMLTextAreaElement>(null);
  const update = (change: Partial<DatasetDefinition>) => onChange({ ...dataset, ...change });
  useEffect(() => {
    let current = true;
    void reportingApi.getAnalyticsCatalog(profile).then((result) => { if (current) setCatalog(result.tables); }).catch((error) => { if (current) setCatalogError(translateError(error)); });
    return () => { current = false; };
  }, [profile]);
  const insert = (name: string) => {
    const identifier = `"${name.replace(/"/g, '""')}"`;
    const start = sql.current?.selectionStart ?? dataset.sql.length;
    const end = sql.current?.selectionEnd ?? start;
    update({ sql: dataset.sql.slice(0, start) + identifier + dataset.sql.slice(end) });
    requestAnimationFrame(() => { sql.current?.focus(); sql.current?.setSelectionRange(start + identifier.length, start + identifier.length); });
  };
  const guided = readGuidedQuery(dataset.sql);
  const selectedTable = guided?.table ?? "";
  const table = catalog.find((table) => table.name === selectedTable);
  const totalColumns = (operation: Aggregate) => (table?.columns ?? []).filter((column) => ![Aggregate.Sum, Aggregate.Average].some((numeric) => numeric === operation) || /^(money|numeric|decimal|bigint|integer|int|smallint|real|float|double)/i.test(column.field_type));
  const changeGuided = (patch: Partial<GuidedQuery>) => { if (guided) update({ sql: guidedSql({ ...guided, ...patch }), columns: [] }); };
  const selectSourceTable = (name: string) => {
    if (!name || name === selectedTable || running) return;
    void chooseTable(replacesQuerySetup(dataset) ? {
      title: t("analytics-replace-title"),
      description: t("reports-replace-setup", { table: name }),
      confirmLabel: t("analytics-use-starter"),
      destructive: true,
    } : null, () => {
      const next = { ...dataset, sql: tableQuery(name), parameters: [], columns: [] };
      onChange(next);
      onRun?.(next);
    });
  };
  return <div className="space-y-4">
    {onRun && <div className="space-y-2">
      <ChoiceField label={<>{t("reports-source-table")} <Hint id="reports-table-source-help" /></>} value={selectedTable} onChange={([name]) => void selectSourceTable(name)}><ChoiceOption value="">{t("reports-choose-source")}</ChoiceOption>{catalog.map((table) => <ChoiceOption key={table.name} value={table.name}>{table.name}</ChoiceOption>)}</ChoiceField>
      {catalogError && <p role="alert" className="text-sm text-destructive-text">{catalogError}</p>}
    </div>}
    {guided && table && <EditorSection defaultOpen title={<>{t("reports-columns-totals")}<Hint id={["reports-columns-totals-help", "reports-defined-values-help"]} /></>} className="rounded-lg border p-3">
      {!guided.groups.length && !guided.totals.length && <ChoiceField multiple label={t("reports-result-columns")} value={guided.columns} onChange={(columns) => changeGuided({ columns })}>
        {table.columns.map((column) => <ChoiceOption key={column.name} value={column.name}>{columnLabel(column)}</ChoiceOption>)}
      </ChoiceField>}
      <ChoiceField multiple label={t("reports-group-by")} value={guided.groups} onChange={(groups) => changeGuided({ groups, columns: [] })}>
        {table.columns.map((column) => <ChoiceOption key={column.name} value={column.name}>{columnLabel(column)}</ChoiceOption>)}
      </ChoiceField>
      {guided.totals.map((total, index) => <div key={index} className="space-y-2 rounded border p-2">
        <ChoiceField label={t("reports-calculation")} value={total.operation} onChange={([value]) => {
          const operation = Object.values(Aggregate).find((operation) => operation === value);
          if (operation) changeGuided({ totals: replaceAt(guided.totals, index, { ...total, operation, column: operation === Aggregate.Count ? total.column : totalColumns(operation).some((column) => column.name === total.column) ? total.column : totalColumns(operation)[0]?.name ?? "" }) });
        }}>{Object.values(Aggregate).map((operation) => <ChoiceOption key={operation} value={operation} disabled={operation !== Aggregate.Count && !totalColumns(operation).length}>{t(`reports-aggregate-${operation}`)}</ChoiceOption>)}</ChoiceField>
        <ChoiceField label={t("reports-result-columns")} value={total.column} onChange={([column]) => changeGuided({ totals: replaceAt(guided.totals, index, { ...total, column }) })}>
          {total.operation === Aggregate.Count && <ChoiceOption value="">{t("reports-all-rows")}</ChoiceOption>}
          {totalColumns(total.operation).map((column) => <ChoiceOption key={column.name} value={column.name}>{columnLabel(column)}</ChoiceOption>)}
        </ChoiceField>
        <Button variant="ghost" size="sm" onClick={() => remove(!!total.column || total.operation !== Aggregate.Count, t("reports-remove-calculation"), total.column || total.operation,
          () => changeGuided({ totals: guided.totals.filter((_, current) => current !== index) }))}>{t("reports-remove-calculation")}</Button>
      </div>)}
      <Button variant="outline" size="sm" onClick={() => changeGuided({ totals: [...guided.totals, { operation: Aggregate.Count, column: "" }], columns: [] })}>{t("reports-add-calculation")}</Button>
      <EditorSection title={t("reports-row-filters")}>
        {guided.filters.map((filter, index) => <div key={index} className="space-y-2 rounded border p-2">
          <ChoiceField label={t("reports-result-columns")} value={filter.column} onChange={([column]) => changeGuided({ filters: replaceAt(guided.filters, index, { ...filter, column }) })}>
            {table.columns.map((column) => <ChoiceOption key={column.name} value={column.name}>{columnLabel(column)}</ChoiceOption>)}
          </ChoiceField>
          <ChoiceField label={t("reports-comparison")} value={filter.comparison} onChange={([value]) => {
            const comparison = Object.values(Comparison).find((comparison) => comparison === value);
            if (comparison) changeGuided({ filters: replaceAt(guided.filters, index, { ...filter, comparison }) });
          }}>{Object.entries(Comparison).map(([name, value]) => <ChoiceOption key={name} value={value}>{t(`reports-comparison-${name.toLowerCase()}`)}</ChoiceOption>)}</ChoiceField>
          <TextField label={t("reports-value")} value={filter.value} onChange={(value) => changeGuided({ filters: replaceAt(guided.filters, index, { ...filter, value }) })} />
          <Button variant="ghost" size="sm" onClick={() => remove(!!filter.value || filter.comparison !== Comparison.Equal || filter.column !== table.columns[0]?.name,
            t("reports-remove-filter"), filter.column, () => changeGuided({ filters: guided.filters.filter((_, current) => current !== index) }))}>{t("reports-remove-filter")}</Button>
        </div>)}
        <Button variant="outline" size="sm" disabled={!table.columns.length} onClick={() => changeGuided({ filters: [...guided.filters, { column: table.columns[0].name, comparison: Comparison.Equal, value: "" }] })}>{t("reports-add-filter")}</Button>
      </EditorSection>
    </EditorSection>}
    <EditorSection defaultOpen={!onRun || !selectedTable && dataset.sql !== "SELECT CAST(0 AS DECIMAL(28, 2)) AS value"} className="space-y-3" title={<>{t("reports-write-sql")}{!guided && dataset.sql !== "SELECT CAST(0 AS DECIMAL(28, 2)) AS value" && <Hint id="reports-custom-sql-help" />}</>}>
    <div className="space-y-3">
      <div className="space-y-2"><label className="flex items-center gap-1.5 text-sm font-medium" htmlFor="report-dataset-sql">SQL<Hint id="reports-sql-help" /></label>
        <Textarea id="report-dataset-sql" ref={sql} className="min-h-40 font-mono text-sm" aria-invalid={!!error} value={dataset.sql} onChange={(event) => update({ sql: event.target.value })} spellCheck={false} />
        <label className="flex flex-wrap items-center gap-3 text-sm">{t("reports-row-limit")}<Input className="w-28" type="number" min={1} max={10000} value={dataset.max_rows} onChange={(event) => update({ max_rows: Number(event.target.value) })} /></label>
      </div>
      <EditorSection defaultOpen className="space-y-2 self-start rounded-lg border p-3" title={<>{t("reports-catalog")}<Hint id="reports-defined-values-help" /></>}>
        <Input aria-label={t("reports-search-fields")} placeholder={t("reports-search-fields")} value={search} onChange={(event) => setSearch(event.target.value)} />
        {catalogError && <p className="text-xs text-destructive-text">{catalogError}</p>}
        <div className="max-h-72 space-y-2 overflow-auto">{catalog.filter((table) => `${table.name} ${table.columns.map((column) => column.name).join(" ")}`.toLowerCase().includes(search.toLowerCase())).map((table) => <EditorSection key={table.name} title={<>{table.name}</>}><Button variant="ghost" size="sm" onClick={() => insert(table.name)}>{t("reports-insert-table")}</Button>
          {table.columns.map((column) => <Button key={column.name} type="button" variant="ghost" size="sm" className="h-auto w-full justify-start whitespace-normal text-left" onClick={() => insert(column.name)}>{column.name} <span className="text-muted-foreground">{[column.field_type, column.currency].filter(Boolean).join(" · ")}</span></Button>)}
        </EditorSection>)}</div>
      </EditorSection>
    </div>
    </EditorSection>
    {error && <p role="alert" className="whitespace-pre-wrap text-sm text-destructive-text">{error}</p>}
    {showViewPeriodSettings && <ViewPeriodSettings profile={profile} dataset={dataset} onChange={update} />}
    {onRun && <Button className="w-full" disabled={running} onClick={() => onRun(dataset)}>{t(running ? "reports-loading-data" : "reports-load-preview")}</Button>}
    <EditorSection className="space-y-4 border-t pt-3" title={<>{t("reports-advanced")}</>}>
    <div className="space-y-4">
      <TextField label={t("reports-name")} value={dataset.title} onChange={(title) => update({ title })} />
      <TextField label={t("reports-description")} value={dataset.description} onChange={(description) => update({ description })} />
    </div>
    <section className="space-y-3"><h3 className="font-medium">{t("reports-parameters")}</h3>
      {dataset.parameters.map((parameter, index) => <div key={index} className="space-y-3 rounded-lg border p-4">
        <ParameterEditor parameter={parameter} onChange={(parameter) => update({ parameters: replaceAt(dataset.parameters, index, parameter) })} />
        <Button variant="ghost" size="sm" onClick={() => remove(!/^parameter_\d+$/.test(parameter.key) || JSON.stringify(parameter) !== JSON.stringify(newParameter(parameter.key)),
          t("reports-remove-parameter"), parameter.label || parameter.key, () => update({ parameters: dataset.parameters.filter((_, current) => current !== index) }))}>{t("reports-remove-parameter")}</Button>
      </div>)}
      <Button variant="outline" disabled={dataset.parameters.length >= 32} onClick={() => update({ parameters: [...dataset.parameters, newParameter(nextKey("parameter", dataset.parameters.map((parameter) => parameter.key)))] })}>{t("reports-add-parameter")}</Button>
    </section>
    <section className="space-y-3"><h3 className="flex items-center gap-1.5 font-medium">{t("reports-result-columns")}<Hint id="reports-columns-help" /></h3>
      {dataset.columns.map((column, index) => {
        const change = (patch: Partial<typeof column>) => update({ columns: replaceAt(dataset.columns, index, { ...column, ...patch }) });
        return <div key={index} className="space-y-3 rounded-lg border p-4">
          <div className="layout-fields grid gap-3">
            <TextField label={t("reports-key")} value={column.key} onChange={(key) => change({ key })} />
            <TextField label={t("reports-label")} value={column.label} onChange={(label) => change({ label })} />
            <EnumField label={t("reports-data-type")} value={column.data_type} values={DataType} group="datatype" onChange={(data_type) => change({ data_type, number_format: NumberFormat.Number, currency: "", currency_field: "", fraction_digits: null })} />
            {(column.data_type === DataType.Integer || column.data_type === DataType.Decimal) && <EnumField label={t("reports-number-format")} value={column.number_format} values={NumberFormat} group="format" onChange={(number_format) => change({ number_format, currency: number_format === NumberFormat.Currency ? "EUR" : "", currency_field: "" })} />}
          </div>
          {(column.data_type === DataType.Integer || column.data_type === DataType.Decimal) && <label className="flex flex-wrap items-center gap-3 text-sm">{t("reports-fraction-digits")}<Input className="w-24" type="number" min={0} max={28} placeholder={t("reports-auto")} value={column.fraction_digits ?? ""} onChange={(event) => change({ fraction_digits: event.target.value === "" ? null : Number(event.target.value) })} /></label>}
          {column.number_format === NumberFormat.Currency && <div className="layout-fields grid gap-3">
            <TextField label={t("reports-currency-code")} value={column.currency} onChange={(currency) => change({ currency: currency.toUpperCase(), currency_field: "" })} />
            <ChoiceField label={t("reports-currency-field")} value={column.currency_field} onChange={([currency_field]) => change({ currency_field, currency: "" })}><ChoiceOption value="">{t("reports-choose-value")}</ChoiceOption>{dataset.columns.filter((candidate) => candidate.data_type === DataType.Text).map((candidate) => <ChoiceOption key={candidate.key} value={candidate.key}>{candidate.label}</ChoiceOption>)}</ChoiceField>
          </div>}
          <Button variant="ghost" size="sm" disabled={dataset.columns.length === 1} onClick={() => remove(!/^column_\d+$/.test(column.key) || JSON.stringify(column) !== JSON.stringify(newColumn(column.key)),
            t("reports-remove-column"), column.label || column.key, () => update({ columns: dataset.columns.filter((_, current) => current !== index) }))}>{t("reports-remove-column")}</Button>
        </div>;
      })}
      <Button variant="outline" disabled={dataset.columns.length >= 128} onClick={() => update({ columns: [...dataset.columns, newColumn(nextKey("column", dataset.columns.map((column) => column.key)))] })}>{t("reports-add-column")}</Button>
    </section>
    </EditorSection>
  </div>;
}
