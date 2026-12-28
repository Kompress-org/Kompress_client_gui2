import { Code } from "@/shared/record-warnings/RecordWarnings";
import { einvoicingApi, InboxView, ReceivedKind, type ReceivedDocument } from "../api";
import { ProviderApproval } from "../postman/model";
import { isRejected } from "../received/state";

/** An account the supplier used before, on an invoice nobody had doubts about. */
export type KnownAccount = { ibans: string[]; number: string; date: string };
/** `before` is missing when our own invoices do not hold the earlier account. */
export type AccountChange = { ibans: string[]; before?: KnownAccount };

/** People and programs write the same account with other spaces and letters. */
export const plainIban = (iban: string) => iban.replace(/\s/g, "").toUpperCase();

export const warnedOfIban = (item: ReceivedDocument) => item.warnings.some(warning => warning.kind?.ProviderWarning?.code === Code.IbanChanged);

function isTrusted(item: ReceivedDocument) {
  if (!item.ibans.length || isRejected(item) || item.provider_approval === ProviderApproval.Pending) return false;
  return !warnedOfIban(item) || item.provider_approval === ProviderApproval.Approved;
}

/** An account of the invoice that the earlier one does not name. */
function hasNew(item: ReceivedDocument, earlier: ReceivedDocument) {
  const known = new Set(earlier.ibans.map(plainIban));
  return item.ibans.some(iban => !known.has(plainIban(iban)));
}

const PAGES = 5;

/**
 * Compares the account with the newest trusted invoice of the same supplier in our own list. The postman warns too, but its
 * warning can come hours later. `null` when nothing changed as far as anybody knows.
 */
export async function accountChange(profile: string, item: ReceivedDocument): Promise<AccountChange | null> {
  // On a self-billed document the account is our own.
  if (item.kind === ReceivedKind.SelfBilling) return null;
  const warned = warnedOfIban(item);
  if (!item.ibans.length) return warned ? { ibans: [] } : null;
  if (!item.sender_participant_id) return warned ? { ibans: item.ibans } : null;
  let before = item.id;
  for (let page = 0; page < PAGES; page++) {
    const { documents, next_before_id } = await einvoicingApi.einvoicingReceived({ profile_name: profile, channel: "", before_id: before,
      text: item.sender_participant_id, received_from: "", received_to: "", view: InboxView.All, review: null });
    for (const earlier of documents) {
      if (earlier.sender_participant_id !== item.sender_participant_id || earlier.supplier_name !== item.supplier_name || !isTrusted(earlier)) continue;
      if (hasNew(item, earlier)) return { ibans: item.ibans, before: { ibans: earlier.ibans, number: earlier.document_id, date: earlier.issue_date } };
      // The postman may compare with an older one.
      if (!warned) return null;
    }
    if (next_before_id === "0") break;
    before = next_before_id;
  }
  return warned ? { ibans: item.ibans } : null;
}
