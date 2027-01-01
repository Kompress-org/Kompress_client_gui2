// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as proto_common from "../proto/common.ts";

export type ChoiceInputInput = {
  binding_id: string;
  kind: 1 | 2 | 3;
  fingerprint: string;
  reason: string;
  conversion_options?: proto_common.CurrencyConversionOptions | null;
};

export type ConversionInputInput = {
  binding_id: string;
  options?: proto_common.CurrencyConversionOptions | null;
};

export type CreateTablesInputInput = {
  profile_name: string;
  entry_table_name: string;
  item_table_id: string;
  customer_table_id?: string | null;
  currency: string;
  assignment_table_name?: string | null;
};
