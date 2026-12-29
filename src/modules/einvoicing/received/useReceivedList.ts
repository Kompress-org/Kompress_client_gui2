import { useCallback, useEffect, useRef, useState } from "react";
import { translate as tr, translateError, translateRefusal } from "@/i18n";
import { onRecordChanges } from "@/records/useRecordSync";
import { einvoicingApi, InboxView, type Channel, type InboxCounts, type ReceivedDocument } from "../api";
import type { PostmanProblem } from "../postman/model";
import { appliedFilter, hasNoLinks, openPage, receivedQuery, useInbox } from "./inbox";

type Rows = { key: string; entries: ReceivedDocument[]; older: string; counts: InboxCounts | null; noLinks: boolean };

/** The loaded part of the received list. The rows on the screen stay until the newer ones are here. */
export function useReceivedList({ profile, read, channel, current, year }: {
  profile: string; read: boolean; channel: string; current?: Channel;
  /** The year whose tables say what is missing, empty when none is chosen. */
  year: string;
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
  const keyOf = (shown?: InboxView) => JSON.stringify([asked, year, shown]);

  const load = useCallback(async (stopped: PostmanProblem | null = null) => {
    const request = ++sequence.current;
    if (wanted.current.asked !== asked) wanted.current = { asked, rows: 0 };
    const inbox = { profile, channel, filter, year };
    setReading(true);
    try {
      viewAsked.current = useInbox.getState().view;
      const { view: shown, page: first } = await openPage(inbox, viewAsked.current);
      const entries = [...first.documents];
      let page = first;
      while (sequence.current === request && page.next_before_id !== "0" && entries.length < wanted.current.rows) {
        page = await einvoicingApi.einvoicingReceived(receivedQuery(inbox, shown, page.next_before_id));
        entries.push(...page.documents);
      }
      const noLinks = shown === InboxView.NotFinished && !entries.length && await hasNoLinks(inbox);
      if (sequence.current !== request) return;
      viewAsked.current = shown;
      useInbox.setState({ view: shown });
      setRows({ key: keyOf(shown), entries, older: page.next_before_id, counts: first.counts, noLinks });
      setProblem(first.problem ?? stopped);
      setListError("");
    } catch (cause) {
      if (sequence.current === request) setListError(translateRefusal(cause));
    } finally { if (sequence.current === request) setReading(false); }
  }, [asked, year]);
  // Receiving takes long. Meanwhile the person may have changed the filter.
  const latest = useRef(load);
  latest.current = load;

  useEffect(() => {
    if (!read) return;
    void load();
    return () => { sequence.current++; };
  }, [load, read]);
  useEffect(() => {
    // The first view is chosen by the reading itself.
    if (!read || view === undefined || view === viewAsked.current) return;
    wanted.current.rows = 0;
    void latest.current();
  }, [view, read]);
  // Invoices, and what the postman says about them, also arrive by themselves.
  useEffect(() => {
    if (!read) return;
    return onRecordChanges((_activeProfile, changed) => {
      if (!asking.current && (!changed || changed.has("e_inbox") || changed.has("received_invoices"))) void latest.current();
      return false;
    });
  }, [read]);

  async function more() {
    if (!rows) return;
    const request = ++sequence.current;
    wanted.current.rows = rows.entries.length + 1;
    setReading(true);
    try {
      const page = await einvoicingApi.einvoicingReceived(receivedQuery({ profile, channel, filter, year }, view ?? InboxView.All, rows.older));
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

  return {
    entries: rows?.entries ?? [], older: rows?.older ?? "0", counts: rows?.counts ?? null, loaded: !!rows,
    /** Nothing is open only because no table of the year can be linked. */
    noLinks: !!rows?.noLinks,
    /** The rows still answer the previous filter or view. */
    outdated: !!rows && rows.key !== keyOf(view),
    problem, reading, receiving, listError, error, message, more, refresh,
  };
}
