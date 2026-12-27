import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { translateError } from "@/i18n";
import { useWorkspace } from "@/workspace/store";
import { connectApi, type Allowed, type Source } from "../api";

type Page = { sources: Source[]; next_before: number };
export type Receipt = Allowed & { source: number; display: string };

export function useDocuments(profile: string, connection: string, source: number) {
  const [, setParams] = useSearchParams();
  const [all, setAll] = useState(false);
  const [pages, setPages] = useState<number[]>([]);
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt>();
  const advanceFrom = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (source) return;
    let active = true;
    setError("");
    setPage(undefined);
    void connectApi.sources(profile, connection, { waiting_only: !all, before: pages.at(-1), limit: 25 }).then(result => {
      if (!active) return;
      setPage(result);
      if (advanceFrom.current) {
        const next = result.sources.find(item => item.id !== advanceFrom.current);
        advanceFrom.current = undefined;
        if (next) setParams({ connection, source: String(next.id) }, { replace: true });
      }
    }, cause => {
      if (active) {
        advanceFrom.current = undefined;
        setError(translateError(cause));
      }
    });
    return () => { active = false; };
  }, [profile, connection, source, all, pages, setParams]);

  function showAll(value: boolean) {
    advanceFrom.current = undefined;
    setAll(value);
    setPages([]);
  }

  function allowed(result: Receipt) {
    setReceipt(result);
    showAll(false);
    advanceFrom.current = result.source;
    setParams({ connection }, { replace: true });
  }

  function open(id: number, year = profile) {
    if (year !== profile) {
      const workspace = useWorkspace.getState();
      workspace.setSelectedProfile(year);
      workspace.setSelectedTable("", "");
    }
    setParams({ connection, source: String(id) }, { replace: id === source });
  }

  return {
    all, showAll, page, error, receipt, allowed, open,
    dismiss: () => setReceipt(undefined),
    back: () => setParams({ connection }),
    refresh: () => setPages([...pages]),
    hasNewer: pages.length > 0,
    newer: () => setPages(pages.slice(0, -1)),
    older: () => { if (page?.next_before) setPages([...pages, page.next_before]); },
  };
}
