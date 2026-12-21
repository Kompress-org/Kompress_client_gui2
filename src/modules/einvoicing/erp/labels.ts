import { translate as tr } from "@/i18n";

const fields: Record<string, string> = {
  header: "erp-header",
  seller: "erp-seller",
  buyer: "erp-buyer",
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
  "Mapping": "erp-field-mapping",
};

export function fieldLabel(name: string) {
  return Object.hasOwn(fields, name) ? tr(fields[name]) : name;
}

export function problemLabel(detail: string) {
  return detail.split(" · ").map(part => {
    const suffix = part.indexOf(" (");
    return suffix < 0 ? fieldLabel(part) : fieldLabel(part.slice(0, suffix)) + part.slice(suffix);
  }).join(" · ");
}
