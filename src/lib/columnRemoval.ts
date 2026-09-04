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
    if (col.linked_value) continue;
    const rootName = col.generated_from.split(".")[0];
    if (!rootName) continue;
    const root = columns.find((c) => c.name === rootName);
    if (root) roots.add(Number(root.column_id));
  }
  return columns
    .filter((col) => {
      if (roots.has(Number(col.column_id))) return true;
      for (const root of columns.filter((c) => roots.has(Number(c.column_id)))) {
        if (col.linked_value) {
          if (col.linked_value.link_column === root.name) return true;
          continue;
        }
        if (col.generated_from === root.name) return true;
        if (col.generated_from.startsWith(root.name + ".")) return true;
      }
      return false;
    })
    .map((c) => Number(c.column_id));
}
