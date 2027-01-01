import { Channel, invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError } from "@/i18n";
import { recordsApi } from "@/records/api";
import { collectCompanyChanges, type CompanyGroup, type CompanyTarget } from "@/records/lib/companyUpdates";
import type { Int64 } from "@/shared/utils/int64";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";

export const registryReviewPath = "/record?registry=1";
const notice = "company-updates";
type Summary = { groups: { target: CompanyTarget; count: Int64; fingerprint: string }[] };

export function useCompanyUpdates() {
  const session = useWorkspaceSession();
  const authenticated = useAuth(s => s.authenticated && !s.requiresSecuritySetup && !s.enrollmentCodes.length);
  const grants = useAuth(s => JSON.stringify(s.permissions));
  const scope = useMemo(() => authenticated && session ? { session, grants } : null, [session, authenticated, grants]);
  const location = useLocation();
  const reviewing = location.pathname === "/record" && new URLSearchParams(location.search).get("registry") === "1";
  const navigate = useNavigate();
  const [feed, setFeed] = useState<{ scope: typeof scope; summary?: Summary; failed?: boolean }>();
  const summary = feed?.scope === scope ? feed.summary : undefined;
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  const review = useMemo(() => reviewing && summary ? { summary, revision } : null, [reviewing, summary, revision]);
  const [scan, setScan] = useState<{ review: typeof review; groups: CompanyGroup[]; errors: string[] }>();
  const active = useRef<typeof review>(null);
  const sameSession = () => !!session?.isCurrent() && JSON.stringify(useAuth.getState().permissions) === grants;
  const current = () => !!review && active.current === review && sameSession();

  useEffect(() => {
    if (!scope) return;
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    let id: number | undefined;
    const stop = (id: number) => invoke("stop_company_updates", { id });
    function retry() {
      if (closed) return;
      setFeed(previous => ({ scope, summary: previous?.scope === scope ? previous.summary : undefined, failed: true }));
      timer = setTimeout(connect, 5000);
    }
    function connect() {
      const events = new Channel<Summary | null>();
      events.onmessage = next => {
        if (closed) return;
        if (!next) return retry();
        setFeed(previous => {
          const same = previous?.scope === scope && JSON.stringify(previous.summary) === JSON.stringify(next);
          return { scope, summary: same ? previous.summary : next };
        });
      };
      void invoke<number>("watch_company_updates", { events }).then(value => {
        if (closed) void stop(value);
        else id = value;
      }, retry);
    }
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      if (id !== undefined) void stop(id);
      toast.dismiss(notice);
    };
  }, [scope]);

  const total = summary?.groups.reduce((n, group) => n + Number(group.count), 0) ?? 0;
  useEffect(() => {
    if (!summary || !total || reviewing) { toast.dismiss(notice); return; }
    toast.warning(tr("registry-review-count", { count: total }), {
      id: notice, description: summary.groups.map(({ target }) => target.profile_name + " · " + target.table_name).join(", "),
      action: { label: tr("registry-review-open"), onClick: () => navigate(registryReviewPath) },
      duration: 10000,
    });
  }, [summary]);

  useEffect(() => {
    if (!session || !review) return;
    active.current = review;
    async function load(workspace: NonNullable<typeof session>, pending: Summary) {
      const groups: CompanyGroup[] = [];
      const errors: string[] = [];
      for (const { target } of pending.groups) {
        if (!current()) return;
        try {
          const rows = await collectCompanyChanges(cursor => recordsApi.listCompanyUpdates(target, cursor), current);
          if (!rows.length || !current()) continue;
          const details = await workspace.profileDetails(target.profile_name).fetch();
          const table = details.tables?.find(t => t.name === target.table_name);
          const labels: Record<string, string> = {};
          for (const field of table?.columns ?? []) {
            const linked = field.linked_value;
            if (linked?.link_column === target.link_column) labels[linked.source_column] = field.name;
          }
          groups.push({ target, labels, rows });
        } catch (error) {
          errors.push(target.table_name + " · " + translateError(error));
        }
      }
      if (current()) setScan({ review, groups, errors });
    }
    void load(session, review.summary);
    return () => { active.current = null; };
  }, [review, session]);

  const loaded = review && scan?.review === review ? scan : undefined;
  const failed = feed?.scope === scope && feed.failed;
  return {
    groups: loaded?.groups ?? [],
    directory: scope ? { pending: summary ? total : undefined, disconnected: !!failed } : undefined,
    errors: failed ? [tr("ui-unavailable")] : loaded?.errors ?? [],
    count: loaded ? loaded.groups.reduce((n, group) => n + group.rows.length, 0) : total,
    loading: !!scope && reviewing && !loaded && !failed,
    refresh, current, sameSession,
    dismissNotice: () => toast.dismiss(notice),
    resolve(group: CompanyGroup, ids: string[]) {
      toast.dismiss(notice);
      setScan(previous => previous?.review === review ? {
        ...previous,
        groups: previous.groups.map(g => g !== group ? g : { ...g, rows: g.rows.filter(row => !ids.includes(row.rowId)) })
          .filter(g => g.rows.length),
      } : previous);
    },
  };
}

export type CompanyUpdates = ReturnType<typeof useCompanyUpdates>;
