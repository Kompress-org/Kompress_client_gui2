// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";

export type ApplyPostingTemplateResponse = {
  posting: PostingTemplatePreview | null;
  inserted_ids: Int64[];
};

export type GeneratedPostingRow = {
  template_line_id: Int64;
  account: string;
  side: PostingSide;
  amount: proto_common.Money | null;
  values: Record<string, string>;
};

export const PostingSide = { Unspecified: 0, Debit: 1, Credit: 2 } as const;
export type PostingSide = (typeof PostingSide)[keyof typeof PostingSide];

export type PostingTemplateDescription = {
  template_id: Int64;
  template_revision: Int64;
  name: string;
  table_id: Int64;
  table_name: string;
  currency: string;
  inputs: PostingTemplateInput[];
};

export type PostingTemplateInput = {
  key: string;
  label: string;
  kind: PostingTemplateInputKind;
  required: boolean;
  target_column_id: Int64 | null;
  target_column_name: string | null;
  linked_table_id: Int64 | null;
};

export const PostingTemplateInputKind = { Unspecified: 0, Money: 1, Decimal: 2, Text: 3, Date: 4, Account: 5, Record: 6 } as const;
export type PostingTemplateInputKind = (typeof PostingTemplateInputKind)[keyof typeof PostingTemplateInputKind];

export type PostingTemplatePreview = {
  template_id: Int64;
  template_revision: Int64;
  table_name: string;
  currency: string;
  rows: GeneratedPostingRow[];
  total_debit: proto_common.Money | null;
  total_credit: proto_common.Money | null;
  review_token: string;
};
