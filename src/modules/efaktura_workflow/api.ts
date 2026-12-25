import { invoke } from "@/shared/api/transport";
import { translate as tr } from "@/i18n";
import type { Money } from "@/shared/utils/money";
import { formatTemporal } from "@/shared/temporal/temporal";

export enum Action { Create = 2, Advance, Refill, Differences, Discard, Available, Take, Book, Undo, Pay, Offset, Receive, AddParty, Dashboard, Order }
export enum Next { None, Make, Open, Post, Payment, Claim, Stock, Offset }
export enum Phase { None, New, Draft, Waiting, Issued, Unpaid, Done, Refused, Unclaimed, Stock, Unknown, Credit }
export const nextAction: Partial<Record<Next, Action>> = { [Next.Make]: Action.Create, [Next.Post]: Action.Book, [Next.Payment]: Action.Pay, [Next.Claim]: Action.Take, [Next.Stock]: Action.Receive, [Next.Offset]: Action.Offset };
export function nextLabel(s: State, profile: string) {
  if (s.next === Next.Open && s.phase !== Phase.Draft) return tr(s.phase === Phase.Refused ? "wf-fix-draft" : "wf-open");
  return tr("wf-next-" + s.next, { profile });
}
export type Choice = { id: number; name: string; iban: string };
export type Table = { id: number; name: string; global: boolean };
export type Column = { table: Table; name: string; id: number };
export type Account = { ledger: number; number: string };
export type Settings = {
  firms: Table; orders: Table; entries: Table; items: Table; receipts: Table;
  register?: Column; tax_id?: Column; registration_id?: Column; country?: Column; bank_account?: Column;
  starter: Record<string, Column>; warehouse: Record<string, Column>;
  due_days: number; unit: number; accounts: Account[]; templates: { name: string; kind: number }[];
};
export type Setup = { settings: Settings; installed: boolean; sellers: Choice[]; firms: Choice[]; chart: string[]; seller: number };
type Document = { id: number; number: string; counted: Money; selected: boolean; year: string };
type Payment = { id: number; amount: Money; booking: number; date: string; bookable: boolean; year: string };
export type State = { label: string; order: number; order_number: string; order_date: string; sent: number; received: number; document: number; booking: number;
  firm: string; status: string; year: string; advance: boolean; credit: boolean; debit: boolean; correction: boolean; final_invoice: boolean; phase: Phase; next: Next;
  date: string; due: string; tax_date: string; late: boolean; unpaid?: Money; total?: Money; payable?: Money; paid?: Money;
  payments: Payment[]; offsets: Document[]; book_payment: boolean; goods: boolean };
export type Goods = { line: number; quantity: string; name: string; card: string; service: boolean; item: number; units: string };
export type Cell = { kind: { Money?: Money; Link?: { id: number }; Temporal?: string; Decimal?: string; Text?: string; Empty?: object; Integer?: number; Boolean?: boolean } };
export const money = (v?: Money | null) => v ? v.amount + " " + v.currency : "";
export function show(cell: Cell | undefined, parties: Choice[]) {
  const v = cell?.kind;
  if (!v || v.Empty) return "";
  if (v.Money) return money(v.Money);
  if (v.Link) return parties.find(p => p.id === v.Link?.id)?.name ?? "";
  if (v.Temporal) return formatTemporal(v.Temporal);
  return String(v.Text ?? v.Decimal ?? v.Integer ?? v.Boolean ?? "");
}
export type Draft = { number: string; date: string; due: string; delivery: string; buyer: string; new_party: boolean; rates: string[]; zero_rule: number;
  lines: { name: string; quantity: string; price: Money; rate: string; total: Money }[]; taxes: { rate: string; base: Money; tax: Money }[]; payable?: Money };
export type Result = { states: State[]; items: Choice[]; parties: Choice[]; vat_rules: { id: number; category: string; rate: string }[];
  directory: Choice[]; currency: string; ids: number[]; goods: Goods[]; documents: Document[]; draft?: Draft; missing: number[]; chart: string[];
  preview?: { questions: { key: string; input: string; candidates: number[] }[]; rows: { changes: { field: string; before?: Cell; after?: Cell; linked_row?: number | null }[] }[] };
  posting?: { rows: { account: string; side: number; amount: Money }[] } };
export function request(profile: string, action: Action, row?: State) {
  return { profile, action, apply: false, book: action === Action.Pay && !!row?.book_payment, order: row?.order ?? 0, sent: row?.sent ?? 0, received: row?.received ?? 0,
    party: 0, accounts: [] as Account[], selected: false, parts: [] as { rule: number; gross: Money; rate: string }[], deduct: [] as number[],
    answers: { values: {}, choices: {} }, document: row?.document ?? 0, payment: 0, other_document: 0, goods: [] as Goods[],
    amount: null as Money | null, date: "", note: "", booking: row?.booking ?? 0, number: "", buyer: false, due: "", delivery: "", zero_rule: 0 };
}
export type Job = ReturnType<typeof request>;
export const run = (payload: Job) => invoke<Result>("workflow_run", { payload });
export const settings = (profile: string) => invoke<Setup>("workflow_settings", { payload: { profile } });
export const configure = (profile: string, settings: Settings, seller: number, firm: number, iban: string) =>
  invoke<Setup>("workflow_configure", { payload: { profile, settings: { ...settings, mappings: [] }, seller, firm, iban } });
