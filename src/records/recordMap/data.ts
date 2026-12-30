import { invoke } from "@/shared/api/transport";
import type { ColumnInfo } from "@/tables/api";

export const MAP_MAX_FIELDS = 128;
export const MAP_PAGE_SIZE = 20;

export type MapTable = {
  table: string;
  profile: string;
  links: { column: string; target: string }[];
  displayColumns: string[];
  sources?: Record<string, Partial<Pick<ColumnInfo, "linked_value" | "ledger_sources" | "ledger_targets">>>;
};

export type MapColumn = ColumnInfo & {
  currencyColumn?: string;
  /** Script.input index to the actual table being aggregated. The via table is only the anchor. */
  aggregateTargets?: Record<number, string>;
};

export type MapRow = {
  id: string;
  version: string;
  revision: string;
  data: Record<string, string>;
  links: Record<string, { id: string; version?: string; blocked?: boolean }>;
  overrides: string[];
  expected?: Record<string, string>;
  omitted?: string[];
  lookupsSuspended?: boolean;
};

export type MapCopy = { table: string; id: string; version: string; manual: boolean; expected?: string };
export type MapCursor = { direction: "next" | "previous"; id: string; linkColumn: string };

export type MapPage = {
  rows: MapRow[];
  offset: number;
  /** Count supplied by the database when known. A page is never the aggregate value. */
  total: string | null;
  hasMore: boolean;
  linkColumn: string;
};

export const mapData = {
  catalog: (profile: string) => invoke<MapTable[]>("get_record_map_catalog", { profile }),
  async columns(profile: string, table: string, metadataProfile?: string, entry?: MapTable) {
    const columns = await invoke<MapColumn[]>("get_record_map_columns", { profile, table, metadataProfile });
    if (entry?.profile !== profile || entry.table !== table || !entry.sources) return columns;
    for (const column of columns) {
      if (!Object.hasOwn(entry.sources, column.name)) continue;
      const source = entry.sources[column.name];
      if (source.linked_value) {
        column.linked_value = source.linked_value;
        column.origin = "linked_value";
      }
      if (source.ledger_sources) column.ledger_sources = source.ledger_sources;
      if (source.ledger_targets) column.ledger_targets = [...(column.ledger_targets ?? []), ...source.ledger_targets];
    }
    return columns;
  },
  row: (profile: string, table: string, id: string, fields: string[], version?: string) =>
    invoke<MapRow>("get_record_map_row", { profile, table, id, fields, version }),
  copies: (profile: string, table: string, id: string, revision: string) =>
    invoke<Record<string, MapCopy>>("get_record_map_copies", { profile, table, id, revision }),
  children: (profile: string, parentTable: string, parentId: string, childTable: string, fields: string[],
    offset = 0, linkColumn?: string, cursor?: MapCursor) =>
    invoke<MapPage>("get_record_map_children", { profile, parentTable, parentId, childTable, fields, offset, linkColumn, cursor }),
};
