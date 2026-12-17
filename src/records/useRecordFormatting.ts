import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { formatFieldValue, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";

export function useRecordFormatting(profile: string) {
  const session = useWorkspaceSession();
  const resource = useMemo(() => profile ? session?.profileDetails(profile) : undefined, [session, profile]);
  const tables = useWorkspaceResource(resource)?.tables ?? [];
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  useEffect(() => {
    void resource?.fetch().catch(() => {});
  }, [resource]);
  const definition = (table: string, column: string) =>
    tables.find((item) => item.name === table)?.columns?.find((item) => item.name === column);
  const field = (table: string, column: string, value: string) => {
    const type = definition(table, column)?.field_type ?? "text";
    return formatFieldValue(value, type);
  };
  /** The columns a search hit's display values come from. */
  const displayColumns = (hit: any, table = hit.table_name ?? hit.tableName ?? ""): string[] =>
    hit.row_display_columns ?? hit.rowDisplayColumns ?? tables.find((item) => item.name === table)?.row_display_columns ?? [];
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
  const columns = (table: string) => tables.find((item) => item.name === table)?.columns?.map((column) => column.name) ?? [];
  const uiHelper = (table: string) => {
    const found = tables.find((item) => item.name === table);
    return found?.ui_helper ?? found?.uiHelper;
  };
  return { definition, field, label, labelParts, displayColumns, columns, uiHelper };
}
