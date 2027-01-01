import { translate as tr } from "@/i18n";
import { amountOf, type Money } from "@/shared/utils/money";
import { ReceivedKind, type ReceivedDocument } from "../../api";
import type { ProviderApproval } from "../../postman/model";
import { vatLabels } from "../readable/invoice";
import { unitText } from "../readable/units";
import { kindLabels } from "../state";
import { Field, ItemKind, type Checklist, type ChecklistSummary, type Difference, type Item, type Link, type LinkTarget } from "./model";

/** A link anywhere counts, whoever made it. The mark is only read when there is none. */
export const State = { Linked: "linked", NotNeeded: "notNeeded", Open: "open" } as const;
export type State = typeof State[keyof typeof State];
export function itemState({ links, linked_elsewhere, not_needed }: Pick<Item, "links" | "linked_elsewhere" | "not_needed">): State {
  return links.length || linked_elsewhere ? State.Linked : not_needed ? State.NotNeeded : State.Open;
}
export const openItems = (items: Item[]) => items.filter(item => itemState(item) === State.Open);

const sameItem = (one: Item, other: Item) => one.kind === other.kind && one.row === other.row;
/** Why a table refused a row is told only once, with what was created. It stays beside the item as long as that is open. `left` was open then. */
export const withReasons = (items: Item[], left: Item[]) => items.map(item => itemState(item) !== State.Open || item.not_certain ? item
  : { ...item, not_certain: left.find(other => sameItem(other, item))?.not_certain ?? "" });
/** A later read that tells a reason by itself also tells when it is settled, so nothing old may stand there then. `items` are from that read. */
export const stillUntold = (left: Item[], items: Item[]) => left.filter(item => !openItems(items).some(other => sameItem(other, item) && other.not_certain));

/** Whether something is open that a table could hold, but the person may change none of these tables. Then the button to link is not there. */
export const mayLinkNothing = (items: Item[], mayChange: (target: LinkTarget) => boolean) =>
  openItems(items).some(({ targets }) => targets.length > 0 && !targets.some(mayChange));

const reasonsOf = ({ not_certain }: Item) => not_certain.split("\n").filter(Boolean);
/**
 * What the program says beside every open item, or beside every open line of goods, is said once above the list. The items keep only the
 * reasons of their own.
 */
export function sharedReasons(items: Item[]) {
  const open = openItems(items), lines = open.filter(({ kind }) => kind === ItemKind.Line);
  const among = (group: Item[]) => group.length > 1 ? reasonsOf(group[0]).filter(reason => group.every(item => reasonsOf(item).includes(reason))) : [];
  const all = among(open), ofLines = among(lines).filter(reason => !all.includes(reason));
  const own = (item: Item) => reasonsOf(item).filter(reason => !all.includes(reason) && !(item.kind === ItemKind.Line && ofLines.includes(reason)));
  return { all, ofLines, items: items.map(item => ({ ...item, not_certain: own(item).join("\n") })) };
}

/** The same list with what the postman warns of now. */
export function withWarnings(checklist: Checklist, { channel, id, warnings }: ReceivedDocument): Checklist {
  const { document } = checklist;
  return document.channel !== channel || document.id !== id || JSON.stringify(document.warnings) === JSON.stringify(warnings) ? checklist
    : { ...checklist, document: { ...document, warnings } };
}

/**
 * Whether a decision was saved although its answer got lost. Approving again keeps the first time, it only settles what changed since,
 * and a message to the supplier waits then.
 */
export const wentThrough = (approval: ProviderApproval, before?: ChecklistSummary | null, now?: ChecklistSummary | null) => now?.decision?.approval === approval
  && (now.decision.decided_at !== before?.decision?.decided_at || !!before?.changed_since_decision && !now.changed_since_decision
    || !before?.decision?.postman_waiting && now.decision.postman_waiting);

const plainNumber = /^[+-]?(\d+)(?:\.(\d+))?$/;
/** Adds counts without rounding and without their sign, because a credit note turns it round. Undefined when one of them is not known. */
export function sumOf(counts: (string | undefined)[]): string | undefined {
  const parts = counts.map(count => plainNumber.exec(count ?? ""));
  if (!parts.length || parts.some(part => !part)) return undefined;
  const places = Math.max(...parts.map(part => (part![2] ?? "").length));
  const total = parts.reduce((sum, part) => sum + BigInt(part![1] + (part![2] ?? "").padEnd(places, "0")), 0n).toString().padStart(places + 1, "0");
  return plainCount(places ? `${total.slice(0, -places)}.${total.slice(-places)}` : total);
}
/** A count without the zeros that say nothing. What is no number stays as it is. */
export function plainCount(count: string) {
  return plainNumber.test(count) && count.includes(".") ? count.replace(/\.?0+$/, "") : count;
}

