import { useTranslation } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Capability, DataType, NullPolicy, Orientation, PanelKind, SortOrder, type AssetSummary, type DashboardDefinition, type DatasetSnapshot, type Panel } from "@/lib/reporting/contracts";
import { EditorTab } from "@/lib/reporting/authoring";
import { newPanel, nextKey, replaceAt } from "@/lib/reporting/designer";
import { ActionEditor } from "./ActionEditor";
import { ParameterEditor } from "./ParameterEditor";
import { PeriodEditor } from "./PeriodEditor";
import { ChoiceField, EnumField, TextField, ToggleField } from "./EditorFields";

export function DashboardEditor({ section, profile, dashboard: d, datasets, dashboards, roles, users, onChange }: { section: EditorTab; profile: string; dashboard: DashboardDefinition; datasets: DatasetSnapshot[]; dashboards: AssetSummary[]; roles: string[]; users: { id: string; username: string }[]; onChange: (dashboard: DashboardDefinition) => void }) {
  const { t } = useTranslation();
  const update = (change: Partial<DashboardDefinition>) => {
    const next = { ...d, ...change };
    const used = new Set([...next.panels.map((panel) => panel.dataset_id), ...next.filters.flatMap((filter) => filter.parameter.lookup ? [filter.parameter.lookup.dataset_id] : [])]);
    onChange({ ...next, dataset_versions: next.dataset_versions.filter((reference) => used.has(reference.dataset_id)) });
  };
  const datasetOptions = datasets.map((dataset) => <option key={dataset.dataset_id} value={dataset.dataset_id}>{dataset.dataset_id} · {dataset.definition.title}</option>);
  const used = new Set([...d.panels.map((panel) => panel.dataset_id), ...d.filters.flatMap((filter) => filter.parameter.lookup ? [filter.parameter.lookup.dataset_id] : [])]);
  const availableTarget = datasets.filter((dataset) => used.has(dataset.dataset_id)).flatMap((dataset) => dataset.definition.parameters.map((parameter) => ({ dataset, parameter })))
    .find(({ dataset, parameter }) => !d.filters.some((filter) => filter.targets.some((target) => target.dataset_id === dataset.dataset_id && target.parameter_key === parameter.key)));
  return <div className="space-y-6">
    {section === EditorTab.Charts && <>
    <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm">{t("reports-advanced")}</summary>
      <label className="mt-3 flex items-center gap-3 text-sm">{t("reports-refresh-seconds")}<Input className="w-28" type="number" min={0} max={86400} value={d.refresh_seconds} onChange={(event) => update({ refresh_seconds: Number(event.target.value) })} /></label>
    </details>
    <section className="space-y-3"><h3 className="font-medium">{t("reports-panels")}</h3>
      {d.panels.map((panel, index) => {
        const dataset = datasets.find((dataset) => dataset.dataset_id === panel.dataset_id)?.definition;
        const change = (patch: Partial<Panel>) => update({ panels: replaceAt(d.panels, index, { ...panel, ...patch }) });
        const field = (key: "x_field" | "series_field" | "size_field" | "sort_field", numeric = false) => <ChoiceField label={t(`reports-${key}`)} value={panel[key]} onChange={([value]) => change({ [key]: value })}><option value="">{t("reports-none")}</option>{dataset?.columns.filter((column) => !numeric || column.data_type === DataType.Integer || column.data_type === DataType.Decimal).map((column) => <option key={column.key} value={column.key}>{column.label}</option>)}</ChoiceField>;
        const cartesian = [PanelKind.Bar, PanelKind.Line, PanelKind.Area].some((kind) => kind === panel.kind);
        const measures = panel.kind !== PanelKind.Table;
        const single = !cartesian && panel.kind !== PanelKind.Scatter;
        return <details key={panel.id} open={index === 0} className="space-y-3 rounded-xl border p-4"><summary className="cursor-pointer font-medium">{panel.title}</summary>
          <div className="grid gap-3 md:grid-cols-3"><TextField label={t("reports-name")} value={panel.title} onChange={(title) => change({ title })} /><TextField label={t("reports-description")} value={panel.description} onChange={(description) => change({ description })} />
            <ChoiceField label={t("reports-query")} value={panel.dataset_id} onChange={([dataset_id]) => change({ dataset_id })}>{datasetOptions}</ChoiceField>
            <EnumField label={t("reports-chart-kind")} value={panel.kind} values={PanelKind} group="chart" onChange={(kind) => change({ kind, y_fields: [PanelKind.Bar, PanelKind.Line, PanelKind.Area, PanelKind.Scatter, PanelKind.Table].some((value) => value === kind) ? panel.y_fields : panel.y_fields.slice(0, 1) })} />
            {measures && panel.kind !== PanelKind.Kpi && panel.kind !== PanelKind.Gauge && field("x_field", panel.kind === PanelKind.Scatter)}
            {(cartesian || panel.kind === PanelKind.Heatmap) && field("series_field")}
            {measures && <ChoiceField label={t("reports-measures")} value={single ? panel.y_fields[0] ?? "" : panel.y_fields} multiple={!single} onChange={(y_fields) => change({ y_fields: y_fields.filter(Boolean) })}>{single && <option value="">{t("reports-choose-value")}</option>}{dataset?.columns.filter((column) => column.data_type === DataType.Integer || column.data_type === DataType.Decimal).map((column) => <option key={column.key} value={column.key}>{column.label}</option>)}</ChoiceField>}
            {panel.kind === PanelKind.Scatter && field("size_field", true)}
            {panel.kind === PanelKind.Table && <ChoiceField label={t("reports-table-fields")} value={panel.table_fields} multiple onChange={(table_fields) => change({ table_fields })}>{dataset?.columns.map((column) => <option key={column.key} value={column.key}>{column.label}</option>)}</ChoiceField>}
          </div>
          <ChoiceField label={t("reports-panel-width")} value={String(panel.width)} onChange={([width]) => change({ width: Number(width) })}>
            {![4, 6, 12].includes(panel.width) && <option value={panel.width}>{t("reports-layout-current")} ({panel.width})</option>}
            <option value="4">{t("reports-layout-small")}</option><option value="6">{t("reports-layout-medium")}</option><option value="12">{t("reports-layout-wide")}</option>
          </ChoiceField>
          <details className="space-y-3"><summary className="cursor-pointer text-sm">{t("reports-appearance")}</summary><div className="grid gap-3 md:grid-cols-3">
            {(cartesian || panel.kind === PanelKind.Waterfall) && <EnumField label={t("reports-orientation")} value={panel.orientation} values={Orientation} group="orientation" onChange={(orientation) => change({ orientation })} />}
            <EnumField label={t("reports-sort-order")} value={panel.sort_order} values={SortOrder} group="sort" onChange={(sort_order) => change({ sort_order })} />{field("sort_field")}
            {measures && <EnumField label={t("reports-null-policy")} value={panel.null_policy} values={NullPolicy} group="null" onChange={(null_policy) => change({ null_policy })} />}
            <TextField label={t("reports-colors")} value={panel.colors.join(", ")} onChange={(value) => change({ colors: value ? value.split(",").map((color) => color.trim()) : [] })} placeholder="#2563eb, #0d9488" />
          </div>
          <div className="flex flex-wrap gap-4">{cartesian && <ToggleField label={t("reports-stacked")} value={panel.stacked} onChange={(stacked) => change({ stacked })} />}<ToggleField label={t("reports-show-legend")} value={panel.show_legend} onChange={(show_legend) => change({ show_legend })} /><ToggleField label={t("reports-show-labels")} value={panel.show_labels} onChange={(show_labels) => change({ show_labels })} /></div>
          <div className="grid gap-3 md:grid-cols-4">{(["height", ...(measures ? ["axis_min", "axis_max"] as const : [])] as const).map((key) => <label key={key} className="space-y-1 text-sm">{t(`reports-${key}`)}<Input type="number" value={panel[key] ?? ""} onChange={(event) => change({ [key]: event.target.value === "" && key.startsWith("axis_") ? null : Number(event.target.value) })} /></label>)}</div>
          </details>
          <details className="space-y-3"><summary className="cursor-pointer text-sm">{t("reports-click-actions")}</summary><div className="space-y-3">{panel.actions.map((action, actionIndex) => <div key={actionIndex}><ActionEditor profile={profile} action={action} columns={dataset?.columns ?? []} dashboard={d} dashboards={dashboards} onChange={(action) => change({ actions: replaceAt(panel.actions, actionIndex, action) })} /><Button variant="ghost" size="sm" onClick={() => change({ actions: panel.actions.filter((_, current) => current !== actionIndex) })}>{t("reports-remove-action")}</Button></div>)}
            <Button variant="outline" disabled={panel.actions.length >= 8} onClick={() => change({ actions: [...panel.actions, { label: t("reports-new-action"), target: { Filter: { bindings: [] } } }] })}>{t("reports-add-action")}</Button>
          </div>
          </details>
          <div className="flex flex-wrap gap-2"><Button variant="ghost" disabled={d.panels.length >= 32} onClick={() => update({ panels: [...d.panels, { ...structuredClone(panel), id: newPanel(panel.dataset_id, panel.title).id, title: t("reports-copy-name", { name: panel.title }) }] })}>{t("reports-duplicate-chart")}</Button><Button variant="ghost" disabled={index === 0} onClick={() => { const panels = [...d.panels]; [panels[index - 1], panels[index]] = [panels[index], panels[index - 1]]; update({ panels }); }}>{t("reports-move-up")}</Button>
            <Button variant="ghost" disabled={index === d.panels.length - 1} onClick={() => { const panels = [...d.panels]; [panels[index + 1], panels[index]] = [panels[index], panels[index + 1]]; update({ panels }); }}>{t("reports-move-down")}</Button>
            <Button variant="ghost" disabled={d.panels.length === 1} onClick={() => update({ panels: d.panels.filter((_, current) => current !== index) })}>{t("reports-remove-panel")}</Button></div>
        </details>;
      })}
      <Button variant="outline" disabled={!datasets.length || d.panels.length >= 32} onClick={() => update({ panels: [...d.panels, newPanel(datasets[0].dataset_id, t("reports-new-panel"))] })}>{t("reports-add-panel")}</Button>
    </section>
    </>}
    {section === EditorTab.Controls && <>
    <PeriodEditor dashboard={d} onChange={(period) => update({ period })} />
    <section className="space-y-3"><h3 className="font-medium">{t("reports-dashboard-filters")}</h3>
      {d.filters.map((filter, index) => <div key={index} className="space-y-3 rounded-lg border p-4"><ParameterEditor parameter={filter.parameter} datasets={datasets} onChange={(parameter) => update({ filters: replaceAt(d.filters, index, { ...filter, parameter }) })} />
        <ToggleField label={t("reports-primary-filter")} value={filter.primary} onChange={(primary) => update({ filters: replaceAt(d.filters, index, { ...filter, primary }) })} />
        <div className="space-y-2"><h4 className="text-sm font-medium">{t("reports-filter-targets")}</h4>{datasets.filter((dataset) => used.has(dataset.dataset_id)).flatMap((dataset) => dataset.definition.parameters.filter((parameter) => parameter.data_type === filter.parameter.data_type && parameter.multiple === filter.parameter.multiple).map((parameter) => {
          const checked = filter.targets.some((target) => target.dataset_id === dataset.dataset_id && target.parameter_key === parameter.key);
          return <ToggleField key={`${dataset.dataset_id}:${parameter.key}`} label={`${dataset.definition.title} · ${parameter.label}`} disabled={d.filters.some((other, otherIndex) => otherIndex !== index && other.targets.some((target) => target.dataset_id === dataset.dataset_id && target.parameter_key === parameter.key))} value={checked} onChange={(value) => update({ filters: replaceAt(d.filters, index, { ...filter, targets: value ? [...filter.targets, { dataset_id: dataset.dataset_id, parameter_key: parameter.key }] : filter.targets.filter((target) => target.dataset_id !== dataset.dataset_id || target.parameter_key !== parameter.key) }) })} />;
        }))}</div>
        <Button variant="ghost" onClick={() => update({ filters: d.filters.filter((_, current) => current !== index) })}>{t("reports-remove-filter")}</Button>
      </div>)}
      <Button variant="outline" disabled={d.filters.length >= 32 || !availableTarget} onClick={() => {
        if (!availableTarget) return;
        const { dataset, parameter } = availableTarget;
        update({ filters: [...d.filters, { parameter: { ...structuredClone(parameter), key: nextKey("filter", d.filters.map((filter) => filter.parameter.key)) }, targets: [{ dataset_id: dataset.dataset_id, parameter_key: parameter.key }], primary: false }] });
      }}>{t("reports-add-filter")}</Button>
    </section>
    </>}
    {section === EditorTab.Access && <section className="space-y-3"><h3 className="font-medium">{t("reports-access")}</h3><p className="text-sm text-muted-foreground">{t("reports-access-help")}</p>
      {d.grants.map((grant, index) => {
        const role = "Role" in grant.subject;
        return <div key={index} className="space-y-3 rounded-lg border p-4"><div className="grid gap-3 md:grid-cols-2">
          <ChoiceField label={t("reports-grant-kind")} value={role ? "Role" : "UserId"} onChange={([kind]) => update({ grants: replaceAt(d.grants, index, { ...grant, subject: kind === "Role" ? { Role: "" } : { UserId: "" } }) })}><option value="Role">{t("reports-role")}</option><option value="UserId">{t("reports-user")}</option></ChoiceField>
          <ChoiceField label={t(role ? "reports-role" : "reports-user")} value={"Role" in grant.subject ? grant.subject.Role : grant.subject.UserId} onChange={([value]) => update({ grants: replaceAt(d.grants, index, { ...grant, subject: role ? { Role: value } : { UserId: value } }) })}><option value="">{t("reports-choose-value")}</option>{role ? roles.map((role) => <option key={role} value={role}>{role}</option>) : users.map((user) => <option key={user.id} value={user.id}>{user.username}</option>)}</ChoiceField>
        </div><div className="flex flex-wrap gap-4">{Object.entries(Capability).map(([name, capability]) => <ToggleField key={capability} label={t(`reports-capability-${name.toLowerCase()}`)} disabled={capability === Capability.View} value={grant.capabilities.includes(capability)} onChange={(value) => update({ grants: replaceAt(d.grants, index, { ...grant, capabilities: [...new Set([Capability.View, ...(value ? [...grant.capabilities, capability] : grant.capabilities.filter((item) => item !== capability))])] }) })} />)}</div>
          <Button variant="ghost" onClick={() => update({ grants: d.grants.filter((_, current) => current !== index) })}>{t("reports-remove-grant")}</Button>
        </div>;
      })}
      <Button variant="outline" disabled={d.grants.length >= 200} onClick={() => update({ grants: [...d.grants, { subject: { Role: roles[0] ?? "" }, capabilities: [Capability.View] }] })}>{t("reports-add-grant")}</Button>
    </section>}
  </div>;
}
