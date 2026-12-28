import { useCallback, useEffect, useRef, useState } from "react";
import { translate as tr, translateError, translateRefusal } from "@/i18n";
import { onRecordChanges } from "@/records/useRecordSync";
import { einvoicingApi, InboxView, type Channel, type InboxCounts, type ReceivedDocument, type ReviewScope } from "../api";
import type { PostmanProblem } from "../postman/model";
import { appliedFilter, openPage, readPage, receivedQuery, useInbox } from "./inbox";
import { rowKey } from "./state";

type Rows = { key: string; entries: ReceivedDocument[]; older: string; counts: InboxCounts | null };

/** The loaded part of the received list. The rows on the screen stay until the newer ones are here. */
export function useReceivedList({ profile, read, channel, current, review, pending }: {
  profile: string; read: boolean; channel: string; current?: Channel; review: ReviewScope | null;
  /** It is not known yet whether a connection takes the documents. */
  pending: boolean;
}) {
  const filter = useInbox(state => state.filter);
  const view = useInbox(state => state.view);
  const [rows, setRows] = useState<Rows>();
  const [problem, setProblem] = useState<PostmanProblem | null>(null);
  const [reading, setReading] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [listError, setListError] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const sequence = useRef(0);
  const viewAsked = useRef<InboxView>(undefined);
  const asking = useRef(false);
  const asked = JSON.stringify([profile, channel, appliedFilter(filter)]);
  // A refresh never shortens the list, and a list opened again is as long as it was.
  const wanted = useRef({ asked, rows: useInbox.getState().place?.rows ?? 0 });
  const keyOf = (shown?: InboxView) => JSON.stringify([asked, review, shown]);

  const load = useCallback(async (stopped: PostmanProblem | null = null) => {
    const request = ++sequence.current;
    if (wanted.current.asked !== asked) wanted.current = { asked, rows: 0 };
    const inbox = { profile, channel, filter, review };
    setReading(true);
    try {
      viewAsked.current = useInbox.getState().view;
      const { view: shown, page: first } = await openPage(inbox, viewAsked.current);
      const entries = [...first.documents];
      let page = first;
      while (sequence.current === request && page.next_before_id !== "0" && entries.length < wanted.current.rows) {
        page = await readPage(receivedQuery(inbox, shown, page.next_before_id));
        entries.push(...page.documents);
      }
      if (sequence.current !== request) return;
      viewAsked.current = shown;
      useInbox.setState({ view: shown });
      setRows({ key: keyOf(shown), entries, older: page.next_before_id, counts: first.counts });
      setProblem(first.problem ?? stopped);
      setListError("");
    } catch (cause) {
      if (sequence.current === request) setListError(translateRefusal(cause));
    } finally { if (sequence.current === request) setReading(false); }
  }, [asked, review]);
  // Receiving takes long. Meanwhile the person may have changed the filter.
  const latest = useRef(load);
  latest.current = load;

  useEffect(() => {
    if (!read || pending) return;
    void load();
    return () => { sequence.current++; };
  }, [load, read, pending]);
  useEffect(() => {
    // The first view is chosen by the reading itself.
    if (!read || pending || view === undefined || view === viewAsked.current) return;
    wanted.current.rows = 0;
    void latest.current();
  }, [view, read, pending]);
  // Invoices, and what the postman says about them, also arrive by themselves.
  useEffect(() => {
    if (!read || pending) return;
    return onRecordChanges((_activeProfile, changed) => {
      if (!asking.current && (!changed || changed.has("e_inbox") || changed.has("received_invoices"))) void latest.current();
      return false;
    });
  }, [read, pending]);

  async function more() {
    if (!rows) return;
    const request = ++sequence.current;
    wanted.current.rows = rows.entries.length + 1;
    setReading(true);
    try {
      const page = await readPage(receivedQuery({ profile, channel, filter, review }, view ?? InboxView.All, rows.older));
      if (sequence.current !== request) return;
      wanted.current.rows = rows.entries.length + page.documents.length;
      setRows({ ...rows, entries: [...rows.entries, ...page.documents], older: page.next_before_id });
      setListError("");
    } catch (cause) {
      if (sequence.current === request) setListError(translateRefusal(cause));
    } finally { if (sequence.current === request) setReading(false); }
  }

  /** Asks the postman for new documents. Whatever it says, the list is read from our server. */
  async function refresh(fetchNew: boolean) {
    setError("");
    setMessage("");
    let stopped: PostmanProblem | null = null;
    if (fetchNew && current) {
      asking.current = true;
      setReceiving(true);
      try {
        const result = await einvoicingApi.einvoicingReceive(profile, current.name);
        stopped = result.problem;
        if (!stopped || result.received_count) setMessage(tr("einvoicing-received-count", { count: result.received_count })
          + (result.has_more && !stopped ? " " + tr("postman-more") : ""));
        // A problem of one document only is already told by the notice above the list.
        const failures = stopped && !stopped.kind ? result.failures.slice(1) : result.failures;
        setError([result.warning_notice && translateError(result.warning_notice), ...failures.map(failure => tr("einvoicing-receive-failed", {
          id: failure.provider_document_id, error: translateError(failure.error),
        }))].filter(Boolean).join("\n"));
      } catch (cause) { setError(translateRefusal(cause)); }
      finally {
        asking.current = false;
        setReceiving(false);
      }
    }
    await latest.current(stopped);
  }

  function update(item: ReceivedDocument) {
    setRows(previous => previous && { ...previous, entries: previous.entries.map(row => rowKey(row) === rowKey(item) ? item : row) });
  }

  return {
    entries: rows?.entries ?? [], older: rows?.older ?? "0", counts: rows?.counts ?? null, loaded: !!rows,
    /** The rows still answer the previous filter or view. */
    outdated: !!rows && rows.key !== keyOf(view),
    problem, reading, receiving, listError, error, setError, message, more, refresh, update,
    reload: () => latest.current(),
  };
}
