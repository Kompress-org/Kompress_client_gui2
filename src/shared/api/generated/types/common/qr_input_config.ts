// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type QrFieldKind = "invoice_id" | "amount" | "currency" | "due_date" | "issue_date" | "tax_date" | "variable_symbol" | "constant_symbol" | "specific_symbol" | "reference" | "iban" | "bic" | "beneficiary_name" | "beneficiary_address" | "supplier_ico" | "supplier_vat_id" | "receipt_id" | "note" | "purpose" | "raw_payload";

export type QrFieldMapping = {
  qr_field: QrFieldKind;
  column_name: string;
};

export type TableQrInputConfig = {
  enabled: boolean;
  field_mappings?: QrFieldMapping[];
};

export type TableQrInputConfigInput = {
  enabled?: boolean;
  field_mappings?: QrFieldMapping[];
};
