import { NumberFormat, type DatasetDefinition, type Panel, type PanelAction, type PanelPreference, type ReportQuery } from "./contracts.ts";
import { newDataset, newPanel } from "./designer.ts";
import { readGuidedQuery } from "./guidedQuery.ts";

export const initialSql = 'SELECT *\nFROM "my_table"\nLIMIT 100;';

export function hasCustomSql(sql: string, catalog: readonly { starterQuery: string }[]) {
  const text = sql.trim();
  return !!text && text !== initialSql && !catalog.some(table => table.starterQuery === text);
}

export function hasQuerySetup(query: ReportQuery) {
  const initial = newDataset(query.key).content;
  return "Dataset" in initial && JSON.stringify(initial.Dataset) !== JSON.stringify(query.definition);
}

export function replacesQuerySetup(dataset: DatasetDefinition) {
  if (dataset.parameters.length) return true;
  if (!dataset.sql.trim()) return !!dataset.columns.length;
  const guided = readGuidedQuery(dataset.sql);
  if (!guided) {
    const initial = newDataset(dataset.title).content;
    return !("Dataset" in initial) || initial.Dataset.sql !== dataset.sql
      || JSON.stringify(initial.Dataset.columns) !== JSON.stringify(dataset.columns);
  }
  return !!(guided.filters.length || guided.columns.length || guided.groups.length || guided.totals.length)
    || dataset.columns.some(column => column.label !== column.key || column.currency || column.currency_field
      || column.fraction_digits != null || column.number_format !== NumberFormat.Number);
}

export function hasPanelSetup(panel: Panel, placeholder: string, firstQuery: string) {
  const initial = newPanel(firstQuery, placeholder);
  return JSON.stringify({ ...initial, id: panel.id }) !== JSON.stringify(panel);
}

export function hasActionSetup(action: PanelAction, placeholder: string) {
  return action.label !== placeholder || !("Filter" in action.target) || !!action.target.Filter.bindings.length;
}

export function changedPanelCount(panels: Panel[], layout: PanelPreference[]) {
  return layout.filter((item, index) => {
    const panel = panels[index];
    return item.hidden || panel?.id !== item.panel_id || panel.width !== item.width || panel.height !== item.height;
  }).length;
}
