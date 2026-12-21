import { isCanonicalDate } from "../../../shared/temporal/temporalCalendar.ts";
import { adjustment, fieldSpec, groups, lineAdjustment, type Section } from "./standard/invoice.ts";
import { codeLists } from "./standard/peppol.ts";
export { groups };

const CellKind = { Money: 5 } as const;
const LinkStatus = { Current: 0, Superseded: 1 } as const;

export type Row = Record<string, string>;
export type Source = {
  data: Row;
  resolved_links?: Record<string, { saved?: { data: Row }; status: number }>;
};
export type Binding =
  | { kind: "manual" }
  | { kind: "constant"; value: string }
  | { kind: "column"; column: string; link?: string; translations?: [string, string][] };
export type Fields = Record<string, Binding>;
export type Mapping = {
  source: string;
  detail: string;
  owner: string;
  header: Fields;
  seller: Fields;
  buyer: Fields;
  references: Fields;
  payments: Fields;
  lines: Fields;
};
export type Invoice = {
  header: Row; seller: Row; buyer: Row; references: Row[]; payments: Row[]; lines: Row[]; adjustments: Row[];
  lineAdjustments?: Row[][]; exemptionReason?: string;
};
export type Column = {
  name: string; link_target?: string; currency?: string; currency_column?: string;
  cell_kind: number;
};
export type Columns = { direct: Column[]; linked: Record<string, Column[]> };
export type Group = keyof typeof groups;
export const groupNames = Object.keys(groups) as Group[];
export const inputs = { ...groups, adjustments: adjustment, line_adjustments: lineAdjustment };
export const required = Object.fromEntries((Object.keys(inputs) as Section[]).map(section =>
  [section, inputs[section].filter(field => fieldSpec(section, field).required)]
)) as Record<Section, string[]>;
export const dateFields = new Set(["Issue date", "Due date", "Tax point date", "Delivery date", "Original issue date"]);

function fixed(value: string): Binding { return { kind: "constant", value }; }
export function blankMapping(): Mapping {
  const localParty = () => ({ Country: fixed("SK") });
  return { source: "", detail: "", owner: "", seller: localParty(), buyer: localParty(),
    header: { "Currency code": fixed("EUR") }, references: {}, payments: {}, lines: {} };
}

// Only suggest fields already present in the Rok 2017 order profile.
// The operator still confirms the unit, tax treatment and price basis.
export function orderMapping(): Mapping {
  const m = blankMapping();
  m.source = "Zakazka";
  m.detail = "Tovar";
  m.owner = "C.Zakazky";
  m.header.Number = { kind: "column", column: "C.Faktury" };
  for (const [field, column] of Object.entries({
    Name: "Nazov", "Registration ID": "ICO", "Tax ID": "DIC", "VAT ID": "IC DPH",
    Street: "Ulica", City: "Mesto", "Postal code": "PSC", Country: "Stat",
  })) m.buyer[field] = { kind: "column", link: "Odberatel", column };
  for (const [field, column] of Object.entries({
    Item: "Tovar", Quantity: "PocetMJ", "Unit price": "JPC", "VAT rate": "DPH %",
  })) m.lines[field] = { kind: "column", column };
  return m;
}

export class InvoiceProblem extends Error {
  constructor(key: string, field: string) {
    super(key);
    this.field = field;
  }
  field: string;
}

export function validTranslations(pairs: [string, string][] | undefined, codes?: string) {
  if (pairs === undefined) return true;
  if (!Array.isArray(pairs)) return false;
  const seen = new Set<string>();
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2 || pair.some(s => typeof s !== "string" || !s.trim())) return false;
    const [from, to] = pair.map(s => s.trim());
    if (seen.has(from) || (codes && codeLists[codes] && !codeLists[codes].has(to))) return false;
    seen.add(from);
  }
  return true;
}

export function validCurrency(binding?: Binding) {
  return binding?.kind === "column" || (binding?.kind === "constant" && codeLists.ISO4217.has(binding.value.trim()));
}

