import { useEffect, useState } from "react";
import { reportingApi } from "@/reporting/api";
import { useTranslation, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { DataType, ReadMode, type AssetSummary, type DashboardDefinition, type DatasetColumn, type PanelAction, type Parameter } from "@/reporting/lib/contracts";
import { replaceAt } from "@/reporting/lib/designer";
import { ChoiceOption, ChoiceField, TextField } from "./EditorFields";

export function ActionEditor({ profile, action, columns, dashboard, dashboards, onChange }: { profile: string; action: PanelAction; columns: DatasetColumn[]; dashboard: DashboardDefinition; dashboards: AssetSummary[]; onChange: (action: PanelAction) => void }) {
  const { t } = useTranslation();
  const [targetFilters, setTargetFilters] = useState<Parameter[]>([]);
  const [error, setError] = useState("");
  const targetId = "Dashboard" in action.target ? action.target.Dashboard.dashboard_id : "";
  useEffect(() => {
    let current = true;
    setTargetFilters([]); setError("");
    if (targetId) void reportingApi.getReportAsset({ profile_name: profile, asset_id: targetId }, ReadMode.Published).then((asset) => {
      if (current && "Dashboard" in asset.definition.content) setTargetFilters(asset.definition.content.Dashboard.filters.map((filter) => filter.parameter));
    }).catch((error) => { if (current) setError(translateError(error)); });
    return () => { current = false; };
  }, [profile, targetId]);
  const target = action.target;
  const kind = "Filter" in target ? "Filter" : "Record" in target ? "Record" : "Dashboard";
  const bindings = "Filter" in target ? target.Filter.bindings : "Dashboard" in target ? target.Dashboard.bindings : [];
  const filters = "Filter" in target ? dashboard.filters.map((filter) => filter.parameter) : targetFilters;
  const setBindings = (next: typeof bindings) => {
    if ("Filter" in target) onChange({ ...action, target: { Filter: { bindings: next } } });
    if ("Dashboard" in target) onChange({ ...action, target: { Dashboard: { ...target.Dashboard, bindings: next } } });
  };
  return <div className="space-y-3 rounded-md bg-muted p-3">
    <div className="layout-fields grid gap-3"><TextField label={t("reports-action-label")} value={action.label} onChange={(label) => onChange({ ...action, label })} />
      <ChoiceField label={t("reports-action-kind")} value={kind} onChange={([kind]) => {
        if (kind === "Filter") onChange({ ...action, target: { Filter: { bindings: [] } } });
        if (kind === "Record") onChange({ ...action, target: { Record: { table_name: "", id_field: "" } } });
        if (kind === "Dashboard") onChange({ ...action, target: { Dashboard: { dashboard_id: "", bindings: [] } } });
      }}><ChoiceOption value="Filter">{t("reports-action-filter")}</ChoiceOption><ChoiceOption value="Record">{t("reports-action-record")}</ChoiceOption><ChoiceOption value="Dashboard">{t("reports-action-dashboard")}</ChoiceOption></ChoiceField>
    </div>
    {"Record" in target ? <div className="layout-fields grid gap-3">
      <TextField label={t("reports-record-table")} value={target.Record.table_name} onChange={(table_name) => onChange({ ...action, target: { Record: { ...target.Record, table_name } } })} />
      <ChoiceField label={t("reports-record-id")} value={target.Record.id_field} onChange={([id_field]) => onChange({ ...action, target: { Record: { ...target.Record, id_field } } })}><ChoiceOption value="">{t("reports-choose-value")}</ChoiceOption>{columns.filter((column) => column.data_type === DataType.Integer).map((column) => <ChoiceOption key={column.key} value={column.key}>{column.label}</ChoiceOption>)}</ChoiceField>
    </div> : <>
      {"Dashboard" in target && <ChoiceField label={t("reports-target-dashboard")} value={target.Dashboard.dashboard_id} onChange={([dashboard_id]) => onChange({ ...action, target: { Dashboard: { dashboard_id, bindings: [] } } })}><ChoiceOption value="">{t("reports-choose-value")}</ChoiceOption>{dashboards.map((dashboard) => <ChoiceOption key={dashboard.id} value={dashboard.id}>{dashboard.title}</ChoiceOption>)}</ChoiceField>}
      {error && <p className="text-sm text-destructive-text">{error}</p>}
      {bindings.map((binding, index) => <div key={index} className="layout-fields grid items-end gap-2">
        <ChoiceField label={t("reports-target-filter")} value={binding.filter_key} onChange={([filter_key]) => setBindings(replaceAt(bindings, index, { filter_key, column_key: "" }))}><ChoiceOption value="">{t("reports-choose-value")}</ChoiceOption>{filters.map((filter) => <ChoiceOption key={filter.key} value={filter.key}>{filter.label}</ChoiceOption>)}</ChoiceField>
        <ChoiceField label={t("reports-source-field")} value={binding.column_key} onChange={([column_key]) => setBindings(replaceAt(bindings, index, { ...binding, column_key }))}><ChoiceOption value="">{t("reports-choose-value")}</ChoiceOption>{columns.filter((column) => column.data_type === filters.find((filter) => filter.key === binding.filter_key)?.data_type).map((column) => <ChoiceOption key={column.key} value={column.key}>{column.label}</ChoiceOption>)}</ChoiceField>
        <Button variant="ghost" onClick={() => setBindings(bindings.filter((_, current) => current !== index))}>{t("reports-remove")}</Button>
      </div>)}
      <Button variant="outline" size="sm" disabled={!filters.length || bindings.length >= 32} onClick={() => setBindings([...bindings, { filter_key: "", column_key: "" }])}>{t("reports-add-binding")}</Button>
    </>}
  </div>;
}
