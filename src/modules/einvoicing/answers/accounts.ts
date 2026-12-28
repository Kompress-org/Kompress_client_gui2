import { Code } from "@/shared/record-warnings/RecordWarnings";
import { einvoicingApi, InboxView, ReceivedKind, type ReceivedDocument } from "../api";
import { ProviderApproval } from "../postman/model";
import { isRejected } from "../received/state";
import { Delivery, Status, wentOut } from "./model";
import type { OwnTables, Unknown } from "./ownTables";

type Source = { number: string; date: string };
/** An account the supplier used before. */
export type KnownAccount = Source & { ibans: string[] };
/**
 * `before` is missing when our own invoices do not hold the earlier account, `since` names the first one that already has the new account.
 * With `unknown` one of those may be written in the own tables, but nobody can tell.
 */
export type AccountChange = { ibans: string[]; before?: KnownAccount; since?: Source; unknown?: Unknown };
/**
 * An earlier invoice vouches for the account. `since` is told while the account is new or the postman still warns of it. With `unseen` the
 * account changed, but nobody approved an invoice with it and nobody can tell whether a person saw the warning.
 */
export type Vouched = { since?: Source; unseen?: boolean };
/** Without both the account is the one we always saw. */
export type Compared = { account: AccountChange | null; vouched: Vouched | null };

/** People and programs write the same account with other spaces and letters. */
export const plainIban = (iban: string) => iban.replace(/\s/g, "").toUpperCase();
/** The same with the name of a company. */
const plainName = (name: string) => name.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

export const warnedOfIban = (item: ReceivedDocument) => item.warnings.some(warning => warning.kind?.ProviderWarning?.code === Code.IbanChanged);
const sourceOf = ({ document_id, issue_date }: ReceivedDocument): Source => ({ number: document_id, date: issue_date });

/** Somebody accepted the invoice. Without an approval at the account a message says it, also one that nobody could deliver. */
function isAccepted({ provider_approval, answer_summary }: ReceivedDocument) {
  const latest = answer_summary?.latest;
  if (provider_approval === ProviderApproval.Approved) return true;
  if (latest?.answer.status !== Status.Accepted && latest?.answer.status !== Status.Paid) return false;
  return wentOut(latest) || provider_approval === ProviderApproval.Unspecified && (latest.delivery === Delivery.NotSupported || latest.delivery === Delivery.NotPeppol);
}

/** An account of the invoice that the earlier one does not name. */
function hasNew(item: ReceivedDocument, earlier: ReceivedDocument) {
  const known = new Set(earlier.ibans.map(plainIban));
  return item.ibans.some(iban => !known.has(plainIban(iban)));
}

/** The earlier invoices of the same supplier page by page, the newest first. No page is read twice. */
export function earlierInvoices(profile: string, item: ReceivedDocument) {
  type Page = { rows: ReceivedDocument[]; next: string };
  const pages: Promise<Page>[] = [];
  const supplier = plainName(item.supplier_name);
  async function read(before_id: string): Promise<Page> {
    const { documents, next_before_id } = await einvoicingApi.einvoicingReceived({ profile_name: profile, channel: "", before_id,
      text: item.sender_participant_id, received_from: "", received_to: "", view: InboxView.All, review: null });
    // A self-billed document holds our own account, and a rejected one never says anything about the supplier's.
    return { next: next_before_id, rows: documents.filter(earlier => earlier.sender_participant_id === item.sender_participant_id
      && plainName(earlier.supplier_name) === supplier && earlier.kind !== ReceivedKind.SelfBilling && earlier.ibans.length > 0 && !isRejected(earlier)) };
  }
  return (index: number) => pages[index] ??= index ? pages[index - 1].then(({ next }) => read(next)) : read(item.id);
}
export type EarlierInvoices = ReturnType<typeof earlierInvoices>;

const PAGES = 5;
/** So many of the newest invoices are asked about first. Mostly one of them is written already. */
const FIRST = 5;
/** On so many invoices an accepted account still counts as new, and so many written ones vouch for it without an approval. */
const NEW = 3;

