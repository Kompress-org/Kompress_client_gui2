import { adjustment, header, item, party } from "./setup.ts";

const CellKind = { Money: 6 } as const;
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
  lines: Fields;
};
export type Invoice = { header: Row; seller: Row; buyer: Row; lines: Row[]; adjustments: Row[] };
export type Column = {
  name: string; link_target?: string; currency?: string; currency_column?: string;
  cell_kind: number;
};
export type Columns = { direct: Column[]; linked: Record<string, Column[]> };
export const groups = { header, seller: party, buyer: party, lines: item };
export type Group = keyof typeof groups;
export const groupNames = Object.keys(groups) as Group[];
export const required: Record<Group, string[]> = {
  header: ["Number", "Issue date", "Due date", "Currency code", "Payment means"],
  buyer: ["Name", "Country", "Electronic address", "Electronic address scheme"],
  seller: ["Name", "Country", "Electronic address", "Electronic address scheme"],
  lines: item,
};
export const dateFields = new Set(["Issue date", "Due date", "Delivery date"]);

function fixed(value: string): Binding { return { kind: "constant", value }; }
export function blankMapping(): Mapping {
  const localParty = () => ({ Country: fixed("SK"), "Electronic address scheme": fixed("0245") });
  return { source: "", detail: "", owner: "", seller: localParty(), buyer: localParty(),
    header: { "Currency code": fixed("EUR") }, lines: {} };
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
    Street: "Ulica", City: "Mesto", "Postal code": "PSC", Country: "Stat", "Electronic address": "DIC",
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
          if (b.translations !== undefined && (!Array.isArray(b.translations)
            || b.translations.some(pair => !Array.isArray(pair) || pair.length !== 2 || pair.some(s => typeof s !== "string" || !s.trim()))
            || new Set(b.translations.map(([from]) => from)).size !== b.translations.length)) throw invalid;
          break;
        default: throw invalid;
      }
    }
  }
  return m;
}

function readFields(group: Group, mapping: Mapping, source: Source, columns: Columns, currency?: string): Row {
  return Object.fromEntries(groups[group].map(field => {
    const b = mapping[group][field];
    if (!b || b.kind === "manual") return [field, ""];
    if (b.kind === "constant") return [field, b.value.trim()];
    const target = b.link ? source.resolved_links?.[b.link] : undefined;
    const row = b.link ? target?.saved?.data : source.data;
    const column = (b.link ? columns.linked[b.link] : columns.direct)?.find(c => c.name === b.column);
    const path = [b.link, b.column].filter(Boolean).join(" → ");
    if (!row || !column || column.link_target || !Object.hasOwn(row, b.column)
      || (target && target.status !== LinkStatus.Current && target.status !== LinkStatus.Superseded)) {
      throw new InvoiceProblem("erp-unreadable", path);
    }
    const value = row[b.column].trim();
    // CellKind.Money. Only copy a price when its original currency is known.
    if (column.cell_kind === CellKind.Money) {
      const unit = column.currency || (column.currency_column && row[column.currency_column]);
      if (field !== "Unit price" || !unit || unit !== currency || b.translations?.length) {
        throw new InvoiceProblem("erp-currency", path);
      }
    }
    if (!b.translations?.length || !value) return [field, value];
    const match = b.translations.find(([from]) => from === value);
    if (!match) throw new InvoiceProblem("erp-untranslated", path + " = " + value);
    return [field, match[1]];
  }));
}

export function populate(mapping: Mapping, order: Source, children: Source[], root: Columns, detail: Columns): Invoice {
  if (!children.length) throw new InvoiceProblem("erp-no-lines", mapping.detail);
  const seen = new Set<string>();
  const header = readFields("header", mapping, order, root);
  if (!header["Currency code"]) throw new InvoiceProblem("erp-currency", "Currency code");
  const lines = children.map(child => {
    const id = child.data.id;
    if (!id || seen.has(id) || child.data[mapping.owner] !== order.data.id) {
      throw new InvoiceProblem("erp-stale", mapping.detail);
    }
    seen.add(id);
    return { ...readFields("lines", mapping, child, detail, header["Currency code"]), "Source table": mapping.detail, "Source record": id };
  });
  return {
    header: { ...header, "Type code": "380", "Source table": mapping.source, "Source record": order.data.id },
    seller: readFields("seller", mapping, order, root), buyer: readFields("buyer", mapping, order, root),
    lines, adjustments: [],
  };
}

