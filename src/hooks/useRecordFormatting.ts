import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "@/api/tauri";
import { formatFieldValue, getDateOrder, subscribeDateOrder } from "@/lib/temporal";

type Table = { name: string; columns: { name: string; field_type: string }[]; row_display_columns: string[] };

export function useRecordFormatting(profile: string) {
  const [tables, setTables] = useState<Table[]>([]);
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  useEffect(() => {
    let active = true;
    setTables([]);
    if (profile) api.getProfileDetails(profile).then((details) => {
      if (active) setTables(details.tables ?? []);
    }).catch(() => {});
    return () => { active = false; };
  }, [profile]);
  const field = (table: string, column: string, value: string) => {
    const type = tables.find((item) => item.name === table)?.columns.find((item) => item.name === column)?.field_type ?? "text";
    return formatFieldValue(value, type);
  };
  const label = (hit: any, fallback: string, table = hit.table_name ?? hit.tableName ?? "") => {
    const values: string[] = hit.row_display_values ?? hit.rowDisplayValues ?? [];
    const columns: string[] = hit.row_display_columns ?? hit.rowDisplayColumns ?? tables.find((item) => item.name === table)?.row_display_columns ?? [];
    return values.length ? values.map((value, index) => field(table, columns[index], String(value))).join(" · ") : fallback;
  };
  const columns = (table: string) => tables.find((item) => item.name === table)?.columns.map((column) => column.name) ?? [];
  return { field, label, columns };
}
