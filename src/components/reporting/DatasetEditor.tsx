import { useEffect, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { useTranslation, translateError } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DataType, NumberFormat, type DatasetDefinition } from "@/lib/reporting/contracts";
import { newColumn, newParameter, nextKey, replaceAt } from "@/lib/reporting/designer";
import { tableQuery } from "@/lib/reporting/queryColumns";
import { ParameterEditor } from "./ParameterEditor";
import { EditorSection, ChoiceOption, ChoiceField, EnumField, TextField } from "./EditorFields";

type CatalogTable = { name: string; columns: { name: string; field_type: string }[] };
export function DatasetEditor({ profile, dataset, onChange, onRun, running = false, error = "" }: { profile: string; dataset: DatasetDefinition; onChange: (dataset: DatasetDefinition) => void; onRun?: (dataset: DatasetDefinition) => void; running?: boolean; error?: string }) {
  const { t } = useTranslation();
  const [catalog, setCatalog] = useState<CatalogTable[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const [search, setSearch] = useState("");
  const sql = useRef<HTMLTextAreaElement>(null);
  const update = (change: Partial<DatasetDefinition>) => onChange({ ...dataset, ...change });
  useEffect(() => {
    let current = true;
    void api.getAnalyticsCatalog(profile).then((result) => { if (current) setCatalog(result.tables); }).catch((error) => { if (current) setCatalogError(translateError(error)); });
    return () => { current = false; };
  }, [profile]);
  const insert = (name: string) => {
    const identifier = `"${name.replace(/"/g, '""')}"`;
    const start = sql.current?.selectionStart ?? dataset.sql.length;
    const end = sql.current?.selectionEnd ?? start;
    update({ sql: dataset.sql.slice(0, start) + identifier + dataset.sql.slice(end) });
    requestAnimationFrame(() => { sql.current?.focus(); sql.current?.setSelectionRange(start + identifier.length, start + identifier.length); });
  };
  const selectedTable = catalog.find((table) => tableQuery(table.name) === dataset.sql)?.name ?? "";
  return <div className="space-y-4">
    {onRun && <div className="space-y-2">
      <ChoiceField label={t("reports-source-table")} value={selectedTable} onChange={([name]) => {
        if (!name) return;
        const next = { ...dataset, sql: tableQuery(name), parameters: [] };
        onChange(next); onRun(next);
      }}><ChoiceOption value="">{t("reports-choose-source")}</ChoiceOption>{catalog.map((table) => <ChoiceOption key={table.name} value={table.name}>{table.name}</ChoiceOption>)}</ChoiceField>
      {catalogError && <p role="alert" className="text-sm text-destructive">{catalogError}</p>}
      <p className="text-xs text-muted-foreground">{t("reports-table-source-help")}</p>
    </div>}
    <EditorSection defaultOpen={!onRun || !selectedTable && dataset.sql !== "SELECT CAST(0 AS DECIMAL(28, 2)) AS value"} className="space-y-3" title={<>{t("reports-write-sql")}</>}>
    <div className="space-y-3">
      <div className="space-y-2"><label className="text-sm font-medium" htmlFor="report-dataset-sql">SQL</label>
        <Textarea id="report-dataset-sql" ref={sql} className="min-h-40 font-mono text-sm" aria-invalid={!!error} value={dataset.sql} onChange={(event) => update({ sql: event.target.value })} spellCheck={false} />
        <p className="text-xs text-muted-foreground">{t("reports-sql-help")}</p>
        <label className="flex items-center gap-3 text-sm">{t("reports-row-limit")}<Input className="w-28" type="number" min={1} max={10000} value={dataset.max_rows} onChange={(event) => update({ max_rows: Number(event.target.value) })} /></label>
      </div>
      <EditorSection className="space-y-2 self-start rounded-lg border p-3" title={<>{t("reports-catalog")}</>}>
        <Input aria-label={t("reports-search-fields")} placeholder={t("reports-search-fields")} value={search} onChange={(event) => setSearch(event.target.value)} />
        {catalogError && <p className="text-xs text-destructive">{catalogError}</p>}
        <div className="max-h-72 space-y-2 overflow-auto">{catalog.filter((table) => `${table.name} ${table.columns.map((column) => column.name).join(" ")}`.toLowerCase().includes(search.toLowerCase())).map((table) => <EditorSection key={table.name} title={<>{table.name}</>}><Button variant="ghost" size="sm" onClick={() => insert(table.name)}>{t("reports-insert-table")}</Button>
          {table.columns.map((column) => <button key={column.name} type="button" className="block w-full rounded px-2 py-1 text-left text-xs hover:bg-muted" onClick={() => insert(column.name)}>{column.name} <span className="text-muted-foreground">{column.field_type}</span></button>)}
        </EditorSection>)}</div>
      </EditorSection>
    </div>
    </EditorSection>
    {error && <p role="alert" className="whitespace-pre-wrap text-sm text-destructive">{error}</p>}
    {onRun && <Button className="w-full" disabled={running} onClick={() => onRun(dataset)}>{t(running ? "reports-loading-data" : "reports-load-preview")}</Button>}
    <EditorSection className="space-y-4 border-t pt-3" title={<>{t("reports-advanced")}</>}>
    <div className="space-y-4">
      <TextField label={t("reports-name")} value={dataset.title} onChange={(title) => update({ title })} />
      <TextField label={t("reports-description")} value={dataset.description} onChange={(description) => update({ description })} />
    </div>
    <section className="space-y-3"><h3 className="font-medium">{t("reports-parameters")}</h3>
      {dataset.parameters.map((parameter, index) => <div key={index} className="space-y-3 rounded-lg border p-4">
        <ParameterEditor parameter={parameter} onChange={(parameter) => update({ parameters: replaceAt(dataset.parameters, index, parameter) })} />
        <Button variant="ghost" size="sm" onClick={() => update({ parameters: dataset.parameters.filter((_, current) => current !== index) })}>{t("reports-remove-parameter")}</Button>
      </div>)}
      <Button variant="outline" disabled={dataset.parameters.length >= 32} onClick={() => update({ parameters: [...dataset.parameters, newParameter(nextKey("parameter", dataset.parameters.map((parameter) => parameter.key)))] })}>{t("reports-add-parameter")}</Button>
    </section>
    <section className="space-y-3"><h3 className="font-medium">{t("reports-result-columns")}</h3><p className="text-sm text-muted-foreground">{t("reports-columns-help")}</p>
      {dataset.columns.map((column, index) => {
        const change = (patch: Partial<typeof column>) => update({ columns: replaceAt(dataset.columns, index, { ...column, ...patch }) });
        return <div key={index} className="space-y-3 rounded-lg border p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label={t("reports-key")} value={column.key} onChange={(key) => change({ key })} />
            <TextField label={t("reports-label")} value={column.label} onChange={(label) => change({ label })} />
            <EnumField label={t("reports-data-type")} value={column.data_type} values={DataType} group="datatype" onChange={(data_type) => change({ data_type, number_format: NumberFormat.Number, currency: "", currency_field: "", fraction_digits: null })} />
            {(column.data_type === DataType.Integer || column.data_type === DataType.Decimal) && <EnumField label={t("reports-number-format")} value={column.number_format} values={NumberFormat} group="format" onChange={(number_format) => change({ number_format, currency: number_format === NumberFormat.Currency ? "EUR" : "", currency_field: "" })} />}
          </div>
          {(column.data_type === DataType.Integer || column.data_type === DataType.Decimal) && <label className="flex items-center gap-3 text-sm">{t("reports-fraction-digits")}<Input className="w-24" type="number" min={0} max={28} placeholder={t("reports-auto")} value={column.fraction_digits ?? ""} onChange={(event) => change({ fraction_digits: event.target.value === "" ? null : Number(event.target.value) })} /></label>}
          {column.number_format === NumberFormat.Currency && <div className="grid gap-3 sm:grid-cols-2">
            <TextField label={t("reports-currency-code")} value={column.currency} onChange={(currency) => change({ currency: currency.toUpperCase(), currency_field: "" })} />
            <ChoiceField label={t("reports-currency-field")} value={column.currency_field} onChange={([currency_field]) => change({ currency_field, currency: "" })}><ChoiceOption value="">{t("reports-choose-value")}</ChoiceOption>{dataset.columns.filter((candidate) => candidate.data_type === DataType.Text).map((candidate) => <ChoiceOption key={candidate.key} value={candidate.key}>{candidate.label}</ChoiceOption>)}</ChoiceField>
          </div>}
          <Button variant="ghost" size="sm" disabled={dataset.columns.length === 1} onClick={() => update({ columns: dataset.columns.filter((_, current) => current !== index) })}>{t("reports-remove-column")}</Button>
        </div>;
      })}
      <Button variant="outline" disabled={dataset.columns.length >= 128} onClick={() => update({ columns: [...dataset.columns, newColumn(nextKey("column", dataset.columns.map((column) => column.key)))] })}>{t("reports-add-column")}</Button>
    </section>
    </EditorSection>
  </div>;
}