// Multiply at the original precision, rounding the line only once. All
// accumulated amounts, including document adjustments, are integer cents.
function decimal(value: string, field: string) {
  if (!/^\d{1,29}(?:\.\d{1,28})?$/.test(value)) throw new InvoiceProblem("erp-invalid", field);
  const [whole, fraction = ""] = value.split(".");
  return { units: BigInt(whole + fraction), scale: 10n ** BigInt(fraction.length) };
}
function round(n: bigint, d: bigint) { return (2n * n + d) / (2n * d); }
function check(row: Row, fields: string[], label: string) {
  const missing = fields.find(f => !row[f]?.trim());
  if (missing) throw new InvoiceProblem("erp-missing", label + " · " + missing);
}
export function calculate(input: Invoice) {
  const clean = (row: Row): Row => Object.fromEntries(Object.entries(row).map(([field, value]) => [field, value.trim()]));
  const header = clean(input.header);
  const seller = clean(input.seller);
  const buyer = clean(input.buyer);
  const adjustments = input.adjustments.map(clean);
  check(header, required.header, "Faktúra");
  if (["30", "58"].includes(header["Payment means"])) check(header, ["IBAN"], "Faktúra");
  check(seller, required.seller, "Dodávateľ");
  check(buyer, required.buyer, "Odberateľ");
  if (!header["Order reference"]?.trim() && !header["Buyer reference"]?.trim()) throw new InvoiceProblem("erp-reference", "");
  if (!/^[A-Z]{3}$/.test(header["Currency code"])) throw new InvoiceProblem("erp-invalid", "Currency code");
  if (!input.lines.length) throw new InvoiceProblem("erp-no-lines", "");
  const groups = new Map<string, { category: string; rate: string; base: bigint }>();
  function add(row: Row, cents: bigint, label: string) {
    const category = row["VAT category"];
    const percent = decimal(row["VAT rate"], label + " · VAT rate");
    const rate = row["VAT rate"].replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "").replace(/^0+(?=\d)/, "");
    if (category === "S" ? !percent.units : category !== "Z" || percent.units !== 0n) {
      throw new InvoiceProblem("erp-vat", label);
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
    check(line, item, label);
    const qty = decimal(line.Quantity, label + " · Quantity");
    const price = decimal(line["Unit price"], label + " · Unit price");
    if (!qty.units) throw new InvoiceProblem("erp-invalid", label + " · Quantity");
    const cents = round(qty.units * price.units * 100n, qty.scale * price.scale);
    add(line, cents, label);
    sum += cents;
    return { row: { ...line, "Line ID": String(i + 1) }, cents };
  });
  for (const row of adjustments) {
    check(row, adjustment, "Zľavy a poplatky");
    const value = decimal(row.Amount, "Amount");
    if (value.scale > 100n || !["true", "false"].includes(row.Charge)) throw new InvoiceProblem("erp-invalid", "Amount");
    const cents = value.units * 100n / value.scale;
    if (row.Charge === "true") charges += cents;
    else allowances += cents;
    add(row, row.Charge === "true" ? cents : -cents, row.Reason);
  }
  let tax = 0n;
  const vat = Array.from(groups.values(), ({ category, rate, base }) => {
    if (base < 0n) throw new InvoiceProblem("erp-invalid", "VAT " + rate + "%");
    const percent = decimal(rate, "VAT rate");
    const cents = round(base * percent.units, 100n * percent.scale);
    tax += cents;
    return { category, rate, base, cents };
  });
  const net = sum + charges - allowances;
  return { seller, buyer, header, lines, adjustments, vat, totals: {
    "Line total": sum, Allowances: allowances, Charges: charges, "Tax exclusive total": net,
    "Tax total": tax, "Tax inclusive total": net + tax, "Payable amount": net + tax,
  } };
}