/** The newest invoice that is written in the own tables and passes the test. */
async function findWritten(rows: ReceivedDocument[], own: OwnTables, all: boolean, test: (row: ReceivedDocument) => boolean) {
  const kept = rows.filter(row => row.record_id);
  for (const count of all ? [FIRST, kept.length] : [FIRST]) {
    const written = await own.written(kept.slice(0, count).map(row => row.record_id!));
    const found = kept.find(row => written.has(row.record_id!) && test(row));
    if (found) return found;
  }
}

/**
 * Compares the account with the earlier invoices of the same supplier. It counts as changed until a person approved one of them or wrote
 * several into the own tables. The postman warns too, but its warning can come hours later. A single written one vouches for nothing,
 * because the page Connect tables does not show that the account changed.
 * Undefined when only the own tables can tell and it is not known yet which ones they are.
 */
export async function compareAccount(item: ReceivedDocument, earlier: EarlierInvoices, own?: OwnTables): Promise<Compared | undefined> {
  const same: Compared = { account: null, vouched: null };
  // On a self-billed document the account is our own.
  if (item.kind === ReceivedKind.SelfBilling) return same;
  const warned = warnedOfIban(item);
  if (!item.ibans.length || !item.sender_participant_id) return warned ? { account: { ibans: item.ibans }, vouched: null } : same;

  const rows: ReceivedDocument[] = [];
  const open = new Set(item.ibans.map(plainIban));
  const names = (row: ReceivedDocument) => row.ibans.some(iban => open.has(plainIban(iban)));
  const vouching = new Map<string, Set<string>>();
  /** Whether nothing is left to vouch for after this one, when every account needs so many of them. */
  function vouch(row: ReceivedDocument, needed: number) {
    for (const iban of row.ibans.map(plainIban)) {
      const by = vouching.get(iban) ?? new Set<string>();
      vouching.set(iban, by.add(row.id));
      if (by.size >= needed) open.delete(iban);
    }
    return !open.size;
  }
  function vouchedBy(row: ReceivedDocument): Vouched {
    const other = rows.findIndex(row => hasNew(item, row));
    const isNew = other > 0 && other <= NEW && rows.slice(other).every(row => hasNew(item, row));
    return isNew ? { since: sourceOf(rows[other - 1]) } : warned ? { since: sourceOf(row) } : {};
  }
  /** The postman warned of the account on an earlier invoice, maybe only after that one was written. */
  const doubted = () => rows.some(row => names(row) && warnedOfIban(row));

  let unknown: Unknown | undefined;
  for (let page = 0, more = true; more && page < PAGES; page++) {
    const { rows: read, next } = await earlier(page);
    rows.push(...read);
    more = next !== "0";
    const accepted = read.find(row => isAccepted(row) && vouch(row, 1));
    if (accepted) return { account: null, vouched: vouchedBy(accepted) };
    const differs = warned || doubted() || rows.some(row => hasNew(item, row));
    const candidates = rows.filter(row => row.record_id && names(row));
    // Nothing differs. More pages are read only when the newest invoices do not vouch either.
    if (!candidates.length || !differs && !more) continue;
    if (!own) return undefined;
    const written = await findWritten(candidates, own, differs, row => vouch(row, differs ? NEW : 1));
    if (written) return { account: null, vouched: { ...vouchedBy(written), ...differs && { unseen: true } } };
    unknown = own.unknown();
  }

  const others = rows.filter(row => hasNew(item, row));
  const accepted = others.findIndex(isAccepted);
  const newer = (accepted < 0 ? others : others.slice(0, accepted)).filter(row => row.record_id);
  if (newer.length && !own) return undefined;
  // An invoice nobody accepted yet is only the second best, and one that waits or that the postman warned of proves nothing.
  const before = own && await findWritten(newer, own, true, () => true) || others[accepted]
    || others.find(row => row.provider_approval !== ProviderApproval.Pending && !warnedOfIban(row));
  if (!before && !warned && !doubted()) return same;
  const since = rows.slice(0, before && rows.indexOf(before)).findLast(names);
  return { vouched: null, account: { ibans: item.ibans, ...before && { before: { ...sourceOf(before), ibans: before.ibans } },
    ...since && { since: sourceOf(since) }, ...unknown && { unknown } } };
}
