import { translate as tr } from "@/i18n";
import { formatFieldValue } from "@/shared/temporal/temporal";
import type { MapGraph, MapRow } from "./canvasTypes";
import type { MapColumn, MapRow as SourceRow, MapTable } from "./data";

export const ROOT = "root";
export const MAX_NODES = 24;
export const MAX_EDGES = 3000;
export const MAX_EXTRA_RELATIONS = 20;
export const fieldId = (node: string, field: string) => node + ":" + encodeURIComponent(field);
export const branchId = (parent: string, ...parts: unknown[]) => parent + "/" + encodeURIComponent(JSON.stringify(parts));

export type RecordData = Pick<SourceRow, "id" | "data" | "links" | "overrides" | "revision"> & {
  expected?: Record<string, string>;
};
type Binding = { local: string; remote?: string; output?: boolean };
export type Relationship = {
  path: string;
  kind: "link" | "children" | "definition";
  table: string;
  link?: string;
  profile?: string;
  projection?: string;
  copied?: boolean;
  copiedColumn?: string;
  bindings: Binding[];
};

/** A relation's path includes its role. Buyer and seller can point to the same table. */
export function relationships(
  node: string, columns: MapColumn[], incoming: Array<{ table: MapTable; link: string }>,
  manual: ReadonlySet<string>, connect: (from: string, to: string) => void,
) {
  const byName = new Map(columns.map(c => [c.name, c]));
  const groups = new Map<string, Relationship>();
  const covered = new Set<string>();
  function add(input: Omit<Relationship, "path" | "bindings">, binding?: Binding) {
    const path = branchId(node, input.kind, input.profile, input.table, input.link, !!input.copied, input.copiedColumn);
    let group = groups.get(path);
    if (!group) {
      group = { ...input, path, bindings: [] };
      groups.set(path, group);
    }
    if (binding) group.bindings.push(binding);
    if (input.kind === "children") covered.add(JSON.stringify([input.table, input.link]));
  }
  function same(from: string, to: string) {
    if (byName.has(from) && byName.has(to) && !manual.has(to)) connect(fieldId(node, from), fieldId(node, to));
  }
  for (const column of columns) {
    const local = column.name;
    if (column.link_target) {
      add({ kind: "link", table: column.link_target, link: local, copied: column.link_mode === "copied" }, { local });
    }
    const source = column.linked_value;
    if (source && !manual.has(local)) {
      const link = byName.get(source.link_column);
      const table = source.source_table ?? link?.link_target;
      const copied = (source.mode ?? link?.link_mode) === "copied";
      if (table) add({ kind: "link", table, link: source.link_column, copied,
        copiedColumn: copied ? local : undefined }, { local, remote: source.source_column });
    }
    const child = column.child_reference;
    if (child) add({ kind: "children", table: child.table, profile: child.profile || undefined,
      link: child.link_column || undefined }, { local });
    if (!manual.has(local)) column.script?.inputs.forEach((input, index) => {
      switch (input.kind) {
        case "this_row":
          same(input.column, local);
          break;
        case "linked_column":
          add({ kind: "link", table: input.target_table, link: input.link_column,
            copied: byName.get(input.link_column)?.link_mode === "copied" }, { local, remote: input.column });
          break;
        case "related_aggregate": {
          const target = column.aggregateTargets?.[index];
          if (!target) break;
          add({ kind: target === input.via_table ? "children" : "definition",
            table: target, projection: input.column ?? undefined }, { local, remote: input.column ?? undefined });
          break;
        }
        case "quantity_effect":
          add({ kind: "definition", table: input.target_table }, { local, remote: input.column, output: true });
          break;
      }
    });
    for (const source of column.ledger_sources ?? []) {
      add({ kind: "children", table: source.table, link: source.link_column, projection: source.column },
        { local, remote: source.column });
    }
    for (const target of column.ledger_targets ?? []) {
      add({ kind: "link", table: target.target_table, link: target.link_column,
        copied: byName.get(target.link_column)?.link_mode === "copied" }, { local, remote: target.target_column, output: true });
    }
  }
  for (const { table, link } of incoming) {
    if (covered.has(JSON.stringify([table.table, link])) || covered.has(JSON.stringify([table.table, undefined]))) continue;
    add({ kind: "children", table: table.table, profile: table.profile, link });
  }
  const result: Relationship[] = [];
  for (const group of groups.values()) {
    // Keep distinct ports per projected column, with one shared page read for the group.
    const projections = [...new Set(group.bindings.map(binding => binding.remote))];
    if (group.kind !== "children" || projections.length <= 6) result.push(group);
    else for (let start = 0; start < projections.length; start += 6) {
      const part = new Set(projections.slice(start, start + 6));
      result.push({ ...group, path: branchId(group.path, start), bindings: group.bindings.filter(b => part.has(b.remote)) });
    }
  }
  return result;
}

export function visibleColumn(column: MapColumn) {
  return ![column.declared_type, column.storage_type].some(type => type?.toLowerCase().includes("password"));
}

const bounded = (text: string, limit: number) => text.length <= limit ? text : text.slice(0, limit) + "…";

export function fieldRow(
  node: string, column: MapColumn, data: RecordData | undefined, manual: boolean, types: Map<string, string>,
): MapRow {
  const { name, script } = column;
  const id = fieldId(node, name);
  const raw = data && Object.hasOwn(data.data, name) ? data.data[name] : undefined;
  const currency = column.fixed_currency || (data && column.currencyColumn && Object.hasOwn(data.data, column.currencyColumn)
    ? data.data[column.currencyColumn] : undefined);
  const source = column.linked_value;
  const formula = script?.readable_formula || script?.script || script?.formula_preview;
  const missingTarget = script?.inputs.some((input, i) => input.kind === "related_aggregate" && !column.aggregateTargets?.[i]);
  const status = manual ? tr("record-map-manual")
    : missingTarget || (data && raw === undefined && !column.child_reference) ? tr("record-map-unavailable")
    : source?.mode === "copied" || column.link_mode === "copied" ? tr("record-map-copied") : undefined;
  const type = column.declared_type || column.storage_type || "text";
  types.set(id, type);
  return {
    id, label: name, status,
    value: raw === undefined ? undefined : raw === "" ? tr("record-map-empty")
      : bounded(raw, 1024) + (currency && !raw.endsWith(" " + currency) ? " " + currency : ""),
    formula: formula && !manual ? bounded(formula, 2048) : undefined,
  };
}

/** Formatting happens after navigation and date-order changes, never in the record cache. */
export type DisplayPart = { type: string; value: string };
export function displayGraph(
  graph: MapGraph, types: Map<string, string>, formulas: boolean,
  labels: Map<string, DisplayPart[]>, expected: Map<string, string>,
): MapGraph {
  return { ...graph, nodes: graph.nodes.map(node => ({ ...node, rows: node.rows.map(row => {
    const type = types.get(row.id);
    const identity = labels.get(row.id)?.map(part => formatFieldValue(part.value, part.type));
    const automatic = expected.get(row.id);
    return { ...row, label: identity ? [row.label, ...identity].join(" · ") : row.label,
      value: row.value !== undefined && type ? formatFieldValue(row.value, type) : row.value,
      detail: automatic !== undefined && type ? tr("record-map-expected", { value: formatFieldValue(automatic, type) }) : row.detail,
      formula: formulas ? row.formula : undefined };
  }) })) };
}
