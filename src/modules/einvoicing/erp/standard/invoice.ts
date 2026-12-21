import { syntax } from "./peppol.ts";
import { slovakRows } from "./slovak.ts";

// Only the choice of ERP columns lives here. Counts, parent groups, code
// lists and XML order come from the published UBL Invoice binding.
export const terms: Record<Section, Record<string, string>> = {
  header: {
    Number: "BT-1", "Issue date": "BT-2", "Due date": "BT-9", "Payment terms": "BT-20",
    "Tax point date": "BT-7", "Delivery date": "BT-72", "Currency code": "BT-5", "Buyer reference": "BT-10",
    "Order reference": "BT-13", Note: "BT-22", "Paid amount": "BT-113", Rounding: "BT-114",
    "VAT total in EUR": "BT-111",
  },
  seller: {
    Name: "BT-27", "Registration ID": "BT-30", "Tax ID": "BT-34", "VAT ID": "BT-31", "Legal information": "BT-33",
    Street: "BT-35", City: "BT-37", "Postal code": "BT-38", Country: "BT-40",
  },
  buyer: {
    Name: "BT-44", "Registration ID": "BT-47", "Tax ID": "BT-49", "VAT ID": "BT-48",
    Street: "BT-50", City: "BT-52", "Postal code": "BT-53", Country: "BT-55",
  },
  references: { "Original invoice number": "BT-25", "Original issue date": "BT-26" },
  payments: {
    "Payment means": "BT-81", IBAN: "BT-84", "Payment provider ID": "BT-86",
    "Payment ID": "BT-83", "Mandate reference": "BT-89",
  },
  lines: {
    Item: "BT-153", Description: "BT-154", "Seller item ID": "BT-155", Quantity: "BT-129",
    Unit: "BT-130", "Unit price": "BT-146", "Base quantity": "BT-149", "Gross price": "BT-148",
    "Price discount": "BT-147", "VAT category": "BT-151", "VAT rate": "BT-152",
  },
  adjustments: {
    Charge: "cac:AllowanceCharge/cbc:ChargeIndicator", Reason: "BT-97,BT-104", Amount: "BT-92,BT-99",
    "Reason code": "BT-98,BT-105", "Base amount": "BT-93,BT-100", Percentage: "BT-94,BT-101",
    "VAT category": "BT-95,BT-102", "VAT rate": "BT-96,BT-103",
  },
  line_adjustments: {
    Charge: "cac:InvoiceLine/cac:AllowanceCharge/cbc:ChargeIndicator", Reason: "BT-139,BT-144",
    Amount: "BT-136,BT-141", "Reason code": "BT-140,BT-145", "Base amount": "BT-137,BT-142",
    Percentage: "BT-138,BT-143",
  },
};

export const collections = {
  references: "BG-3", payments: "BG-16", lines: "BG-25", adjustments: "BG-20,BG-21", line_adjustments: "BG-27,BG-28", vat: "BG-23",
};
export type Section = "header" | "seller" | "buyer" | Exclude<keyof typeof collections, "vat">;
export const groups = {
  header: Object.keys(terms.header), seller: Object.keys(terms.seller), buyer: Object.keys(terms.buyer),
  references: Object.keys(terms.references), payments: Object.keys(terms.payments), lines: Object.keys(terms.lines),
};
export const adjustment = Object.keys(terms.adjustments);
export const lineAdjustment = Object.keys(terms.line_adjustments);

export const paths = Object.keys(syntax);
const bindings = new Map<string, string[]>();
for (const path of paths) {
  const ids = syntax[path][1];
  if (!ids) continue;
  for (const id of new Set([ids, ...ids.split(",")])) {
    bindings.set(id, [...bindings.get(id) ?? [], path]);
  }
}
export function pathFor(id: string) {
  if (Object.hasOwn(syntax, id)) return id;
  const matches = bindings.get(id);
  if (matches?.length !== 1) throw new Error("Ambiguous or missing Peppol binding for " + id);
  return matches[0];
}

// Retain repeated rows, including attribute rows with the same BT number.
// Only combine them when both the count and obligation agree.
export function slovak(id: string) {
  const ids = id.split(",").map(value => value.replace(/^BG-(\d)$/, "BG-0$1"));
  const rows = slovakRows.filter(([, key]) => ids.includes(key));
  const first = rows[0];
  if (!first || ids.some(key => !rows.some(row => row[1] === key))
    || rows.some(row => row[2] !== first[2] || row[3] !== first[3])) {
    throw new Error("Missing or ambiguous Slovak term " + id);
  }
  return { count: first[2], obligation: first[3], row: first[0] };
}

const sectionIds = { ...collections, seller: "BG-4", buyer: "BG-7" };
export function groupCaption(group: keyof typeof sectionIds) {
  const id = sectionIds[group];
  return id + " " + slovak(id).count;
}

// Cardinality is relative to the parent. For example, each payment needs a
// means code, but an invoice can omit the entire payment group.
const fields = new Map<string, ReturnType<typeof resolveField>>();
export function fieldSpec(section: Section, field: string) {
  const key = section + "/" + field;
  if (!fields.has(key)) fields.set(key, resolveField(section, field));
  return fields.get(key)!;
}

function resolveField(section: Section, field: string) {
  const id = terms[section][field];
  const path = pathFor(id);
  const [count, , codes] = syntax[path];
  const sk = id === path ? undefined : slovak(id);
  let required = count.startsWith("1") || sk?.obligation === "required";
  const parts = path.split("/");
  let caption = (id === path ? parts.at(-1) : id) + " " + count;
  const collection = section === "header" || section === "seller" || section === "buyer" ? "" : pathFor(collections[section]);
  while (parts.pop() && parts.length) {
    const parent = parts.join("/");
    if (parent === collection) break;
    const [range, group] = syntax[parent];
    if (range.startsWith("0")) {
      required = false;
      caption = (group ?? parts.at(-1)!.slice(4)) + " " + range + " → " + caption;
    }
  }
  // Only the second TaxTotal contains BT-111. The VAT breakdown belongs
  // to the first, which uses the document currency (R053, R054).
  if (id === "BT-111") return {
    path: path.replace("cac:TaxTotal/", "cac:TaxTotal[2]/"), count, codes, required: false,
    caption: "TaxTotal[2] 0..1 → " + caption, sk,
  };
  // VAT identification, rates and adjustment reasons depend on the
  // categories and reason codes chosen on this particular invoice.
  return { path, count, codes, required, caption, sk };
}
