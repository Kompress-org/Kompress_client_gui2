// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as common_blueprint from "../common/blueprint.ts";
import type * as proto_table_definition from "../proto/table_definition.ts";

export type DraftColumn = {
  name: string;
  field_type: string;
  link_mode?: number | null;
  link_conditions: proto_table_definition.LinkCondition[];
  linked_value: DraftLinkedValue | null;
  indexed: boolean;
  quantity_ledger: boolean;
  allow_negative_balance: boolean;
  required: boolean;
  unique: boolean;
  rounded: boolean;
  currency: string;
  compound: boolean;
  boolean_ledger: number;
  row_currency: proto_table_definition.RowCurrencyDefinition | null;
  exchange_rate: proto_table_definition.ExchangeRateDefinition | null;
  ledger_postings: proto_table_definition.LedgerPostingDefinition[];
  accounting: proto_table_definition.AccountingDefinition | null;
};

export type DraftLinkedValue = {
  link_column: string;
  source_column: string;
  mode: number;
  overridable: boolean;
};

export type LoadedBlueprint = {
  blueprint: common_blueprint.Blueprint;
  connectionsPath: string | null;
};

export type TableCreationDraft = {
  tableName: string;
  global: boolean;
  columns: DraftColumn[];
  generatedAliases: Record<string, string>;
  generatedIndexes: string[];
  uniqueGroups: proto_table_definition.UniqueGroup[];
  rowDisplayColumns: string[];
  ownerLinkColumn: string | null;
};
