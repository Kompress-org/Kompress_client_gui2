import type { Money } from "../../../shared/utils/money.ts";
import { blankMapping, groupNames, inputs, type Fields, type Invoice, type Mapping, type Row } from "./draft.ts";
import type { Section } from "./standard/invoice.ts";

// Messages of einvoicing.proto as the Tauri commands exchange them, and their
// conversion to the names the editor uses.

/** As `InvoiceSection`. */
export const sections: Record<Section, number> = {
  header: 1, seller: 2, buyer: 3, references: 4, payments: 5, lines: 6, adjustments: 7, line_adjustments: 8,
};
/** As `InvoiceField`, which counts from 1. */
export const fields = [
  "Number", "Issue date", "Due date", "Payment terms", "Tax point date", "Delivery date", "Currency code",
  "Buyer reference", "Order reference", "Note", "Paid amount", "Rounding", "VAT total in EUR", "Name",
  "Registration ID", "Tax ID", "VAT ID", "Legal information", "Street", "City", "Postal code", "Country",
  "Original invoice number", "Original issue date", "Payment means", "IBAN", "Payment provider ID", "Payment ID",
  "Mandate reference", "Item", "Description", "Seller item ID", "Quantity", "Unit", "Unit price", "Base quantity",
  "Gross price", "Price discount", "VAT category", "VAT rate", "Reason", "Amount", "Reason code", "Base amount",
  "Percentage",
];
/** As `InvoiceAdjustmentKind`. */
export const AdjustmentKind = { Allowance: 1, Charge: 2 } as const;
/** As `InvoiceProblemKind`. */
export const ProblemKind = {
  Missing: 1, Invalid: 2, VatInEur: 3, NoReference: 4, NoTaxPointDate: 5, NotDomestic: 6, NoLines: 7, VatRate: 8,
  NoDueDate: 9, AmountTooLarge: 10, CurrencyPrecision: 11, Currency: 12, Unreadable: 13, Untranslated: 14,
} as const;
const moneyFields = new Set(["Paid amount", "Rounding", "VAT total in EUR", "Unit price", "Gross price", "Price discount",
  "Amount", "Base amount"]);

export type SourceWire = {
  profile_name: string; table_name: string; line_table: string; line_link_column: string;
  fields: { section: number; field: number; source:
    | { Constant: string }
    | { Column: { column: string; link_column: string; translations: { source_value: string; invoice_value: string }[] } }
    | null }[];
};
export type ValueWire = { field: number; value: { Text: string } | { Money: Money } | null };
type AdjustmentWire = { kind: number; values: ValueWire[] };
export type DraftWire = {
  header: ValueWire[]; seller: ValueWire[]; buyer: ValueWire[];
  references: { values: ValueWire[] }[]; payments: { values: ValueWire[] }[];
  lines: { values: ValueWire[]; adjustments: AdjustmentWire[] }[]; adjustments: AdjustmentWire[];
  exemption_reason: string;
};
export type FieldPlace = { place: { section: number; index: number; adjustment_index: number } | null; field: number };
export type ProblemWire = FieldPlace & { kind: number; detail: string };
export type Calculated = {
  line_amounts: Money[]; payable_amount: Money;
  vat: { vat_category: string; vat_rate: string; taxable_amount: Money; tax_amount: Money; exemption_reason: string }[];
};

/** The invoice cannot be prepared, calculated or created as it is. */
export class InvoiceProblem extends Error {
  constructor(problem: ProblemWire) {
    super("invoice problem " + problem.kind);
    this.problem = problem;
  }
  problem: ProblemWire;
}

const number = (field: string) => fields.indexOf(field) + 1;
export const fieldName = (field: number) => fields[field - 1] ?? "";
export const sectionName = (section: number) =>
  (Object.keys(sections) as Section[]).find(name => sections[name] === section);

/** Fields left blank or entered by hand have no binding. */
export function mappingToWire(profile_name: string, mapping: Mapping): SourceWire {
  return {
    profile_name, table_name: mapping.source, line_table: mapping.detail, line_link_column: mapping.owner,
    fields: groupNames.flatMap(group => Object.entries(mapping[group]).flatMap(([field, binding]) => {
      const place = { section: sections[group], field: number(field) };
      if (binding.kind === "constant") {
        return binding.value.trim() ? [{ ...place, source: { Constant: binding.value } }] : [];
      }
      if (binding.kind === "manual") return [];
      const translations = (binding.translations ?? []).map(([source_value, invoice_value]) => ({ source_value, invoice_value }));
      return [{ ...place, source: { Column: { column: binding.column, link_column: binding.link ?? "", translations } } }];
    })),
  };
}

export function mappingFromWire(source: SourceWire): Mapping {
  const mapping = blankMapping();
  for (const group of groupNames) mapping[group] = {} as Fields;
  Object.assign(mapping, { source: source.table_name, detail: source.line_table, owner: source.line_link_column });
  for (const { section, field, source: from } of source.fields) {
    const group = groupNames.find(name => sections[name] === section);
    if (!group || !from) continue;
    mapping[group][fieldName(field)] = "Constant" in from ? { kind: "constant", value: from.Constant } : {
      kind: "column", column: from.Column.column, link: from.Column.link_column || undefined,
      translations: from.Column.translations.map(pair => [pair.source_value, pair.invoice_value]),
    };
  }
  return mapping;
}

export function draftToWire(invoice: Invoice): DraftWire {
  const currency = (invoice.header["Currency code"] ?? "").trim();
  const values = (section: Section, row: Row): ValueWire[] => inputs[section].flatMap(field => {
    const value = (row[field] ?? "").trim();
    if (!value || field === "Charge") return [];
    return [{ field: number(field), value: moneyFields.has(field)
      ? { Money: { amount: value, currency: field === "VAT total in EUR" ? "EUR" : currency } } : { Text: value } }];
  });
  const adjustments = (section: Section, rows: Row[]) => rows.map(row => ({
    kind: row.Charge === "true" ? AdjustmentKind.Charge : AdjustmentKind.Allowance, values: values(section, row),
  }));
  return {
    header: values("header", invoice.header), seller: values("seller", invoice.seller), buyer: values("buyer", invoice.buyer),
    references: invoice.references.map(row => ({ values: values("references", row) })),
    payments: invoice.payments.map(row => ({ values: values("payments", row) })),
    lines: invoice.lines.map((row, i) => ({
      values: values("lines", row), adjustments: adjustments("line_adjustments", invoice.lineAdjustments[i] ?? []),
    })),
    adjustments: adjustments("adjustments", invoice.adjustments),
    exemption_reason: invoice.exemptionReason,
  };
}

export function draftFromWire(draft: DraftWire): Invoice {
  const row = (values: ValueWire[]): Row => Object.fromEntries(values.map(({ field, value }) =>
    [fieldName(field), !value ? "" : "Text" in value ? value.Text : value.Money.amount]));
  const adjusted = ({ kind, values }: AdjustmentWire): Row => ({ ...row(values), Charge: String(kind === AdjustmentKind.Charge) });
  return {
    header: row(draft.header), seller: row(draft.seller), buyer: row(draft.buyer),
    references: draft.references.map(entry => row(entry.values)), payments: draft.payments.map(entry => row(entry.values)),
    lines: draft.lines.map(line => row(line.values)), adjustments: draft.adjustments.map(adjusted),
    lineAdjustments: draft.lines.map(line => line.adjustments.map(adjusted)),
    exemptionReason: draft.exemption_reason,
  };
}