export function parseMapping(json: string): Mapping {
  const m = JSON.parse(json) as Mapping;
  const invalid = new InvoiceProblem("erp-invalid", "Mapping");
  if (!m || ![m.source, m.detail, m.owner].every(v => typeof v === "string" && v.trim())) throw invalid;
  for (const group of groupNames) {
    if (!m[group] || typeof m[group] !== "object" || Array.isArray(m[group])) throw invalid;
    for (const [field, b] of Object.entries(m[group])) {
      if (!groups[group].includes(field) || !b) throw invalid;
      switch (b.kind) {
        case "manual": break;
        case "constant":
          if (typeof b.value !== "string") throw invalid;
          break;
        case "column":
          if (!b.column || typeof b.column !== "string" || (b.link !== undefined && typeof b.link !== "string")) throw invalid;
          if (!validTranslations(b.translations, fieldSpec(group, field).codes)) throw invalid;
          if (b.translations) b.translations = b.translations.map(([from, to]) => [from.trim(), to.trim()]);
          break;
        default: throw invalid;
      }
    }
  }
  if (!validCurrency(m.header["Currency code"])) throw invalid;
  return m;
}

function readFields(group: Group, mapping: Mapping, source: Source, columns: Columns, currency?: string, fields = groups[group]): Row {
  return Object.fromEntries(fields.map(field => {
    const b = mapping[group][field];
    if (!b || b.kind === "manual") return [field, ""];
    if (b.kind === "constant") return [field, b.value.trim()];
    const target = b.link ? source.resolved_links?.[b.link] : undefined;
    const row = b.link ? target?.saved?.data : source.data;
    const column = (b.link ? columns.linked[b.link] : columns.direct)?.find(c => c.name === b.column);
    const path = [b.link, b.column].filter(Boolean).join(" → ");
    // A genuinely empty optional link has no snapshot. A set but
    // inaccessible, deleted or missing link must still fail closed.
    if (b.link && !target && source.data[b.link]?.trim() === ""
      && (!required[group].includes(field) || group === "payments" || group === "references")
      && columns.direct.some(c => c.name === b.link && c.link_target) && column && !column.link_target) return [field, ""];
    if (!row || !column || column.link_target || !Object.hasOwn(row, b.column)
      || (target && target.status !== LinkStatus.Current && target.status !== LinkStatus.Superseded)) {
      throw new InvoiceProblem("erp-unreadable", path);
    }
    const value = row[b.column].trim();
    if (!value && !required[group].includes(field)) return [field, ""];
    // A projected amount can have currency metadata even when the API
    // provides no writable cell kind. Its row currency takes precedence.
    if (column.cell_kind === CellKind.Money || column.currency || column.currency_column) {
      const unit = column.currency_column ? row[column.currency_column] : column.currency;
      const expected = field === "VAT total in EUR" ? "EUR" : currency;
      if (!["Unit price", "Gross price", "Price discount", "Paid amount", "Rounding", "VAT total in EUR"].includes(field)
        || !unit || unit !== expected || b.translations?.length) {
        throw new InvoiceProblem("erp-currency", path);
      }
    }
    if (!b.translations?.length || !value) return [field, value];
    const match = b.translations.find(([from]) => from.trim() === value);
    if (!match) throw new InvoiceProblem("erp-untranslated", path + " = " + value);
    return [field, match[1].trim()];
  }));
}

