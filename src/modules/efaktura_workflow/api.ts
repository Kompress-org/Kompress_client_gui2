import { invoke } from "@/shared/api/transport";
import type { Money } from "@/shared/utils/money";
import { formatTemporal } from "@/shared/temporal/temporal";

export const Action = { Pair: 1, Create: 2, Advance: 3, Refill: 4, Differences: 5, Discard: 6, Take: 8, Book: 9, Undo: 10, Pay: 11, Offset: 12, Receive: 13, AddParty: 14, Dashboard: 15, AddRate: 16 } as const;
export type ActionId = typeof Action[keyof typeof Action];
export const Next = { Make: 1, Open: 2, Post: 3, Payment: 4, Claim: 5, Stock: 6 } as const;
export type Choice = { id: number; name: string; paired: number };
export type Table = { id: number; name: string; global: boolean };
export type Column = { table: Table; name: string; id: number };
export type Rule = { direction: number; received: boolean; payment: boolean; type_code: string; mapping: string; template: string };
export type Mapping = { name: string; purpose: number; mapping: { source: Table; steps: { each: null; target: Table | null; distinct: boolean; assignments: { input: string; column: null; value: { kind: { Read: { record: boolean; path: null; column: Column } } } }[] }[] } };
export type Settings = {
  firms?: Table; orders?: Table; entries?: Table; items?: Table; receipts?: Table;
  register?: Column; tax_id?: Column; registration_id?: Column; bank_account?: Column;
  starter?: Record<string, Column>; warehouse?: Record<string, Column> | null;
  rules: Rule[]; mappings: Mapping[];
};
export type Setup = { settings: Settings | null; installed: boolean; sellers: Choice[] };
export type State = { label: string; order: number; sent: number; received: number; document: number; booking: number; status: string; year: string; advance: boolean; final_invoice: boolean; phase: number; next: number; unpaid?: Money; lines: Choice[]; payments: Choice[] };
export type Cell = { kind: { Money?: Money; Link?: { id: number }; Temporal?: string; Decimal?: string; Text?: string; Empty?: object; Integer?: number; Boolean?: boolean } };
export const money = (v?: Money | null) => v ? v.amount + " " + v.currency : "";
export function show(cell?: Cell | null) {
  const v = cell?.kind;
  if (!v || v.Empty) return "";
  if (v.Money) return money(v.Money);
  if (v.Link) return "#" + v.Link.id;
  if (v.Temporal) return formatTemporal(v.Temporal);
  return String(v.Text ?? v.Decimal ?? v.Integer ?? v.Boolean ?? "");
}
export type Question = { input: string; table?: Table; key: string; conditions: Record<string, Cell>; candidates: number[] };
export type Result = { states: State[]; firms: Choice[]; parties: number[]; vat_rules: Choice[]; directory: Choice[]; currency: string; ids: number[]; item: number; units: string;
  documents: { id: number; number: string; counted: Money }[];
  preview?: { questions: Question[]; rows: { table: Table; existing: number; changes: { field: string; before?: Cell; after?: Cell; linked_row?: number | null }[] }[] };
  posting?: { rows: { account: string; side: number; amount: Money }[] };
};
export function request(profile: string, action: ActionId, row?: State) {
  return { profile, action, apply: false, mapping: "", order: row?.order ?? 0, sent: row?.sent ?? 0, received: row?.received ?? 0,
    firm: 0, party: 0, own: false, parts: [] as { rule: number; base: Money }[], deduct: [] as number[],
    answers: { values: {}, choices: {} as Record<string, number> }, document: row?.document ?? 0, payment: 0, other_document: 0,
    amount: null as Money | null, date: "", note: "", booking: row?.booking ?? 0, line: row?.lines[0]?.id ?? 0, item: 0, units: "",
    number: "", buyer: false, rate: "", category: "S", reason: "" };
}
export type Job = ReturnType<typeof request>;
export const run = (payload: Job) => invoke<Result>("workflow_run", { payload });
export const settings = (profile: string) => invoke<Setup>("workflow_settings", { payload: { profile } });
export const configure = (profile: string, settings: Settings, seller: number) => invoke<Setup>("workflow_configure", { payload: { profile, settings, seller } });
