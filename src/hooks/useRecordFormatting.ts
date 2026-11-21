import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useWorkspaceResource, useWorkspaceSession } from "@/hooks/useModuleConfiguration";
import { formatFieldValue, getDateOrder, subscribeDateOrder } from "@/lib/temporal";

export function useRecordFormatting(profile: string) {
  const session = useWorkspaceSession();
  const resource = useMemo(() => profile ? session?.profileDetails(profile) : undefined, [session, profile]);
  const tables = useWorkspaceResource(resource)?.tables ?? [];
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  useEffect(() => {
    void resource?.fetch().catch(() => {});
  }, [resource]);
  const field = (table: string, column: string, value: string) => {
    const type = tables.find((item) => item.name === table)?.columns?.find((item) => item.name === column)?.field_type ?? "text";
    return formatFieldValue(value, type);
  };
  const label = (hit: any, fallback: string, table = hit.table_name ?? hit.tableName ?? "") => {
    const values: string[] = hit.row_display_values ?? hit.rowDisplayValues ?? [];
    const columns: string[] = hit.row_display_columns ?? hit.rowDisplayColumns ?? tables.find((item) => item.name === table)?.row_display_columns ?? [];
    return values.length ? values.map((value, index) => field(table, columns[index], String(value))).join(" · ") : fallback;
  };
  const columns = (table: string) => tables.find((item) => item.name === table)?.columns?.map((column) => column.name) ?? [];
  return { field, label, columns };
}