const money = (value: Money | null | undefined) => value ? tr("postman-money", { amount: amountOf(value), currency: value.currency }) : "";
const counted = (count: string, unit: string) => count && [plainCount(count), unitText(unit)].filter(Boolean).join(" ");
const joined = (parts: string[]) => parts.filter(Boolean).join(" · ");

/** A row without a rate names its category instead, such as reverse charge. */
function vatTitle(rate: string) {
  if (plainNumber.test(rate)) return tr("checklist-vat", { rate: plainCount(rate) });
  const label = vatLabels.get(rate);
  return joined([tr("received-read-vat"), label ? tr(label) : rate]);
}

/** What stands on the document, in one line and a smaller one under it. */
export function itemWords(item: Item, kind: ReceivedDocument["kind"]): { title: string; detail: string } {
  switch (item.kind) {
    case ItemKind.Document: return { title: tr(kindLabels[kind]), detail: joined([item.title, money(item.amount)]) };
    case ItemKind.Vat: return { title: vatTitle(item.title), detail: [money(item.amount), money(item.tax)].filter(Boolean).join(" + ") };
    case ItemKind.Line: return { title: item.title || tr("checklist-unnamed"), detail: joined([counted(item.quantity, item.unit), money(item.amount)]) };
  }
}

/** The year is named only when it is not the one the person works in. A shared table belongs to none. */
export const placeOf = ({ profile_name, table_name }: Pick<Link, "profile_name" | "table_name">, year: string) => profile_name === year || profile_name === "global" ? table_name : `${table_name} · ${profile_name}`;

/** One table can have several columns that point to the same thing. Only then the column is named too. */
export function targetNames(targets: LinkTarget[], year: string) {
  return targets.map(target => {
    const name = placeOf(target, year);
    return targets.filter(other => other.profile_name === target.profile_name && other.table_name === target.table_name).length > 1 ? `${name} · ${target.column}` : name;
  });
}

const differenceTexts: Record<Field, string> = {
  [Field.Quantity]: "checklist-differs", [Field.Amount]: "checklist-differs", [Field.Vat]: "checklist-differs-vat",
};
/** What is on the document and what the records say together. It only informs. */
export function differenceText({ field, on_document, in_tables, amount_on_document, amount_in_tables }: Difference, { links, unit }: Pick<Item, "links" | "unit">, kind: ReceivedDocument["kind"], year: string) {
  const [document, tables] = field === Field.Quantity ? [counted(on_document, unit), counted(in_tables, unit)] : [money(amount_on_document), money(amount_in_tables)];
  const places = [...new Set(links.map(link => placeOf(link, year)))];
  return tr(differenceTexts[field], { kind: kind === ReceivedKind.CreditNote ? "credit" : "invoice", document, place: places.length === 1 ? places[0] : tr("checklist-your-tables"), tables });
}

/** "10 of 10 ks" out of several records. Empty when there is nothing to add up or a difference already says it. */
export function togetherText({ links, quantity, unit, differences }: Item) {
  if (links.length < 2 || !quantity || differences.some(({ field }) => field === Field.Quantity)) return "";
  const sum = sumOf(links.map(link => link.quantity));
  return sum ? tr("checklist-together", { sum, total: counted(quantity, unit) }) : "";
}
/** What names a record under its table. The number of its row is an internal one and names nothing. */
export const recordName = ({ display, record }: Pick<Link, "display" | "record">) => display === `#${record}` ? "" : display;
export const linkQuantity = (link: Link, unit: string) => counted(link.quantity, unit);

/** How many records of which table were written, as one sentence. */
export function createdText(created: Link[], year: string) {
  const tables = new Map<string, number>();
  for (const link of created) tables.set(placeOf(link, year), (tables.get(placeOf(link, year)) ?? 0) + 1);
  return [...tables].map(([table, count]) => count > 1 ? `${table} ${count}×` : table).join(", ");
}
