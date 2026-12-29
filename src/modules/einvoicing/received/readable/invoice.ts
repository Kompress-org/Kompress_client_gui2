import { getLanguage } from "@/i18n";
import type { Money } from "@/shared/utils/money";
import { ublNamespaces } from "../../attachments";

type XmlNode = Pick<Element, "localName" | "namespaceURI" | "textContent" | "getAttribute"> & { children: Iterable<XmlNode> };

/** `label` is a translation key. */
export type Entry = { label: string; value: string };
export type Dated = { label: string; from: string; to: string };
export type Party = { label: string; name: string; address: string[]; ids: Entry[]; contact: string[] };
export type Reference = Entry & { date: string };
export type Vat = { category: string; label: string; percent: string };
/** A discount or a charge. */
export type Adjustment = { label: string; reason: string; percent: string; amount?: Money; /** What it is counted from. */ base?: Money; vat?: Vat };
export type Line = {
  id: string; name: string; description: string; notes: string[]; codes: Entry[]; properties: { name: string; value: string }[];
  period?: Dated; quantity: string; unit: string; price?: Money; per: string; /** Already inside the unit price. */ priceAdjustments: Adjustment[]; amount?: Money; vat?: Vat; adjustments: Adjustment[];
};
export type VatRow = Vat & { base?: Money; amount?: Money; reason: string };
/** A way without a `label` is known only by its code or by what the supplier calls it. */
export type Way = { label?: string; name: string; code: string };
export type Payment = { way?: Way; reference: string; account: string; holder: string; bank: string; mandate: string; payer: string };
export type Total = { label: string; amount: Money; payable?: boolean };
export type Invoice = {
  title: string; number: string; /** The business process the sender follows. */ profile: string; dates: Dated[]; references: Reference[]; parties: Party[]; lines: Line[];
  adjustments: Adjustment[]; vat: VatRow[]; totals: Total[]; payments: Payment[]; terms: string[]; notes: string[];
};

const roots = [
  { name: "Invoice", namespace: "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2", title: "received-read-invoice" },
  { name: "CreditNote", namespace: "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2", title: "received-read-credit-note" },
];
// The other document types of Peppol BIS 3 are ordinary invoices and credit notes.
const titles = new Map([
  ["261", "received-read-self-credit"], ["383", "received-read-debit-note"], ["384", "received-read-corrected"],
  ["386", "received-read-prepayment"], ["389", "received-read-self-billing"], ["527", "received-read-self-debit"],
]);
/** The VAT categories of Peppol that need a word instead of a rate. */
export const vatLabels = new Map([
  ["AE", "received-read-vat-reverse"], ["E", "received-read-vat-exempt"], ["G", "received-read-vat-export"],
  ["K", "received-read-vat-union"], ["O", "received-read-vat-outside"],
]);
const ways = new Map([
  ["10", "received-read-cash"], ["30", "received-read-transfer"], ["31", "received-read-transfer"], ["58", "received-read-transfer"],
  ["48", "received-read-card"], ["54", "received-read-card"], ["55", "received-read-card"],
  ["49", "received-read-direct-debit"], ["59", "received-read-direct-debit"], ["97", "received-read-set-off"],
]);

function parseXml(xml: string): XmlNode | null {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  // A webview can also put the error inside what it managed to read.
  return document.querySelector("parsererror") ? null : document.documentElement;
}

function children(node: XmlNode | undefined, namespace: string, name: string) {
  return [...node?.children ?? []].filter(child => child.namespaceURI === namespace && child.localName === name);
}
const parts = (node: XmlNode | undefined, name: string) => children(node, ublNamespaces.aggregate, name);
/** Follows a path such as `Party/PostalAddress`, always through the first part of that name. */
const part = (node: XmlNode | undefined, path: string) =>
  path.split("/").reduce<XmlNode | undefined>((parent, name) => parts(parent, name)[0], node);

const content = (node: XmlNode | undefined) => node?.textContent?.trim() ?? "";
const fields = (node: XmlNode | undefined, name: string) => children(node, ublNamespaces.basic, name);
const texts = (node: XmlNode | undefined, name: string) => fields(node, name).map(content).filter(Boolean);
const text = (node: XmlNode | undefined, name: string) => content(fields(node, name)[0]);

/** The amount as the supplier wrote it. Without a currency it is no money, so it is left out. */
function money(node: XmlNode | undefined, name: string): Money | undefined {
  const [field] = fields(node, name);
  const amount = content(field);
  const currency = field?.getAttribute("currencyID")?.trim();
  return amount && currency ? { amount, currency } : undefined;
}

