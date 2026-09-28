import { isCanonicalDate } from "../../lib/temporal.ts";

export const SALES_MODULE = "sales";
export const SaleKind = { Quote: 1, Order: 2 } as const;
export const SaleState = { Draft: 1, Sent: 2, Accepted: 3, Confirmed: 4, Cancelled: 5 } as const;
export const SalesAction = { MarkSent: 1, Revise: 2, Accept: 3, Cancel: 4, Deliver: 5, Invoice: 6, Return: 7, Credit: 8 } as const;
export const Integration = { Delivery: 1, Invoice: 2, Return: 3, Credit: 4, Pricing: 5 } as const;
export const Role = { Customer: 1, Item: 2, Quantity: 3, UnitPrice: 4, Date: 5, Reference: 6, Description: 7, Currency: 8, Posted: 9, Outstanding: 10, OriginalRecord: 11 } as const;
export type RecordRef = { table_id: string; row_id: string };
export type Party = { record: RecordRef | null; name: string; address: string };
export type Line = { id: string; item: RecordRef | null; description: string; unit: string; quantity: string; unit_price: string; total: string };
export type Progress = { line_id: string; delivered: string; invoiced: string; state: 1 | 2 };
export type Related = { kind: number; line_id: string; record: RecordRef | null; table_name: string; quantity: string; state: 1 | 2; outstanding: string };
export type Sale = { id: string; revision: string; kind: 1 | 2; state: 1 | 2 | 3 | 4 | 5; number: string; customer: Party | null;
  date: string; valid_until: string; promised_date: string; currency: string; terms: string; lines: Line[]; total: string;
  quote_id: string; order_id: string; progress: Progress[]; related: Related[]; activity: { at: string; actor: string; description: string }[]; expired: boolean };
export type FieldMapping = { role: number; column_id: string };
export type DefaultValue = { column_id: string; value: string };
export type Binding = { kind: number; table_id: string; fields: FieldMapping[]; defaults: DefaultValue[]; required_module: string;
  header_table_id: string; header_link_column_id: string; header_fields: FieldMapping[]; header_defaults: DefaultValue[] };
export type Settings = { revision: string; customer_table_id: string; item_table_id: string; currency: string; bindings: Binding[] };
export type Column = { id: string; name: string; field_type: string; linked_table_id: string; currency: string };
export type Table = { id: string; name: string; columns: Column[] };
export type Workspace = { sales: Sale[]; settings: Settings | null; tables: Table[]; enabled_modules: string[]; next_after_id: string; today: string };
export type Choice = { record: RecordRef | null; label: string };
export type ActionInput = { profile_name: string; operation_id: string; sale_id: string; expected_revision: string; action: number; reason: string; date: string; quantities: { line_id: string; quantity: string; original: RecordRef | null }[] };