export function populate(mapping: Mapping, order: Source, children: Source[], root: Columns, detail: Columns): Invoice {
  if (!children.length) throw new InvoiceProblem("erp-no-lines", mapping.detail);
  const seen = new Set<string>();
  const currency = readFields("header", mapping, order, root, undefined, ["Currency code"])["Currency code"];
  const header = readFields("header", mapping, order, root, currency);
  if (!header["Currency code"]) throw new InvoiceProblem("erp-currency", "Currency code");
  const lines = children.map(child => {
    const id = child.data.id;
    if (!id || seen.has(id) || child.data[mapping.owner] !== order.data.id) {
      throw new InvoiceProblem("erp-stale", mapping.detail);
    }
    seen.add(id);
    return { ...readFields("lines", mapping, child, detail, header["Currency code"]), "Source table": mapping.detail, "Source record": id };
  });
  function optional(group: "payments" | "references") {
    const row = readFields(group, mapping, order, root);
    return Object.values(row).some(Boolean) ? [row] : [];
  }
  return {
    header: { ...header, "Type code": "380", "Source table": mapping.source, "Source record": order.data.id },
    seller: readFields("seller", mapping, order, root), buyer: readFields("buyer", mapping, order, root),
    lines, adjustments: [], payments: optional("payments"), references: optional("references"),
  };
}

// Multiply at the original precision, rounding the line only once. All
// accumulated amounts, including document adjustments, are integer cents.
function decimal(value: string, field: string) {
  if (!/^\d{1,29}(?:\.\d{1,28})?$/.test(value)) throw new InvoiceProblem("erp-invalid", field);
  const [whole, fraction = ""] = value.split(".");
  const units = BigInt(whole + fraction);
  if (units > (1n << 96n) - 1n) throw new InvoiceProblem("erp-invalid", field);
  return { units, scale: 10n ** BigInt(fraction.length) };
}
function round(n: bigint, d: bigint) { return (2n * n + d) / (2n * d); }
function check(row: Row, section: Section, label: string) {
  const missing = required[section].find(f => !row[f]?.trim());
  if (missing) throw new InvoiceProblem("erp-missing", label + " · " + missing);
  for (const field of inputs[section]) {
    if (row[field] && dateFields.has(field) && !isCanonicalDate(row[field])) {
      throw new InvoiceProblem("erp-invalid", label + " · " + field);
    }
    const { codes } = fieldSpec(section, field);
    if (row[field] && codes && codeLists[codes] && !codeLists[codes].has(row[field])) {
      throw new InvoiceProblem("erp-invalid", label + " · " + field + " (" + codes + ")");
    }
  }
}

function hundredths(value: string, field: string) {
  const negative = field === "Rounding" && value.startsWith("-");
  const amount = decimal(negative ? value.slice(1) : value, field);
  if (amount.scale > 100n) throw new InvoiceProblem("erp-invalid", field);
  return amount.units * (negative ? -100n : 100n) / amount.scale;
}

export function adjustmentMoney(row: Row) {
  return {
    amount: hundredths(row.Amount, "Amount"),
    base: row["Base amount"] ? hundredths(row["Base amount"], "Base amount") : undefined,
  };
}

function adjustmentAmount(row: Row, section: "adjustments" | "line_adjustments", label: string) {
  check(row, section, label);
  if (!["true", "false"].includes(row.Charge)) throw new InvoiceProblem("erp-invalid", "ChargeIndicator");
  if (!row.Reason && !row["Reason code"]) throw new InvoiceProblem("erp-missing", label + " · Reason");
  const codes = row.Charge === "true" ? codeLists.UNCL7161 : codeLists.UNCL5189;
  if (row["Reason code"] && !codes.has(row["Reason code"])) throw new InvoiceProblem("erp-invalid", label + " · Reason code");
  const { amount: cents, base } = adjustmentMoney(row);
  if (row.Percentage || row["Base amount"]) {
    if (!row.Percentage || base === undefined) throw new InvoiceProblem("erp-missing", label + " · R041/R042");
    const percent = decimal(row.Percentage, label + " · Percentage");
    if (round(base * percent.units, 100n * percent.scale) !== cents) throw new InvoiceProblem("erp-invalid", label + " · R040");
  }
  return cents;
}

