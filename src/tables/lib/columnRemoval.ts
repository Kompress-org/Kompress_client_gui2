type RemovalColumn = {
  column_id: string;
  name: string;
  generated_from: string;
  linked_value?: { link_column: string; source_column: string };
};

export function expandedRemovalIds(columns: RemovalColumn[], selectedIds: number[]): number[] | null {
  const selected = new Set(selectedIds);
  for (const id of selected) {
    if (!columns.some((c) => Number(c.column_id) === id)) return null;
  }
  const roots = new Set(selected);
  for (const col of columns.filter((c) => selected.has(Number(c.column_id)))) {
    if (col.linked_value) {
      const parent = columns.find((candidate) => candidate.name === col.generated_from
        && candidate.linked_value?.link_column === col.linked_value?.link_column);
      if (parent) roots.add(Number(parent.column_id));
      continue;
    }
    const rootName = col.generated_from.split(".")[0];
    if (!rootName) continue;
    const root = columns.find((c) => c.name === rootName);
    if (root) roots.add(Number(root.column_id));
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const col of columns) {
      if (roots.has(Number(col.column_id))) continue;
      for (const root of columns.filter((c) => roots.has(Number(c.column_id)))) {
        const dependent = col.linked_value
          ? col.linked_value.link_column === root.name
            || (col.generated_from === root.name && col.linked_value.link_column === root.linked_value?.link_column)
          : col.generated_from === root.name || col.generated_from.startsWith(root.name + ".");
        if (dependent) {
          roots.add(Number(col.column_id));
          changed = true;
          break;
        }
      }
    }
  }
  return columns.filter((column) => roots.has(Number(column.column_id))).map((column) => Number(column.column_id));
}

export function columnRemovalPlan(columns: RemovalColumn[], selectedIds: number[]) {
  if (!selectedIds.length) return { ids: [], selected: [], dependent: [] };
  const ids = expandedRemovalIds(columns, selectedIds);
  if (!ids) return null;
  const removed = columns.filter((column) => ids.includes(Number(column.column_id)));
  return {
    ids,
    selected: removed.filter((column) => selectedIds.includes(Number(column.column_id))).map((column) => column.name),
    dependent: removed.filter((column) => !selectedIds.includes(Number(column.column_id))).map((column) => column.name),
  };
}
