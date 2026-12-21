import { translate as tr } from "@/i18n";
import { fieldName, ProblemKind, sectionName, sections, type FieldPlace, type ProblemWire } from "./wire";
import type { Section } from "./standard/invoice";

export const titles: Record<Section, string> = { header: "erp-header", seller: "erp-seller", buyer: "erp-buyer", references: "erp-references",
  payments: "erp-payments", lines: "erp-lines", adjustments: "erp-adjustment", line_adjustments: "erp-adjustment" };

const fields: Record<string, string> = {
  "Number": "erp-field-number",
  "Issue date": "erp-field-issue-date",
  "Due date": "erp-field-due-date",
  "Payment terms": "erp-field-payment-terms",
  "Tax point date": "erp-field-tax-point-date",
  "Delivery date": "erp-field-delivery-date",
  "Currency code": "erp-field-currency-code",
  "Buyer reference": "erp-field-buyer-reference",
  "Order reference": "erp-field-order-reference",
  "Note": "erp-field-note",
  "Paid amount": "erp-field-paid-amount",
  "Rounding": "erp-field-rounding",
  "VAT total in EUR": "erp-field-vat-total-in-eur",
  "Name": "erp-field-name",
  "Registration ID": "erp-field-registration-id",
  "Tax ID": "erp-field-tax-id",
  "VAT ID": "erp-field-vat-id",
  "Legal information": "erp-field-legal-information",
  "Street": "erp-field-street",
  "City": "erp-field-city",
  "Postal code": "erp-field-postal-code",
  "Country": "erp-field-country",
  "Original invoice number": "erp-field-original-invoice-number",
  "Original issue date": "erp-field-original-issue-date",
  "Payment means": "erp-field-payment-means",
  "Payment provider ID": "erp-field-payment-provider-id",
  "Payment ID": "erp-field-payment-id",
  "Mandate reference": "erp-field-mandate-reference",
  "Item": "erp-field-item",
  "Description": "erp-field-description",
  "Seller item ID": "erp-field-seller-item-id",
  "Quantity": "erp-field-quantity",
  "Unit": "erp-field-unit",
  "Unit price": "erp-field-unit-price",
  "Base quantity": "erp-field-base-quantity",
  "Gross price": "erp-field-gross-price",
  "Price discount": "erp-field-price-discount",
  "VAT category": "erp-field-vat-category",
  "VAT rate": "erp-field-vat-rate",
  "Charge": "erp-field-charge",
  "Reason": "erp-field-reason",
  "Amount": "erp-field-amount",
  "Reason code": "erp-field-reason-code",
  "Base amount": "erp-field-base-amount",
  "Percentage": "erp-field-percentage",
};

export function fieldLabel(name: string) {
  return Object.hasOwn(fields, name) ? tr(fields[name]) : name;
}

const problems: Record<number, string> = {
  [ProblemKind.Missing]: "erp-missing",
  [ProblemKind.Invalid]: "erp-invalid",
  [ProblemKind.VatInEur]: "erp-eur",
  [ProblemKind.NoReference]: "erp-reference",
  [ProblemKind.NoTaxPointDate]: "erp-tax-date",
  [ProblemKind.NotDomestic]: "erp-domestic",
  [ProblemKind.NoLines]: "erp-no-lines",
  [ProblemKind.VatRate]: "erp-vat",
  [ProblemKind.NoDueDate]: "erp-due",
  [ProblemKind.AmountTooLarge]: "erp-invalid-amount",
  [ProblemKind.CurrencyPrecision]: "erp-money-precision",
  [ProblemKind.Currency]: "erp-currency",
  [ProblemKind.Unreadable]: "erp-unreadable",
  [ProblemKind.Untranslated]: "erp-untranslated",
};

export function placeLabel({ place, field }: FieldPlace) {
  const section = place && sectionName(place.section);
  const parts: string[] = [];
  if (section === "line_adjustments") parts.push(tr(titles.lines) + " " + (place!.index + 1), tr(titles[section]) + " " + (place!.adjustment_index + 1));
  else if (section) parts.push(tr(titles[section]) + (sections[section] >= sections.references ? " " + (place!.index + 1) : ""));
  if (field) parts.push(fieldLabel(fieldName(field)));
  return parts.join(" · ");
}

export function problemText(problem: ProblemWire) {
  const place = placeLabel(problem);
  return tr(problems[problem.kind] ?? "erp-invalid", {
    field: !problem.detail ? place : place ? place + " (" + problem.detail + ")" : problem.detail,
  });
}