const entry = (label: string, value: string): Entry[] => value ? [{ label, value }] : [];
const dated = (label: string, from: string, to = ""): Dated[] => from || to ? [{ label, from, to }] : [];
const period = (node: XmlNode | undefined, label: string) =>
  dated(label, text(part(node, "InvoicePeriod"), "StartDate"), text(part(node, "InvoicePeriod"), "EndDate"));

/** The document names a country by its code only. */
function country(code: string) {
  try { return new Intl.DisplayNames([getLanguage()], { type: "region" }).of(code) ?? code; }
  catch { return code; }
}

function address(node: XmlNode | undefined): string[] {
  return [
    text(node, "StreetName"), text(node, "AdditionalStreetName"), text(part(node, "AddressLine"), "Line"),
    [text(node, "PostalZone"), text(node, "CityName")].filter(Boolean).join(" "),
    text(node, "CountrySubentity"), country(text(part(node, "Country"), "IdentificationCode")),
  ].filter(Boolean);
}

function party(node: XmlNode | undefined, label: string): Party[] {
  if (!node) return [];
  const legal = part(node, "PartyLegalEntity");
  const [name = "", ...other] = [...new Set([text(legal, "RegistrationName"), text(part(node, "PartyName"), "Name")].filter(Boolean))];
  const [endpoint] = fields(node, "EndpointID");
  const contact = part(node, "Contact");
  return [{
    label, name, address: [...other, ...address(part(node, "PostalAddress"))],
    ids: [
      ...entry("received-read-company-id", text(legal, "CompanyID")),
      ...parts(node, "PartyTaxScheme").flatMap(tax =>
        entry(text(part(tax, "TaxScheme"), "ID") === "VAT" ? "received-read-vat-id" : "received-read-tax-id", text(tax, "CompanyID"))),
      ...entry("received-read-address-id", [endpoint?.getAttribute("schemeID")?.trim(), content(endpoint)].filter(Boolean).join(":")),
    ],
    contact: [text(contact, "Name"), text(contact, "Telephone"), text(contact, "ElectronicMail")].filter(Boolean),
  }];
}

function vat(node: XmlNode): Vat {
  const category = text(node, "ID");
  return { category, label: vatLabels.get(category) ?? "", percent: text(node, "Percent") };
}

function adjustments(node: XmlNode | undefined): Adjustment[] {
  return parts(node, "AllowanceCharge").map(item => ({ item, category: part(item, "TaxCategory") })).map(({ item, category }) => ({
    label: text(item, "ChargeIndicator") === "true" ? "received-read-charge" : "received-read-discount",
    reason: text(item, "AllowanceChargeReason"), percent: text(item, "MultiplierFactorNumeric"), amount: money(item, "Amount"),
    base: money(item, "BaseAmount"), vat: category && vat(category),
  }));
}

function line(node: XmlNode): Line {
  const item = part(node, "Item");
  const price = part(node, "Price");
  const [quantity] = [...fields(node, "InvoicedQuantity"), ...fields(node, "CreditedQuantity")];
  const [category] = parts(item, "ClassifiedTaxCategory");
  const per = text(price, "BaseQuantity");
  return {
    id: text(node, "ID"), name: text(item, "Name"), description: text(item, "Description"), notes: texts(node, "Note"),
    codes: [
      ...entry("received-read-supplier-code", text(part(item, "SellersItemIdentification"), "ID")),
      ...entry("received-read-our-code", text(part(item, "BuyersItemIdentification"), "ID")),
      ...entry("received-read-bar-code", text(part(item, "StandardItemIdentification"), "ID")),
    ],
    properties: parts(item, "AdditionalItemProperty").map(property => ({ name: text(property, "Name"), value: text(property, "Value") })),
    period: period(node, "received-read-period")[0],
    quantity: content(quantity), unit: quantity?.getAttribute("unitCode")?.trim() ?? "",
    price: money(price, "PriceAmount"), per: /^1(\.0+)?$/.test(per) ? "" : per, priceAdjustments: adjustments(price),
    amount: money(node, "LineExtensionAmount"), vat: category && vat(category), adjustments: adjustments(node),
  };
}

function payments(root: XmlNode): Payment[] {
  return parts(root, "PaymentMeans").map(node => {
    const account = part(node, "PayeeFinancialAccount");
    const mandate = part(node, "PaymentMandate");
    const [field] = fields(node, "PaymentMeansCode");
    const code = content(field);
    return {
      way: code ? { label: ways.get(code), name: field?.getAttribute("name")?.trim() ?? "", code } : undefined, reference: text(node, "PaymentID"),
      account: text(account, "ID"), holder: text(account, "Name"), bank: text(part(account, "FinancialInstitutionBranch"), "ID"),
      mandate: text(mandate, "ID"), payer: text(part(mandate, "PayerFinancialAccount"), "ID"),
    };
  }).filter(payment => Object.values(payment).some(Boolean));
}

