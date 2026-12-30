import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { translateError } from "@/i18n";
import { switchProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import { connectApi, type Allowed, type Source } from "../api";

type Page = { sources: Source[]; next_before: number };
export type Receipt = Allowed & { source: number; display: string };

export function useDocuments(profile: string, connection: string, source: number) {
  const [, setParams] = useSearchParams();
  const [all, setAll] = useState(false);
  const [pages, setPages] = useState<number[]>([]);
  const before = pages.at(-1);
  const scope = JSON.stringify([profile, connection, all, before]);
  const [result, setResult] = useState<{ scope: string; page?: Page; error?: string }>();
  const [refreshing, setRefreshing] = useState(false);
  const page = result?.scope === scope ? result.page : undefined;
  const error = result?.scope === scope ? result.error : undefined;
  const [receipt, setReceipt] = useState<Receipt>();
  const advanceFrom = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (source) {
      setResult(undefined);
      setRefreshing(false);
      return;
    }
    let active = true;
    setRefreshing(true);
    setResult(current => current?.scope === scope && current.page ? current : undefined);
    void connectApi.sources(profile, connection, { waiting_only: !all, before, limit: 25 }).then(result => {
      if (!active) return;
      setResult({ scope, page: result });
      setRefreshing(false);
      if (advanceFrom.current) {
        const next = result.sources.find(item => item.id !== advanceFrom.current);
        advanceFrom.current = undefined;
        if (next) setParams({ connection, source: String(next.id) }, { replace: true });
      }
    }, cause => {
      if (active) {
        advanceFrom.current = undefined;
        setResult({ scope, error: translateError(cause) });
        setRefreshing(false);
      }
    });
    return () => { active = false; };
  }, [profile, connection, source, all, pages, before, scope, setParams]);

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

  async function open(id: number, year = profile) {
    if (year !== profile) {
      if (!await switchProfile(year)) return;
      useWorkspace.getState().setSelectedTable("", "");
    }
    setParams({ connection, source: String(id) }, { replace: id === source });
  }

  return {
    all, showAll, page, scope, refreshing, error, receipt, allowed, open,
    dismiss: () => setReceipt(undefined),
    back: () => setParams({ connection }),
    refresh: () => { setRefreshing(true); setPages([...pages]); },
    hasNewer: pages.length > 0,
    newer: () => setPages(pages.slice(0, -1)),
    older: () => { if (page?.next_before) setPages([...pages, page.next_before]); },
  };
}
