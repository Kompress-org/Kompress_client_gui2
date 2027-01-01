import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { translateRefusal } from "@/i18n";
import { onRecordChanges } from "@/records/useRecordSync";
import type { ReceivedDocument } from "../../api";
import { checklistApi, type ChecklistTarget } from "./api";
import type { Checklist } from "./model";
import { withWarnings } from "./state";

/** `null` when there is no such document. */
type Read = { target: ChecklistTarget; checklist: Checklist | null };
const missing = (cause: unknown) => grpcErrorCode(cause) === ConnectionErrorCode.NotFound;
/** Another person, another page or the postman can change these without this page. */
const followed = ({ items }: Checklist) => new Set(["e_inbox", "received_invoices",
  ...items.flatMap(({ links, targets }) => [...links, ...targets].map(({ table }) => table))]);

/**
 * The checklist of one document, read from the links as they are now. The last one stays on the page until the next is here. `kept` is
 * the one the person left, so a page opened again stands in its place at once. Its buttons wait for the new one, because a record may
 * have been made meanwhile or another year chosen.
 */
export function useChecklist(target: ChecklistTarget, kept?: Checklist) {
  const [read, setRead] = useState<Read | undefined>(() => kept && { target: { ...target }, checklist: kept });
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const latest = useRef(read);
  latest.current = read;
  const sequence = useRef(0);
  const running = useRef(false);
  /** Something else changed while a change of this page was running. */
  const outdated = useRef(false);

  // Whoever waited for it sees it before the page is drawn again.
  const show = (checklist: Checklist | null) => setRead(latest.current = { target, checklist });
  const readNow = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const checklist = await checklistApi.read(target).catch(cause => { if (missing(cause)) return null; throw cause; });
      if (sequence.current !== request) return undefined;
      show(checklist);
      setError("");
      return checklist ?? undefined;
    } catch (cause) {
      if (sequence.current === request) setError(translateRefusal(cause));
    }
  }, [target]);
  useEffect(() => {
    void readNow();
    return () => { sequence.current++; };
  }, [readNow]);
  // A read beside a change could come back with the state before it.
  const load = useCallback(async () => {
    if (running.current) outdated.current = true;
    else await readNow();
  }, [readNow]);
  const tables = useMemo(() => read?.checklist && followed(read.checklist), [read]);
  useEffect(() => onRecordChanges((_profile, rows) => {
    // A change made here is read by itself.
    if (!running.current && (!rows || !tables || [...tables].some(table => rows.has(table)))) void load();
    return false;
  }), [load, tables]);

  /**
   * One change at a time, and a second click does nothing. After a change that failed the state is read again, because it may have
   * gone through all the same. The reason is thrown.
   */
  const change = useCallback(async <Result>(work: (target: ChecklistTarget) => Promise<Result>, checklistOf: (result: Result) => Checklist | undefined) => {
    if (running.current) return undefined;
    running.current = true;
    setWorking(true);
    const request = ++sequence.current;
    try {
      const result = await work(target);
      const checklist = checklistOf(result);
      if (sequence.current === request) {
        if (checklist) show(checklist);
        else await readNow();
      }
      return result;
    } catch (cause) {
      if (sequence.current === request) await readNow();
      throw cause;
    } finally {
      running.current = false;
      setWorking(false);
      if (outdated.current && sequence.current === request) void readNow();
      outdated.current = false;
    }
  }, [target, readNow]);

  /** A late warning counts at once, also for a button that is just about to be pressed. */
  const warn = useCallback((found: ReceivedDocument) => {
    const checklist = latest.current?.checklist;
    if (!latest.current || !checklist || withWarnings(checklist, found) === checklist) return;
    if (running.current) outdated.current = true;
    setRead(latest.current = { ...latest.current, checklist: withWarnings(checklist, found) });
  }, []);

  return {
    checklist: read?.checklist, current: () => latest.current?.checklist, error, change, load, warn,
    /** Nothing may be started while a change runs or while the page still shows another year. */
    busy: working || !!read && read.target !== target,
  };
}
export type ChecklistOf = ReturnType<typeof useChecklist>;