type Validator = (v: unknown) => boolean;
const text: Validator = v => typeof v === "string";
const decimal: Validator = v => typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v);
const id: Validator = v => typeof v === "string" && /^[1-9]\d*$/.test(v);
const optional = (check: Validator): Validator => v => v === "" || check(v);
const nullable = (check: Validator): Validator => v => v === null || check(v);
const list = (check: Validator): Validator => v => Array.isArray(v) && v.every(check);
const enumeration = (...values: number[]): Validator => v => typeof v === "number" && values.includes(v);
const object = (shape: Record<string, Validator>): Validator => v => !!v && typeof v === "object" && !Array.isArray(v) && Object.entries(shape).every(([k, check]) => check((v as Record<string, unknown>)[k]));
const date: Validator = v => typeof v === "string" && isCanonicalDate(v);
const reference = object({ table_id: id, row_id: id });
const line = object({ id: text, item: nullable(reference), description: text, unit: text, quantity: decimal, unit_price: decimal, total: decimal });
const sale = object({ id: v => typeof v === "string" && /^[qo]:[1-9]\d*$/.test(v), revision: id, kind: enumeration(1,2), state: enumeration(1,2,3,4,5), number: text,
  customer: nullable(object({ record: nullable(reference), name: text, address: text })), date, valid_until: optional(date), promised_date: optional(date), currency: text, terms: text,
  lines: list(line), total: decimal, quote_id: text, order_id: text, expired: v => typeof v === "boolean",
  progress: list(object({ line_id: text, delivered: decimal, invoiced: decimal, state: enumeration(1,2) })),
  related: list(object({ kind: enumeration(1,2,3,4), line_id: text, record: nullable(reference), table_name: text, quantity: decimal, state: enumeration(1,2), outstanding: optional(decimal) })),
  activity: list(object({ at: text, actor: text, description: text })),
});
const field = object({ role: enumeration(1,2,3,4,5,6,7,8,9,10,11), column_id: id });
const defaults = list(object({ column_id: id, value: text }));
const binding = object({ kind: enumeration(1,2,3,4,5), table_id: id, fields: list(field), defaults, required_module: text, header_table_id: optional(id), header_link_column_id: optional(id), header_fields: list(field), header_defaults: defaults });
const settings = object({ revision: v => v === "0" || id(v), customer_table_id: optional(id), item_table_id: optional(id), currency: text, bindings: list(binding) });
function parse<T>(value: unknown, check: Validator): T { if (!check(value)) throw new Error("Invalid Sales response"); return value as T; }
export const parseAvailability = (value: unknown) => parse<{ enabled: boolean; readable: boolean }>(value, object({ enabled: v => typeof v === "boolean", readable: v => typeof v === "boolean" }));
export const parseSale = (value: unknown) => parse<Sale>(value, sale);
export const parseSettings = (value: unknown) => parse<Settings>(value, settings);
export const parseWorkspace = (value: unknown) => parse<Workspace>(value, object({ sales: list(sale), settings: nullable(settings), enabled_modules: list(text), next_after_id: text, today: date,
  tables: list(object({ id, name: text, columns: list(object({ id, name: text, field_type: text, linked_table_id: optional(id), currency: text })) })) }));
export const parseChoices = (value: unknown) => parse<{ choices: Choice[] }>(value, object({ choices: list(object({ record: nullable(reference), label: text })) }));
export const parsePrice = (value: unknown) => parse<{ amount: string; currency: string; found: boolean }>(value, object({ amount: optional(decimal), currency: text, found: v => typeof v === "boolean" }));
export const parseDocument = (value: unknown) => parse<{ text: string }>(value, object({ text }));

export function subtract(a: string, b: string): string {
  if (!decimal(a) || !decimal(b)) throw new Error("Invalid quantity");
  const scale = Math.max(a.split(".")[1]?.length ?? 0, b.split(".")[1]?.length ?? 0);
  const integer = (v: string) => { const [whole, fraction = ""] = v.replace(/^-/, "").split("."); return BigInt(whole + fraction.padEnd(scale, "0")) * (v.startsWith("-") ? -1n : 1n); };
  const result = integer(a) - integer(b); const sign = result < 0n ? "-" : "";
  const digits = (result < 0n ? -result : result).toString().padStart(scale + 1, "0");
  return sign + (scale ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}`.replace(/\.?0+$/, "") : digits);
}
export function attention(sale: Sale, today: string): boolean {
  if (sale.kind === SaleKind.Quote) return sale.state === SaleState.Sent || sale.expired;
  if (![SaleState.Confirmed, SaleState.Cancelled].includes(sale.state as 4 | 5)) return false;
  return sale.progress.some(p => p.state !== 1 || subtract(p.delivered, p.invoiced)[0] !== "-" && subtract(p.delivered, p.invoiced) !== "0")
    || (sale.state === SaleState.Confirmed && !!sale.promised_date && sale.promised_date < today && sale.lines.some(l => { const p = sale.progress.find(p => p.line_id === l.id); return !p || subtract(l.quantity, p.delivered) !== "0"; }));
}
export function newQuote(today: string, currency: string): Sale {
  return { id: "", revision: "", kind: 1, state: 1, number: "", customer: { record: null, name: "", address: "" }, date: today, valid_until: "", promised_date: "", currency, terms: "", lines: [newLine()], total: "0", quote_id: "", order_id: "", progress: [], related: [], activity: [], expired: false };
}
export function newLine(): Line { return { id: crypto.randomUUID(), item: null, description: "", unit: "", quantity: "1", unit_price: "0", total: "0" }; }
