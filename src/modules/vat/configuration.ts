// Wire values from kompress.vat. Configuration contains names only.
export const Kind = { Date: 1, Number: 2, Text: 3, Currency: 4, Link: 5, Money: 6 } as const;
export const Role = {
  date: 1, currency: 2, amount: 4, rate: 5, category: 6, net: 7, tax: 8, gross: 9,
  summaryOwner: 10, summaryCategory: 11, summaryRate: 12, base: 13, vat: 14, reason: 15,
  lineTotal: 16, payable: 17, reasonCode: 24, dateFallback: 26,
} as const;
export const vatCategoryCodes = ["S", "AE", "O", "E", "Z", "K", "G"];
export type Field = keyof typeof Role;
export type Column = { name: string; kind: number; target: string; currency: string; computed: boolean };
export type Table = { name: string; columns: Column[] };
export type Setup = { enabled: boolean; tables: Table[]; documents: DocumentVat[]; rates: string };
export type DocumentVat = {
  header: string; lines: string; summary: string; fixed_currency: string; rates: string;
  columns: { role: number; name: string }[];
};
type Affected = { count: number; documents: { name: string; message_key: string; message_args: Record<string, string> }[] };
/** `applied` is false when stored values would be lost, and then nothing was changed. */
export type EnableResult = { applied: boolean; replaced: Affected | null; uncalculable: Affected | null; locked: number };
export type Draft = { header: string; lines: string; summary: string; fixed: string; fields: Partial<Record<Field, string>> };
export const lineFields: Field[] = ["amount", "rate", "category"];
const headerFields: Field[] = ["date", "dateFallback", "currency"];
export const totals: Field[] = ["net", "tax", "gross", "lineTotal", "payable"];
export const summaryFields: Field[] = ["summaryOwner", "summaryCategory", "summaryRate", "base", "vat", "reason", "reasonCode"];

const aliases: Record<Field, string[]> = {
  date: ["Supply date", "Delivery date", "Dátum dodania", "Datum dodání", "Teljesítés dátuma", "Date", "Dátum", "Datum", "Issue date", "Dátum vystavenia"],
  dateFallback: ["Issue date", "Dátum vystavenia", "Datum vystavení", "Kiállítás dátuma"],
  currency: ["Currency code", "Currency", "Mena"], summaryOwner: [],
  amount: ["Line amount", "Net amount", "Net", "Suma bez DPH"],
  rate: ["VAT rate", "Rate", "Sadzba DPH"], category: ["VAT category", "Category", "Kategória DPH"],
  net: ["Tax exclusive total", "Net", "Net total", "Spolu bez DPH"], tax: ["Tax total", "VAT", "DPH"],
  gross: ["Tax inclusive total", "Gross", "Gross total", "Spolu s DPH"],
  lineTotal: ["Line total"], payable: ["Payable amount"],
  summaryCategory: ["VAT category", "Category", "Kategória DPH"], summaryRate: ["VAT rate", "Rate", "Sadzba DPH"],
  base: ["Taxable amount", "Base", "Základ dane"], vat: ["Tax amount", "VAT", "DPH"],
  reason: ["Exemption reason", "Dôvod oslobodenia"], reasonCode: ["Exemption reason code", "Kód oslobodenia"],
};

export function candidates(table: Table | undefined, field: Field, header: string): Column[] {
  return table?.columns.filter(c => {
    if (c.computed && (summaryFields.includes(field) || totals.includes(field))) return false;
    switch (field) {
      case "date": case "dateFallback": return c.kind === Kind.Date;
      case "currency": return c.kind === Kind.Currency || c.kind === Kind.Text;
      case "summaryOwner": return c.kind === Kind.Link && c.target === header;
      case "rate": case "summaryRate": return c.kind === Kind.Number;
      case "category": case "summaryCategory": case "reason": case "reasonCode": return c.kind === Kind.Text;
      default: return c.kind === Kind.Number || c.kind === Kind.Money;
    }
  }) ?? [];
}

