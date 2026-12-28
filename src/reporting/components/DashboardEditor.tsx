import { useTranslation } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { DataType, NullPolicy, Orientation, PanelKind, SortOrder, type AssetSummary, type DashboardDefinition, type DatasetSnapshot, type Panel } from "@/reporting/lib/contracts";
import { EditorTab } from "@/reporting/lib/authoring";
import { newPanel, nextKey, replaceAt } from "@/reporting/lib/designer";
import { hasActionSetup, hasPanelSetup } from "@/reporting/lib/draftChanges";
import { useReportRemoval } from "./useReportRemoval";
import { ActionEditor } from "./ActionEditor";
import { ParameterEditor } from "./ParameterEditor";
import { PeriodEditor } from "./PeriodEditor";
import { ViewPeriodSettings } from "./ViewPeriodSettings";
import { EditorSection, ChoiceOption, ChoiceField, EnumField, TextField, ToggleField } from "./EditorFields";

export function DashboardEditor({ section, profile, dashboard: d, datasets, dashboards, onChange }: { section: EditorTab; profile: string; dashboard: DashboardDefinition; datasets: DatasetSnapshot[]; dashboards: AssetSummary[]; onChange: (dashboard: DashboardDefinition) => void }) {
  const { t } = useTranslation();
  const remove = useReportRemoval(d, profile);
  const update = (change: Partial<DashboardDefinition>) => {
    const next = { ...d, ...change };
    const used = new Set([...next.panels.map((panel) => panel.dataset_id), ...next.filters.flatMap((filter) => filter.parameter.lookup ? [filter.parameter.lookup.dataset_id] : [])]);
    onChange({ ...next, dataset_versions: next.dataset_versions.filter((reference) => used.has(reference.dataset_id)) });
  };
  const datasetOptions = datasets.map((dataset) => <ChoiceOption key={dataset.dataset_id} value={dataset.dataset_id}>{dataset.dataset_id} · {dataset.definition.title}</ChoiceOption>);
  const used = new Set([...d.panels.map((panel) => panel.dataset_id), ...d.filters.flatMap((filter) => filter.parameter.lookup ? [filter.parameter.lookup.dataset_id] : [])]);
  const availableTarget = datasets.filter((dataset) => used.has(dataset.dataset_id)).flatMap((dataset) => dataset.definition.parameters.map((parameter) => ({ dataset, parameter })))
    .find(({ dataset, parameter }) => !d.filters.some((filter) => filter.targets.some((target) => target.dataset_id === dataset.dataset_id && target.parameter_key === parameter.key)));
  return <div className="space-y-6">
    {section === EditorTab.Charts && <>
    <section className="space-y-3">
      {d.panels.map((panel, index) => {
        const dataset = datasets.find((dataset) => dataset.dataset_id === panel.dataset_id)?.definition;
        const change = (patch: Partial<Panel>) => update({ panels: replaceAt(d.panels, index, { ...panel, ...patch }) });
        const field = (key: "x_field" | "series_field" | "size_field" | "sort_field", numeric = false) => <ChoiceField label={t(`reports-${key}`)} value={panel[key]} onChange={([value]) => change({ [key]: value })}><ChoiceOption value="">{t("reports-none")}</ChoiceOption>{dataset?.columns.filter((column) => !numeric || column.data_type === DataType.Integer || column.data_type === DataType.Decimal).map((column) => <ChoiceOption key={column.key} value={column.key}>{column.label}</ChoiceOption>)}</ChoiceField>;
        const cartesian = [PanelKind.Bar, PanelKind.Line, PanelKind.Area].some((kind) => kind === panel.kind);
        const measures = panel.kind !== PanelKind.Table;
        const single = !cartesian && panel.kind !== PanelKind.Scatter;
        const numeric = dataset?.columns.filter((column) => column.data_type === DataType.Integer || column.data_type === DataType.Decimal) ?? [];
        return <EditorSection key={panel.id} defaultOpen={index === 0} className="space-y-3 rounded-xl border p-4" title={<>{panel.title}</>}>
          <div className="space-y-3">
            <EnumField label={t("reports-chart-kind")} value={panel.kind} values={PanelKind} group="chart" onChange={(kind) => {
              const x = panel.x_field || (kind === PanelKind.Scatter ? numeric[0]?.key : dataset?.columns.find((column) => !numeric.includes(column))?.key ?? dataset?.columns[0]?.key) || "";
              const values = panel.y_fields.length ? panel.y_fields : [numeric.find((column) => column.key !== x)?.key ?? numeric[0]?.key].filter((key): key is string => !!key);
              change({ kind, x_field: x, y_fields: [PanelKind.Bar, PanelKind.Line, PanelKind.Area, PanelKind.Scatter, PanelKind.Table].some((value) => value === kind) ? values : values.slice(0, 1) });
            }} />
            {measures && panel.kind !== PanelKind.Kpi && panel.kind !== PanelKind.Gauge && field("x_field", panel.kind === PanelKind.Scatter)}
            {panel.kind === PanelKind.Heatmap && field("series_field")}
            {measures && <ChoiceField label={t("reports-measures")} value={single || panel.y_fields.length <= 1 ? panel.y_fields[0] ?? "" : panel.y_fields} multiple={!single && panel.y_fields.length > 1} onChange={(y_fields) => change({ y_fields: y_fields.filter(Boolean) })}>{(single || panel.y_fields.length <= 1) && <ChoiceOption value="">{t("reports-choose-value")}</ChoiceOption>}{dataset?.columns.filter((column) => column.data_type === DataType.Integer || column.data_type === DataType.Decimal).map((column) => <ChoiceOption key={column.key} value={column.key}>{column.label}</ChoiceOption>)}</ChoiceField>}
            {panel.kind === PanelKind.Scatter && field("size_field", true)}
          </div>
          <EditorSection className="space-y-3 border-t pt-3" title={<>{t("reports-advanced")}</>}>
          <div className="space-y-3">
            <TextField label={t("reports-name")} value={panel.title} onChange={(title) => change({ title })} />
            <TextField label={t("reports-description")} value={panel.description} onChange={(description) => change({ description })} />
            {datasets.length > 1 && <ChoiceField label={t("reports-query")} value={panel.dataset_id} onChange={([dataset_id]) => change({ dataset_id, x_field: "", y_fields: [], series_field: "", size_field: "", table_fields: [], sort_field: "" })}>{datasetOptions}</ChoiceField>}
            {cartesian && field("series_field")}
            {cartesian && <ChoiceField label={t("reports-measures")} value={panel.y_fields} multiple onChange={(y_fields) => change({ y_fields })}>{numeric.map((column) => <ChoiceOption key={column.key} value={column.key}>{column.label}</ChoiceOption>)}</ChoiceField>}
            {panel.kind === PanelKind.Table && <ChoiceField label={t("reports-table-fields")} value={panel.table_fields} multiple onChange={(table_fields) => change({ table_fields })}>{dataset?.columns.map((column) => <ChoiceOption key={column.key} value={column.key}>{column.label}</ChoiceOption>)}</ChoiceField>}
          </div>
          <ChoiceField label={t("reports-panel-width")} value={String(panel.width)} onChange={([width]) => change({ width: Number(width) })}>
            {![4, 6, 12].includes(panel.width) && <ChoiceOption value={panel.width}>{t("reports-layout-current")} ({panel.width})</ChoiceOption>}
            <ChoiceOption value="4">{t("reports-layout-small")}</ChoiceOption><ChoiceOption value="6">{t("reports-layout-medium")}</ChoiceOption><ChoiceOption value="12">{t("reports-layout-wide")}</ChoiceOption>
          </ChoiceField>
          <EditorSection className="space-y-3" title={<>{t("reports-appearance")}</>}><div className="space-y-3">
            {(cartesian || panel.kind === PanelKind.Waterfall) && <EnumField label={t("reports-orientation")} value={panel.orientation} values={Orientation} group="orientation" onChange={(orientation) => change({ orientation })} />}
            <EnumField label={t("reports-sort-order")} value={panel.sort_order} values={SortOrder} group="sort" onChange={(sort_order) => change({ sort_order })} />{field("sort_field")}
            {measures && <EnumField label={t("reports-null-policy")} value={panel.null_policy} values={NullPolicy} group="null" onChange={(null_policy) => change({ null_policy })} />}
            <TextField label={t("reports-colors")} value={panel.colors.join(", ")} onChange={(value) => change({ colors: value ? value.split(",").map((color) => color.trim()) : [] })} placeholder="#2563eb, #0d9488" />
          </div>
          <div className="flex flex-wrap gap-4">{cartesian && <ToggleField label={t("reports-stacked")} value={panel.stacked} onChange={(stacked) => change({ stacked })} />}<ToggleField label={t("reports-show-legend")} value={panel.show_legend} onChange={(show_legend) => change({ show_legend })} /><ToggleField label={t("reports-show-labels")} value={panel.show_labels} onChange={(show_labels) => change({ show_labels })} /></div>
          <div className="space-y-3">{(["height", ...(measures ? ["axis_min", "axis_max"] as const : [])] as const).map((key) => <label key={key} className="space-y-1 text-sm">{t(`reports-${key}`)}<Input type="number" value={panel[key] ?? ""} onChange={(event) => change({ [key]: event.target.value === "" && key.startsWith("axis_") ? null : Number(event.target.value) })} /></label>)}</div>
          </EditorSection>
          <EditorSection className="space-y-3" title={<>{t("reports-click-actions")}</>}><div className="space-y-3">{panel.actions.map((action, actionIndex) => <div key={actionIndex}><ActionEditor profile={profile} action={action} columns={dataset?.columns ?? []} dashboard={d} dashboards={dashboards} onChange={(action) => change({ actions: replaceAt(panel.actions, actionIndex, action) })} /><Button variant="ghost" size="sm" onClick={() =>
            remove(hasActionSetup(action, t("reports-new-action")), t("reports-remove-action"), action.label || panel.title,
              () => change({ actions: panel.actions.filter((_, current) => current !== actionIndex) }))}>{t("reports-remove-action")}</Button></div>)}
            <Button variant="outline" disabled={panel.actions.length >= 8} onClick={() => change({ actions: [...panel.actions, { label: t("reports-new-action"), target: { Filter: { bindings: [] } } }] })}>{t("reports-add-action")}</Button>
          </div>
          </EditorSection>
          <div className="flex flex-wrap gap-2"><Button variant="ghost" disabled={d.panels.length >= 32} onClick={() => update({ panels: [...d.panels, { ...structuredClone(panel), id: newPanel(panel.dataset_id, panel.title).id, title: t("reports-copy-name", { name: panel.title }) }] })}>{t("reports-duplicate-chart")}</Button><Button variant="ghost" disabled={index === 0} onClick={() => { const panels = [...d.panels]; [panels[index - 1], panels[index]] = [panels[index], panels[index - 1]]; update({ panels }); }}>{t("reports-move-up")}</Button>
            <Button variant="ghost" disabled={index === d.panels.length - 1} onClick={() => { const panels = [...d.panels]; [panels[index + 1], panels[index]] = [panels[index], panels[index + 1]]; update({ panels }); }}>{t("reports-move-down")}</Button>
            <Button variant="ghost" disabled={d.panels.length === 1} onClick={() =>
              remove(hasPanelSetup(panel, t("reports-new-panel"), datasets[0]?.dataset_id ?? ""), t("reports-remove-panel"), panel.title || panel.id,
                () => update({ panels: d.panels.filter((_, current) => current !== index) }))}>{t("reports-remove-panel")}</Button></div>
          </EditorSection>
        </EditorSection>;
      })}
      <EditorSection className="space-y-3 border-t pt-3" title={<>{t("reports-advanced-panels")}</>}>
      <label className="flex flex-wrap items-center gap-3 text-sm">{t("reports-refresh-seconds")}<Input className="w-28" type="number" min={0} max={86400} value={d.refresh_seconds} onChange={(event) => update({ refresh_seconds: Number(event.target.value) })} /></label>
      <Button variant="outline" disabled={!datasets.length || d.panels.length >= 32} onClick={() => update({ panels: [...d.panels, newPanel(datasets[0].dataset_id, t("reports-new-panel"))] })}>{t("reports-add-panel")}</Button>
      </EditorSection>
    </section>
    </>}
    {section === EditorTab.Controls && <>
    <section className="space-y-3">
      <h3 className="font-medium">{t("reports-view-period")}</h3>
      {d.queries.filter((query) => d.panels.some((panel) => panel.dataset_id === query.key)).map((query) => <div key={query.key} className="space-y-2">
        {d.queries.length > 1 && <h4 className="text-sm font-medium">{query.definition.title || query.key}</h4>}
        <ViewPeriodSettings profile={profile} dataset={query.definition} onChange={(change) => update({ queries: d.queries.map((item) => item.key === query.key ? { ...item, definition: { ...item.definition, ...change } } : item) })} />
      </div>)}
    </section>
    {d.period && <EditorSection title={t("reports-defined-period")}><PeriodEditor dashboard={d} onChange={(period) => update({ period })} /></EditorSection>}
    <section className="space-y-3"><h3 className="font-medium">{t("reports-dashboard-filters")}</h3>
      {d.filters.map((filter, index) => <div key={index} className="space-y-3 rounded-lg border p-4"><ParameterEditor parameter={filter.parameter} datasets={datasets} onChange={(parameter) => update({ filters: replaceAt(d.filters, index, { ...filter, parameter }) })} />
        <ToggleField label={t("reports-primary-filter")} value={filter.primary} onChange={(primary) => update({ filters: replaceAt(d.filters, index, { ...filter, primary }) })} />
        <div className="space-y-2"><h4 className="text-sm font-medium">{t("reports-filter-targets")}</h4>{datasets.filter((dataset) => used.has(dataset.dataset_id)).flatMap((dataset) => dataset.definition.parameters.filter((parameter) => parameter.data_type === filter.parameter.data_type && parameter.multiple === filter.parameter.multiple).map((parameter) => {
          const checked = filter.targets.some((target) => target.dataset_id === dataset.dataset_id && target.parameter_key === parameter.key);
          return <ToggleField key={`${dataset.dataset_id}:${parameter.key}`} label={`${dataset.definition.title} · ${parameter.label}`} disabled={d.filters.some((other, otherIndex) => otherIndex !== index && other.targets.some((target) => target.dataset_id === dataset.dataset_id && target.parameter_key === parameter.key))} value={checked} onChange={(value) => update({ filters: replaceAt(d.filters, index, { ...filter, targets: value ? [...filter.targets, { dataset_id: dataset.dataset_id, parameter_key: parameter.key }] : filter.targets.filter((target) => target.dataset_id !== dataset.dataset_id || target.parameter_key !== parameter.key) }) })} />;
        }))}</div>
        <Button variant="ghost" onClick={() => remove(true, t("reports-remove-filter"), filter.parameter.label || filter.parameter.key,
          () => update({ filters: d.filters.filter((_, current) => current !== index) }))}>{t("reports-remove-filter")}</Button>
      </div>)}
      <Button variant="outline" disabled={d.filters.length >= 32 || !availableTarget} onClick={() => {
        if (!availableTarget) return;
        const { dataset, parameter } = availableTarget;
        update({ filters: [...d.filters, { parameter: { ...structuredClone(parameter), key: nextKey("filter", d.filters.map((filter) => filter.parameter.key)) }, targets: [{ dataset_id: dataset.dataset_id, parameter_key: parameter.key }], primary: false }] });
      }}>{t("reports-add-filter")}</Button>
    </section>
    </>}
  </div>;
}
