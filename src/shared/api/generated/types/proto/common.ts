// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";

export type CellValue = {
  kind: CellValueKind | null;
};

export type CellValueInput = {
  kind?: CellValueKind | null;
};

export type CellValueKind = { Empty: Empty } | { Text: string } | { Boolean: boolean } | { Integer: Int64 } | { Decimal: string } | { Money: Money } | { Temporal: string } | { Link: LinkValue };

export type CurrencyConversionOptions = {
  module_id: string;
  options_json: string;
};

export const CurrencyFill = { Unspecified: 0, Manual: 1, DefaultFromSource: 2, LockedToSource: 3 } as const;
export type CurrencyFill = (typeof CurrencyFill)[keyof typeof CurrencyFill];

export type CurrencyFillName = "Unspecified" | "Manual" | "DefaultFromSource" | "LockedToSource";

export type Empty = Record<string, never>;

export type LinkValue = {
  id: Int64;
};

export type ModuleRecordReference = {
  module_id: string;
  table_name: string;
  record_id: Int64;
};

export type Money = {
  amount: string;
  currency: string;
};

export type ProviderWarning = {
  code: ProviderWarningCode;
  message: string;
  unknown_code: string;
  severity: ProviderWarningSeverity;
};

export const ProviderWarningCode = { Unknown: 0, IbanChanged: 1, NewSupplier: 2, SenderMismatch: 3 } as const;
export type ProviderWarningCode = (typeof ProviderWarningCode)[keyof typeof ProviderWarningCode];

export const ProviderWarningSeverity = { Information: 0, Warning: 1 } as const;
export type ProviderWarningSeverity = (typeof ProviderWarningSeverity)[keyof typeof ProviderWarningSeverity];

export type RecordWarning = {
  kind: RecordWarningKind | null;
};

export type RecordWarningKind = { SimilarDocument: SimilarDocument } | { ProviderWarning: ProviderWarning } | { RejectedDocument: RejectedDocument } | { UncheckedWarnings: UncheckedWarnings };

export type RejectedDocument = Record<string, never>;

export type SimilarDocument = {
  record_id: Int64;
  number: string;
  received_at: string | null;
  total: Money | null;
  table_name: string;
};

export type UncheckedWarnings = Record<string, never>;
