import type { RowChanges } from "@/records/lib/recordRefresh";
import { Code } from "@/shared/record-warnings/RecordWarnings";
import { einvoicingApi, InboxView, ReceivedKind, type ReceivedDocument } from "../api";
import { isApproved, isRejected } from "../received/state";

type Source = { number: string; date: string };
/** An account the supplier used before. */
export type KnownAccount = Source & { ibans: string[] };
/** `before` is missing when our own invoices do not hold the earlier account, `since` names the first one that already has the new account. */
export type AccountChange = { ibans: string[]; before?: KnownAccount; since?: Source };
/** Without a change `since` names the earlier invoice with the account, as long as it is new or the postman still warns of it. */
export type Compared = { account: AccountChange | null; since?: Source };

/** People and programs write the same account with other spaces and letters. */
export const plainIban = (iban: string) => iban.replace(/\s/g, "").toUpperCase();
/** The same with the name of a company. */
const plainName = (name: string) => name.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

export const warnedOfIban = (item: ReceivedDocument) => item.warnings.some(warning => warning.kind?.ProviderWarning?.code === Code.IbanChanged);
const sourceOf = ({ document_id, issue_date }: ReceivedDocument): Source => ({ number: document_id, date: issue_date });
const ibansOf = ({ ibans }: ReceivedDocument) => [...new Set(ibans.map(plainIban))];
/** The accounts somebody confirmed when they approved this invoice. */
const confirmed = (item: ReceivedDocument) => isApproved(item) ? item.checklist!.decision!.verified_ibans.map(plainIban) : [];
/** On a self-billed document the account is our own, and without a sender nobody can tell whose invoices to look at. */
const comparable = ({ kind, ibans, sender_participant_id }: ReceivedDocument) => kind !== ReceivedKind.SelfBilling && ibans.length > 0 && !!sender_participant_id;

const PAGE = 200;
/** Every invoice of the same supplier that names an account, the newest first. A rejected one never says anything about the supplier's. */
export async function invoicesOf(profile: string, item: ReceivedDocument) {
  const rows: ReceivedDocument[] = [];
  if (!comparable(item)) return rows;
  const supplier = plainName(item.supplier_name);
  let before_id = "0";
  do {
    const { documents, next_before_id } = await einvoicingApi.einvoicingReceived({ profile_name: profile, channel: "", before_id, page_size: PAGE,
      text: item.sender_participant_id, received_from: "", received_to: "", view: InboxView.All, year: "" });
    rows.push(...documents.filter(row => row.sender_participant_id === item.sender_participant_id && plainName(row.supplier_name) === supplier && comparable(row) && !isRejected(row)));
    before_id = next_before_id;
  } while (before_id !== "0");
  return rows;
}

/** Read once. After `changed` whoever asks next gets the invoices as they are then, because a colleague may have rejected the one with the tick. */
export function supplierInvoices(profile: string, item: ReceivedDocument) {
  let rows: Promise<ReceivedDocument[]> | undefined;
  return { read: () => rows ??= invoicesOf(profile, item), changed: () => { rows = undefined; } };
}

/**
 * Whether another invoice than this one changed in the inbox. What changed on this one comes with it anyway, and asking the postman about
 * its account already writes to it. A decision is announced for the whole table.
 */
export function othersChanged(rows: RowChanges, { id }: Pick<ReceivedDocument, "id">) {
  const changed = rows ? rows.get("e_inbox") : "all";
  return changed === "all" || !!changed && [...changed].some(row => row !== id);
}

/** On so many invoices an account still counts as new. */
const NEW = 3;

/**
 * Compares the account with the other invoices of the same supplier. A changed one stays changed until a person approved an invoice with
 * the tick that they verified it. Neither links nor marks nor the number of invoices nor an approval without the tick settle that.
 */
export function compareAccount(item: ReceivedDocument, rows: ReceivedDocument[]): Compared {
  const warned = warnedOfIban(item);
  // Only the postman knows something about these, and only a tick on this very invoice settles it.
  const ticked = isApproved(item) && ibansOf(item).every(iban => confirmed(item).includes(iban));
  if (!comparable(item)) return { account: warned && !ticked && item.kind !== ReceivedKind.SelfBilling ? { ibans: item.ibans } : null };
  const earlier = rows.filter(({ id }) => BigInt(id) < BigInt(item.id));

  // A tick counts for every invoice, also when the person began with the newest one. What was read of this one can be older than `item`.
  const verified = new Set([item, ...rows.filter(({ id }) => id !== item.id)].flatMap(confirmed));
  const known = new Set(verified), doubted = new Set<string>(), seen = new Map<string, number>();
  let count = 0;
  /** The postman warned of the account and nobody verified it, or it is not on every invoice so far and none of them settled it. */
  const isChanged = (row: ReceivedDocument) => ibansOf(row).some(iban => !verified.has(iban) && (warnedOfIban(row) || doubted.has(iban))
    || !known.has(iban) && (seen.get(iban) ?? 0) < count);
  for (const row of [...earlier].reverse()) {
    // Whoever approves an account that did not change has nothing to verify.
    const settled = isApproved(row) && !isChanged(row);
    for (const iban of ibansOf(row)) {
      if (settled) known.add(iban);
      if (warnedOfIban(row)) doubted.add(iban);
      seen.set(iban, (seen.get(iban) ?? 0) + 1);
    }
    count++;
  }

  const present = ibansOf(item);
  const names = (row: ReceivedDocument) => ibansOf(row).some(iban => present.includes(iban));
  const differs = (row: ReceivedDocument) => { const ibans = ibansOf(row); return present.some(iban => !ibans.includes(iban)); };
  if (!isChanged(item)) {
    const other = earlier.findIndex(differs);
    const isNew = other > 0 && other <= NEW && earlier.slice(other).every(differs);
    const since = isNew ? earlier[other - 1] : warned ? earlier.find(names) : undefined;
    return { account: null, ...since && { since: sourceOf(since) } };
  }
  // An account somebody settled comes first, then one the postman had no doubts about.
  const others = earlier.filter(differs);
  const before = others.find(row => ibansOf(row).every(iban => known.has(iban))) ?? others.find(row => !warnedOfIban(row)) ?? others[0];
  const since = earlier.slice(0, before && earlier.indexOf(before)).reverse().find(names);
  return { account: { ibans: item.ibans, ...before && { before: { ...sourceOf(before), ibans: before.ibans } }, ...since && { since: sourceOf(since) } } };
}
