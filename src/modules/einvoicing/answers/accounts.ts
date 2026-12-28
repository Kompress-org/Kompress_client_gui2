import { Code } from "@/shared/record-warnings/RecordWarnings";
import { einvoicingApi, InboxView, ReceivedKind, type ReceivedDocument } from "../api";
import { ProviderApproval } from "../postman/model";
import { isRejected } from "../received/state";
import { Status, wentOut } from "./model";

type Source = { number: string; date: string };
/** An account the supplier used before, on an invoice nobody had doubts about. */
export type KnownAccount = Source & { ibans: string[] };
/** `before` is missing when our own invoices do not hold the earlier account, `since` names the first one that already has the new account. */
export type AccountChange = { ibans: string[]; before?: KnownAccount; since?: Source };

/** People and programs write the same account with other spaces and letters. */
export const plainIban = (iban: string) => iban.replace(/\s/g, "").toUpperCase();
/** The same with the name of a company. */
const plainName = (name: string) => name.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

export const warnedOfIban = (item: ReceivedDocument) => item.warnings.some(warning => warning.kind?.ProviderWarning?.code === Code.IbanChanged);
const sourceOf = ({ document_id, issue_date }: ReceivedDocument): Source => ({ number: document_id, date: issue_date });

/** Somebody looked at the invoice and accepted it with its account. */
function isAccepted({ provider_approval, answer_summary }: ReceivedDocument) {
  const latest = answer_summary?.latest;
  return provider_approval === ProviderApproval.Approved || latest?.answer.status === Status.Accepted && wentOut(latest);
}

/** An account of the invoice that the earlier one does not name. */
function hasNew(item: ReceivedDocument, earlier: ReceivedDocument) {
  const known = new Set(earlier.ibans.map(plainIban));
  return item.ibans.some(iban => !known.has(plainIban(iban)));
}

const PAGES = 5;

/**
 * Compares the account with the newest earlier invoice of the same supplier that proves something. The postman warns too, but its
 * warning can come hours later. `null` when nothing changed as far as anybody knows.
 */
export async function accountChange(profile: string, item: ReceivedDocument): Promise<AccountChange | null> {
  // On a self-billed document the account is our own.
  if (item.kind === ReceivedKind.SelfBilling) return null;
  const warned = warnedOfIban(item);
  if (!item.ibans.length) return warned ? { ibans: [] } : null;
  if (!item.sender_participant_id) return warned ? { ibans: item.ibans } : null;
  const supplier = plainName(item.supplier_name);
  let since: Source | undefined;
  let before = item.id;
  for (let page = 0; page < PAGES; page++) {
    const { documents, next_before_id } = await einvoicingApi.einvoicingReceived({ profile_name: profile, channel: "", before_id: before,
      text: item.sender_participant_id, received_from: "", received_to: "", view: InboxView.All, review: null });
    for (const earlier of documents) {
      if (earlier.sender_participant_id !== item.sender_participant_id || plainName(earlier.supplier_name) !== supplier) continue;
      // A self-billed document holds our own account. One that was rejected or still waits proves nothing.
      if (earlier.kind === ReceivedKind.SelfBilling || !earlier.ibans.length || isRejected(earlier) || earlier.provider_approval === ProviderApproval.Pending) continue;
      const accepted = isAccepted(earlier);
      if (hasNew(item, earlier)) {
        if (warnedOfIban(earlier) && !accepted) continue;
        return { ibans: item.ibans, before: { ...sourceOf(earlier), ibans: earlier.ibans }, ...since && { since } };
      }
      // The postman may compare with an older one, and an invoice nobody accepted does not vouch for the next one.
      if (accepted && !warned) return null;
      if (!accepted) since = sourceOf(earlier);
    }
    if (next_before_id === "0") break;
    before = next_before_id;
  }
  return warned ? { ibans: item.ibans } : null;
}