function lineProduct(line: Row, label: string) {
  const qty = decimal(line.Quantity, label + " · Quantity");
  const price = decimal(line["Unit price"], label + " · Unit price");
  const base = decimal(line["Base quantity"] || "1", label + " · Base quantity");
  if (!qty.units || !base.units) throw new InvoiceProblem("erp-invalid", label + " · Quantity");
  if (line["Price discount"] || line["Gross price"]) {
    const discount = decimal(line["Price discount"], label + " · BT-147");
    if (line["Gross price"]) {
      const gross = decimal(line["Gross price"], label + " · BT-148");
      if (gross.units * price.scale * discount.scale !==
        (price.units * discount.scale + discount.units * price.scale) * gross.scale) {
        throw new InvoiceProblem("erp-invalid", label + " · R046");
      }
    }
  }
  // BT-146 already includes the price discount. Round the product before
  // applying the independent BG-27 and BG-28 amounts.
  return round(qty.units * price.units * base.scale * 100n, qty.scale * price.scale * base.units);
}

export function calculate(input: Invoice) {
  const clean = (row: Row): Row => Object.fromEntries(Object.entries(row).map(([field, value]) => [field, value.trim()]));
  const header = clean(input.header);
  const seller = clean(input.seller);
  const buyer = clean(input.buyer);
  const adjustments = input.adjustments.map(clean);
  const payments = input.payments.map(clean);
  const references = input.references.map(clean);
  check(header, "header", "header");
  const foreign = header["Currency code"] !== "EUR";
  if (foreign !== Boolean(header["VAT total in EUR"])) throw new InvoiceProblem("erp-eur", "BT-6, BT-111");
  header["VAT currency"] = foreign ? "EUR" : "";
  const euroVat = foreign ? hundredths(header["VAT total in EUR"], "BT-111") : undefined;
  if (header["Type code"] && header["Type code"] !== "380") throw new InvoiceProblem("erp-invalid", "BT-3");
  header["Type code"] = "380";
  if (!header["Order reference"] && !header["Buyer reference"]) throw new InvoiceProblem("erp-reference", "");
  if (header["Delivery date"] && header["Delivery date"] !== header["Issue date"] && !header["Tax point date"]) {
    throw new InvoiceProblem("erp-tax-date", "BT-7");
  }
  for (const [party, section, label] of [[seller, "seller", "seller"], [buyer, "buyer", "buyer"]] as const) {
    check(party, section, label);
    if (party.Country !== "SK") throw new InvoiceProblem("erp-domestic", label);
    if (!/^\d{10}$/.test(party["Tax ID"])) throw new InvoiceProblem("erp-invalid", label + " · Tax ID");
    if (party["Registration ID"] && !/^\d{8}$/.test(party["Registration ID"])) throw new InvoiceProblem("erp-invalid", label + " · Registration ID");
    if (party["VAT ID"] && !/^SK\d{10}$/.test(party["VAT ID"])) throw new InvoiceProblem("erp-invalid", label + " · VAT ID");
  }
  references.forEach((row, i) => check(row, "references", "BG-3 #" + (i + 1)));
  payments.forEach((row, i) => {
    const label = "BG-16 #" + (i + 1);
    check(row, "payments", label);
    if (["49", "59"].includes(row["Payment means"]) && !row["Mandate reference"]) {
      throw new InvoiceProblem("erp-missing", label + " · BT-89 (R061)");
    }
    if ((["30", "58"].includes(row["Payment means"]) || row["Payment provider ID"]) && !row.IBAN) {
      throw new InvoiceProblem("erp-missing", label + " · IBAN (BT-84)");
    }
  });
  if (!input.lines.length) throw new InvoiceProblem("erp-no-lines", "");
  if (input.lineAdjustments && input.lineAdjustments.length !== input.lines.length) throw new InvoiceProblem("erp-stale", "BG-27");
  const groups = new Map<string, { category: string; rate: string; base: bigint }>();
  function add(row: Row, cents: bigint, label: string) {
    const category = row["VAT category"];
    const raw = row["VAT rate"] ?? "";
    const rate = raw.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "").replace(/^0+(?=\d)/, "");
    if (category === "O") {
      if (raw) throw new InvoiceProblem("erp-vat", label);
    } else {
      const percent = decimal(raw, label + " · VAT rate");
      if (category === "S" ? !percent.units : !["Z", "E", "AE"].includes(category) || percent.units !== 0n) {
        throw new InvoiceProblem("erp-vat", label);
      }
    }
    const key = category + "/" + rate;
    const group = groups.get(key) ?? { category, rate, base: 0n };
    group.base += cents;
    groups.set(key, group);
  }
  let sum = 0n, charges = 0n, allowances = 0n;
  const lines = input.lines.map((raw, i) => {
    const line = clean(raw);
    const label = "#" + (i + 1);
    check(line, "lines", label);
    let cents = lineProduct(line, label);
    const changes = (input.lineAdjustments?.[i] ?? []).map(clean);
    for (const change of changes) {
      const amount = adjustmentAmount(change, "line_adjustments", label);
      cents += change.Charge === "true" ? amount : -amount;
    }
    if (cents < 0n) throw new InvoiceProblem("erp-invalid", label + " · BT-131");
    add(line, cents, label);
    sum += cents;
    return { row: { ...line, "Line ID": String(i + 1) }, cents, changes };
  });
  for (const row of adjustments) {
    const cents = adjustmentAmount(row, "adjustments", "BG-20 / BG-21");
    if (row.Charge === "true") charges += cents;
    else allowances += cents;
    add(row, row.Charge === "true" ? cents : -cents, row.Reason || row["Reason code"]);
  }
  const categories = new Set(Array.from(groups.values(), group => group.category));
  if (categories.has("O") && (categories.size !== 1 || seller["VAT ID"] || buyer["VAT ID"])) {
    throw new InvoiceProblem("erp-invalid", "BR-O-02 / BR-O-11");
  }
  if ((categories.has("S") || categories.has("Z")) && !seller["VAT ID"]) throw new InvoiceProblem("erp-missing", "BT-31");
  if (!seller["VAT ID"] && !seller["Registration ID"]) throw new InvoiceProblem("erp-missing", "BR-CO-26 · Registration ID");
  if (categories.has("AE") && !buyer["VAT ID"] && !buyer["Registration ID"]) {
    throw new InvoiceProblem("erp-missing", "BR-AE-02 · VAT ID · Registration ID");
  }
  seller["Tax registration"] = !seller["VAT ID"] && !categories.has("O") ? seller["Tax ID"] : "";
  let tax = 0n;
  const vat = Array.from(groups.values(), ({ category, rate, base }): {
    category: string; rate: string; base: bigint; cents: bigint; reason?: string; code?: string;
  } => {
    if (base < 0n) throw new InvoiceProblem("erp-invalid", "VAT " + rate + "%");
    const percent = decimal(rate || "0", "VAT rate");
    const cents = round(base * percent.units, 100n * percent.scale);
    tax += cents;
    const part = { category, rate, base, cents };
    if (category === "AE") return { ...part, reason: "prenesenie daňovej povinnosti", code: "VATEX-EU-AE" };
    if (category === "O") return { ...part, reason: "Nie je predmetom DPH", code: "VATEX-EU-O" };
    if (category === "E") {
      const reason = input.exemptionReason?.trim();
      if (!reason) throw new InvoiceProblem("erp-missing", "BT-120");
      return { ...part, reason, code: "" };
    }
    return part;
  });
  const net = sum + charges - allowances;
  const paid = hundredths(header["Paid amount"] || "0", "Paid amount");
  const rounding = hundredths(header.Rounding || "0", "Rounding");
  const payable = net + tax - paid + rounding;
  if (payable > 0n && !header["Due date"] && !header["Payment terms"]) throw new InvoiceProblem("erp-due", "BR-CO-25");
  const totals: Record<string, bigint> = {
    "Line total": sum, Allowances: allowances, Charges: charges, "Tax exclusive total": net,
    "Tax total": tax, "Tax inclusive total": net + tax, "Payable amount": payable,
  };
  if (header["Paid amount"]) totals["Paid amount"] = paid;
  if (header.Rounding) totals.Rounding = rounding;
  return { seller, buyer, header, lines, adjustments, payments, references, vat, euroVat, totals };
}
