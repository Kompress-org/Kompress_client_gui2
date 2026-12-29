import type { CellValue } from "@/modules/connect_tables/api";
import { invoke } from "@/shared/api/transport";
import type { ItemKind } from "../checklist/model";

/** Document "0" uses the newest received invoice for the examples. */
export type MappingTarget = { profile_name: string; year: string; channel: string; document: string };
export type MappingValue = {
  key: string; label: string; kind: ItemKind; calculated: boolean;
  example: CellValue<string> | null; example_display: string;
};
export type MappedColumn = { column: string; value: string; required: boolean; fitting: string[] };
export type MappedTable = {
  table: string; link_column: string; kind: ItemKind; connection: string; revision: string; form_only: boolean;
  columns: MappedColumn[]; values: MappingValue[];
};
export type InvoiceMapping = { tables: MappedTable[]; can_save: boolean; example_number: string };
export type MappingChange = Pick<MappedTable, "table" | "link_column" | "revision"> & Pick<MappedColumn, "column" | "value">;
export type SavedMapping = { mapping: InvoiceMapping; years: string[]; left_out: { year: string; reason: string }[] };

export const mappingApi = {
  read: (target: MappingTarget) => invoke<InvoiceMapping>("einvoicing_get_invoice_mapping", { target }),
  save: (target: MappingTarget, changes: MappingChange[]) => invoke<SavedMapping>("einvoicing_save_invoice_mapping", { target, changes }),
};