function references(root: XmlNode): Reference[] {
  const found = (label: string, node: XmlNode | undefined, value = text(node, "ID")) =>
    value ? [{ label, value, date: text(node, "IssueDate") }] : [];
  return [
    ...parts(root, "BillingReference").flatMap(node => found("received-read-prior", part(node, "InvoiceDocumentReference"))),
    ...found("received-read-buyer-reference", undefined, text(root, "BuyerReference")),
    ...found("received-read-order", part(root, "OrderReference")),
    ...found("received-read-sales-order", undefined, text(part(root, "OrderReference"), "SalesOrderID")),
    ...found("received-read-contract", part(root, "ContractDocumentReference")),
    ...found("received-read-delivery-note", part(root, "DespatchDocumentReference")),
    ...found("received-read-receipt", part(root, "ReceiptDocumentReference")),
    ...found("received-read-project", part(root, "ProjectReference")),
    ...found("received-read-cost", undefined, text(root, "AccountingCost")),
    ...parts(root, "AdditionalDocumentReference").flatMap(node => found("received-read-document", node,
      [text(node, "ID"), text(node, "DocumentDescription")].filter(Boolean).join(" · "))),
  ];
}

function totals(root: XmlNode): Total[] {
  const sums = part(root, "LegalMonetaryTotal");
  const total = (label: string, amount: Money | undefined, payable?: boolean): Total[] => amount ? [{ label, amount, payable }] : [];
  // Nobody has to read that nothing was deducted.
  const used = (label: string, name: string) => total(label, money(sums, name)).filter(({ amount }) => /[1-9]/.test(amount.amount));
  return [
    ...total("received-read-lines-total", money(sums, "LineExtensionAmount")),
    ...used("received-read-discounts", "AllowanceTotalAmount"),
    ...used("received-read-charges", "ChargeTotalAmount"),
    ...total("received-read-without-vat", money(sums, "TaxExclusiveAmount")),
    ...parts(root, "TaxTotal").flatMap(node => total("received-read-vat", money(node, "TaxAmount"))),
    ...total("received-read-with-vat", money(sums, "TaxInclusiveAmount")),
    ...used("received-read-prepaid", "PrepaidAmount"),
    ...used("received-read-rounding", "PayableRoundingAmount"),
    ...total("received-read-payable", money(sums, "PayableAmount"), true),
  ];
}

/** Reads an invoice or a credit note of Peppol BIS 3. Undefined when the XML is broken or is something else. */
export function readInvoice(xml: string): Invoice | undefined {
  const root = parseXml(xml);
  const document = roots.find(({ name, namespace }) => root?.localName === name && root.namespaceURI === namespace);
  if (!root || !document) return;
  const delivery = part(root, "Delivery");
  const place = part(delivery, "DeliveryLocation/Address");
  const recipient = text(part(delivery, "DeliveryParty/PartyName"), "Name");
  return {
    title: titles.get(text(root, "InvoiceTypeCode") || text(root, "CreditNoteTypeCode")) ?? document.title,
    number: text(root, "ID"), profile: text(root, "ProfileID"),
    dates: [
      ...dated("received-read-issued", text(root, "IssueDate")),
      ...dated("received-read-due", text(root, "DueDate") || parts(root, "PaymentMeans").flatMap(node => texts(node, "PaymentDueDate"))[0] || ""),
      ...dated("received-read-tax-date", text(root, "TaxPointDate")),
      ...dated("received-read-delivered", text(delivery, "ActualDeliveryDate")),
      ...period(root, "received-read-period"),
    ],
    references: references(root),
    parties: [
      ...party(part(root, "AccountingSupplierParty/Party"), "received-read-supplier"),
      ...party(part(root, "AccountingCustomerParty/Party"), "received-read-customer"),
      ...party(part(root, "PayeeParty"), "received-read-payee"),
      ...party(part(root, "TaxRepresentativeParty"), "received-read-representative"),
      ...(recipient || place ? [{ label: "received-read-place", name: recipient, address: address(place), ids: [], contact: [] }] : []),
    ],
    lines: [...parts(root, "InvoiceLine"), ...parts(root, "CreditNoteLine")].map(line),
    adjustments: adjustments(root),
    vat: parts(root, "TaxTotal").flatMap(node => parts(node, "TaxSubtotal")).map(node => {
      const [category] = parts(node, "TaxCategory");
      return {
        ...(category ? vat(category) : { category: "", label: "", percent: "" }), reason: text(category, "TaxExemptionReason"),
        base: money(node, "TaxableAmount"), amount: money(node, "TaxAmount"),
      };
    }),
    totals: totals(root), payments: payments(root),
    terms: parts(root, "PaymentTerms").flatMap(node => texts(node, "Note")), notes: texts(root, "Note"),
  };
}
