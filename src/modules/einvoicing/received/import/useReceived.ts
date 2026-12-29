import { useCallback, useEffect, useState } from "react";
import { translateRefusal } from "@/i18n";
import { onRecordChanges } from "@/records/useRecordSync";
import { einvoicingApi, InboxView, type ReceivedDocument } from "../../api";

export type Target = { channel: string; id: string };

/** The list is ordered by id, so the page that ends right after this document starts with it. */
export async function readReceived(profile: string, { channel, id }: Target): Promise<ReceivedDocument | null> {
  if (!/^[1-9]\d*$/.test(id)) return null;
  const { documents } = await einvoicingApi.einvoicingReceived({ profile_name: profile, channel, before_id: String(BigInt(id) + 1n),
    text: "", received_from: "", received_to: "", view: InboxView.All, review: null });
  return documents.find(document => document.id === id) ?? null;
}

/** One received document. A later reading replaces the shown one only when it is here, so nothing on the page is lost meanwhile. */
export function useReceived(profile: string, { channel, id }: Target) {
  const [item, setItem] = useState<ReceivedDocument | null>();
  const [error, setError] = useState("");
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    void readReceived(profile, { channel, id }).then(found => { if (active) setItem(found); },
      cause => { if (active) setError(translateRefusal(cause)); });
    return () => { active = false; };
  }, [profile, channel, id, attempt]);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  // A warning, an answer or the record itself can also change without this page.
  useEffect(() => onRecordChanges((_profile, rows) => {
    if (!rows || rows.has("e_inbox") || rows.has("received_invoices")) retry();
    return false;
  }), [retry]);

  async function importAgain() {
    setBusy(true);
    setFailed("");
    try {
      setItem(await einvoicingApi.importAgain({ profile_name: profile, channel, id }));
    } catch (cause) {
      setFailed(translateRefusal(cause));
    } finally { setBusy(false); }
  }
  return { item, error, failed, busy, retry, importAgain };
}