// Offer possible line tables. The server resolves the link and reports ambiguous routes.
export function lineTables(tables: Table[], header: string) {
  const targets = new Set([header]);
  for (const column of tables.find(t => t.name === header)?.columns ?? []) {
    if (column.kind === Kind.Link) targets.add(column.target);
  }
  return tables.filter(t => t.name !== header && t.columns.some(c => c.kind === Kind.Link && targets.has(c.target)));
}

function suggest(table: Table | undefined, field: Field, header: string): string {
  const options = candidates(table, field, header);
  for (const alias of aliases[field]) {
    const match = options.find(c => c.name.toLowerCase() === alias.toLowerCase());
    if (match) return match.name;
  }
  if (field === "currency") return options.find(c => c.kind === Kind.Currency)?.name ?? "";
  if (options.length === 1 && ["date", "summaryOwner"].includes(field)) return options[0].name;
  return "";
}

export function selectHeader(tables: Table[], header: string): Draft {
  const table = tables.find(t => t.name === header);
  const links = lineTables(tables, header);
  const lines = links.find(t => t.name === header + "_lines") ?? links.find(t => suggest(t, "amount", header));
  const summary = links.find(t => t !== lines && candidates(t, "summaryOwner", header).length && [header + "_vat", header.replace(/s$/, "") + "_vat"].includes(t.name) && suggest(t, "base", header));
  const draft: Draft = { header, lines: "", summary: "", fixed: "EUR", fields: {} };
  for (const field of [...headerFields, ...totals]) draft.fields[field] = suggest(table, field, header);
  if (draft.fields.dateFallback === draft.fields.date) draft.fields.dateFallback = "";
  return selectChild(selectChild(draft, "lines", lines), "summary", summary);
}

export function selectChild(draft: Draft, key: "lines" | "summary", table?: Table): Draft {
  const fields = { ...draft.fields };
  for (const field of key === "lines" ? lineFields : summaryFields) fields[field] = suggest(table, field, draft.header);
  const next = { ...draft, [key]: table?.name ?? "", fields };
  return key === "lines" ? selectAmount(next, table, fields.amount ?? "") : next;
}

export function selectAmount(draft: Draft, table: Table | undefined, amount: string): Draft {
  const fixed = table?.columns.find(c => c.name === amount)?.currency;
  const fields = { ...draft.fields, amount };
  if (fixed) fields.currency = "";
  return { ...draft, fields, fixed: fixed || draft.fixed };
}

export type Problem = { kind: "missing"; field: Field | "header" | "lines" } | { kind: "repeated"; name: string } | { kind: "currency" };

const fixedCurrency = (draft: Draft) => draft.fields.currency ? "" : draft.fixed.trim().toUpperCase();

/** What still keeps VAT from being enabled. The server creates everything else that is empty. */
export function problems(draft: Draft): Problem[] {
  const { header, lines, summary, fields } = draft;
  const found: Problem[] = [];
  if (!header) found.push({ kind: "missing", field: "header" });
  if (!lines) found.push({ kind: "missing", field: "lines" });
  const required: Field[] = ["date"];
  if (lines) required.push("amount");
  if (summary) required.push("summaryOwner", "summaryCategory", "summaryRate", "base", "vat");
  for (const field of required) if (!fields[field]) found.push({ kind: "missing", field });
  if (lines && lines === summary) found.push({ kind: "repeated", name: lines });
  for (const group of [[...headerFields, ...totals], lineFields, summary ? summaryFields : []]) {
    const chosen = group.map(field => fields[field]).filter(name => !!name) as string[];
    for (const name of new Set(chosen.filter((name, index) => chosen.indexOf(name) !== index))) found.push({ kind: "repeated", name });
  }
  if (!fields.currency && !/^[A-Z]{3}$/.test(fixedCurrency(draft))) found.push({ kind: "currency" });
  return found;
}

export function documentRequest(draft: Draft): DocumentVat | null {
  if (problems(draft).length) return null;
  const { header, lines, summary, fields } = draft;
  const columns = (Object.keys(Role) as Field[]).flatMap(key => {
    const name = fields[key];
    return name && (summary || !summaryFields.includes(key)) ? [{ role: Role[key], name }] : [];
  });
  return { header, lines, summary, fixed_currency: fixedCurrency(draft), columns, rates: "" };
}
