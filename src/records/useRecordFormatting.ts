import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { formatFieldValue, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";

type IndexedTable = {
  columnsByName: Map<string, any>;
  columnNames: string[];
  displayColumns: string[];
  uiHelper: any;
};

const EMPTY_STRINGS: string[] = [];

export function useRecordFormatting(profile: string) {
  const session = useWorkspaceSession();
  const resource = useMemo(() => profile ? session?.profileDetails(profile) : undefined, [session, profile]);
  const tables = useWorkspaceResource(resource)?.tables;
  const dateOrder = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  useEffect(() => {
    void resource?.fetch().catch(() => {});
  }, [resource]);

  const tableIndex = useMemo(() => {
    const map = new Map<string, IndexedTable>();
    if (!tables) return map;
    for (const item of tables) {
      const columnsByName = new Map<string, any>();
      const columnNames: string[] = [];
      for (const column of item.columns ?? []) {
        columnsByName.set(column.name, column);
        columnNames.push(column.name);
      }
      map.set(item.name, {
        columnsByName,
        columnNames,
        displayColumns: item.row_display_columns ?? EMPTY_STRINGS,
        uiHelper: item.ui_helper ?? item.uiHelper,
      });
    }
    return map;
  }, [tables]);

  return useMemo(() => {
    void dateOrder;
    const definition = (table: string, column: string) => tableIndex.get(table)?.columnsByName.get(column);
    const field = (table: string, column: string, value: string) => {
      const type = definition(table, column)?.field_type ?? "text";
      return formatFieldValue(value, type);
    };
    /** The columns a search hit's display values come from. */
    const displayColumns = (hit: any, table = hit.table_name ?? hit.tableName ?? ""): string[] =>
      hit.row_display_columns ?? hit.rowDisplayColumns ?? tableIndex.get(table)?.displayColumns ?? EMPTY_STRINGS;
    /** A search hit's display columns, each formatted for its column type. */
    const labelParts = (hit: any, table = hit.table_name ?? hit.tableName ?? "") => {
      const values: string[] = hit.row_display_values ?? hit.rowDisplayValues ?? [];
      const columns = displayColumns(hit, table);
      return values.map((value, index) => field(table, columns[index], String(value)));
    };
    const label = (hit: any, fallback: string, table = hit.table_name ?? hit.tableName ?? "") => {
      const parts = labelParts(hit, table);
      return parts.length ? parts.join(" · ") : fallback;
    };
    const columns = (table: string) => tableIndex.get(table)?.columnNames ?? EMPTY_STRINGS;
    const uiHelper = (table: string) => tableIndex.get(table)?.uiHelper;
    return { definition, field, label, labelParts, displayColumns, columns, uiHelper };
  }, [tableIndex, dateOrder]);
}
