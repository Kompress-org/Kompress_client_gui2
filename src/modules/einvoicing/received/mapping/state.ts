import type { MappedColumn, MappedTable, MappingChange } from "./api";

export const rowsOf = (table: MappedTable) => table.columns.filter(column => column.value);

/** A required column can get a different value, but moving its value away would empty it. */
export function destinations(table: MappedTable, rows: MappedColumn[], from?: MappedColumn) {
  const taken = new Set(rows.map(row => row.column));
  return table.columns.filter(({ column, fitting }) => column === from?.column
    || !from?.required && !taken.has(column) && (from ? fitting.includes(from.value) : fitting.length > 0));
}

export function move(rows: MappedColumn[], from: MappedColumn, to: MappedColumn) {
  if (from.required || rows.some(row => row.column === to.column) || !to.fitting.includes(from.value)) return rows;
  return rows.map(row => row === from ? { ...to, value: from.value } : row);
}

export function assign(rows: MappedColumn[], column: MappedColumn, value: string) {
  if (!value) return column.required ? rows : rows.filter(row => row.column !== column.column);
  if (!column.fitting.includes(value)) return rows;
  const next = { ...column, value };
  if (!rows.some(row => row.column === column.column)) return [...rows, next];
  return rows.map(row => row.column === column.column ? next : row);
}

/** Keys only mean something within this table and link column. */
export function removedCalculation(table: MappedTable, before: MappedColumn[], after: MappedColumn[]) {
  return table.values.find(({ key, calculated }) => calculated
    && before.some(row => row.value === key) && !after.some(row => row.value === key));
}

/** The page keeps the blocks in the order received, even when two have the same table name. */
export function changes(tables: MappedTable[], rows: MappedColumn[][]): MappingChange[] {
  return tables.flatMap(({ table, link_column, revision, columns }, index) => {
    const assigned = new Map(rows[index].map(row => [row.column, row.value]));
    return columns.flatMap(({ column, value: previous }) => {
      const value = assigned.get(column) ?? "";
      return value === previous ? [] : [{ table, link_column, revision, column, value }];
    });
  });
}
