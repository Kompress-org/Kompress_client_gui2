import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MoreHorizontal, RefreshCw } from "lucide-react";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { useWorkspace } from "@/workspace/store";
import { useAuth } from "@/auth/store";
import { useModuleConfiguration, invalidateModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { moduleScope } from "@/modules/shared/modules";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { Action, Next, money, request, run, settings, type Job, type Result, type Setup, type State } from "./api";
import { SetupForm } from "./Setup";
import { Review } from "./Review";

const tabs = ["orders", "documents", "payments", "firms", "setup"] as const;
const next = { [Next.Make]: Action.Create, [Next.Post]: Action.Book, [Next.Payment]: Action.Pay, [Next.Claim]: Action.Take, [Next.Stock]: Action.Receive };
export default function WorkflowPage() {
  const selected = useWorkspace(s => s.selectedProfile);
  const [query] = useSearchParams();
  const profile = query.get("profile") || selected;
  const auth = useAuth();
  return <Year key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role])} profile={profile} order={Number(query.get("order"))} />;
}

function Year({ profile, order }: { profile: string; order: number }) {
  useTranslation();
  const navigate = useNavigate();
  const modules = useModuleConfiguration(moduleScope(profile));
  const blocked = moduleUnavailable(modules, "efaktura_workflow");
  const [setup, install] = useState<Setup>();
  const [data, setData] = useState<Result>();
  const [tab, select] = useState<typeof tabs[number]>("orders");
  const [search, filter] = useState("");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [dialog, open] = useState<{ job: Job; row?: State }>();
  const seq = useRef(0);
  const initial = useRef(order);
  const load = useCallback(async () => {
    const n = ++seq.current;
    wait(true); fail("");
    try {
      const current = await settings(profile);
      if (n !== seq.current) return;
      install(current);
      if (!current.installed) { select("setup"); return; }
      const result = await run(request(profile, Action.Dashboard));
      if (n !== seq.current) return;
      setData(result);
      const row = result.states.find(v => v.order === initial.current && v.next === Next.Make);
      if (initial.current && row) open({ job: request(profile, Action.Create, row), row });
      initial.current = 0;
    } catch (e) { if (n === seq.current) fail(translateError(e)); }
    finally { if (n === seq.current) wait(false); }
  }, [profile]);
  useEffect(() => {
    if (!blocked && profile && profile !== "global") void load();
    return () => { seq.current++; };
  }, [blocked, load]);
  if (!profile || profile === "global") return <p>{tr("wf-year")}</p>;
  if (blocked) return <ModuleNotice state={modules} module="efaktura_workflow" />;
  function record(row: State) {
    if (useWorkspace.getState().openExactRecord("global", row.sent ? "einvoices" : "received_invoices", String(row.sent || row.received))) navigate("/record?view=form");
    else fail(tr("msg-cannot-open-the-selected-record"));
  }
  const matches = (label: string) => label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  const rows = data?.states.filter(r => (tab === "orders" ? !!r.order && (!r.sent || r.final_invoice) : !!(r.sent || r.received) && (tab === "payments" ? !!r.document : !r.year || r.year === profile))
    && matches([r.label, r.order || "", r.year, tr("wf-phase-" + r.phase)].join(" "))) ?? [];
  return <PageLayout>
    <PageHeaderRow>
      <PageHeader title={tr("wf-title")} description={profile} />
      <Button variant="outline" disabled={busy} onClick={load}><RefreshCw />{tr("msg-refresh")}</Button>
    </PageHeaderRow>
    <div className="flex flex-wrap gap-1 border-b pb-2">
      {tabs.map(t => <Button key={t} size="sm" variant={tab === t ? "secondary" : "ghost"} aria-pressed={tab === t}
        disabled={!setup?.installed && t !== "setup"} onClick={() => { select(t); filter(""); }}>{tr("wf-" + t)}</Button>)}
    </div>
    {error && <p role="alert" className="text-destructive-text">{error}</p>}
    {busy && <p>{tr("msg-loading")}</p>}
    {tab === "setup" && setup && <SetupForm profile={profile} setup={setup} saved={() => {
      invalidateModuleConfiguration(); select("orders"); void load();
    }} />}
    {tab !== "setup" && <Input className="max-w-md" placeholder={tr("wf-search")} value={search} onChange={e => filter(e.target.value)} />}
    {tab === "firms" && data?.firms.filter(f => matches(f.name)).map(f => <div key={f.id} className="flex items-center justify-between border-b pb-3">
      <span>{f.name} <small>#{f.id}</small></span>
      {f.paired ? data.directory.find(d => d.id === f.paired)?.name : <Button onClick={() => open({ job: { ...request(profile, Action.Pair), firm: f.id } })}>{tr("wf-action-1")}</Button>}
    </div>)}
    {tab !== "firms" && tab !== "setup" && <div className="divide-y rounded-lg border">
      {!rows.length && !busy && <p className="p-6 text-muted-foreground">{tr("wf-empty")}</p>}
      {rows.map(r => {
        const job = (action: Job["action"], patch?: Partial<Job>) => open({ job: { ...request(profile, action, r), ...patch }, row: r });
        const main = tab === "payments" ? r.unpaid && Number(r.unpaid.amount) !== 0 ? Next.Payment : 0 : r.next;
        const selectable = !!(r.sent || r.received || r.next === Next.Make);
        return <section className="space-y-2 p-4" key={[r.order, r.sent, r.received].join(":")}>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-36 flex-1">
              <strong>{r.label || "#" + (r.order || r.sent || r.received)}</strong>
              <div className="text-xs text-muted-foreground">
                {!!r.order && <span>{setup?.settings?.orders?.name} #{r.order} · </span>}
                {r.advance && <span>{tr("wf-advance")} · </span>}
                {r.received ? tr("wf-received") : r.sent ? tr("wf-issued") : ""} {r.year}
              </div>
            </div>
            <span className="min-w-32 text-sm">{tr("wf-phase-" + r.phase)}</span>
            <span className="min-w-28 text-right font-medium tabular-nums">{money(r.unpaid)}</span>
            <div className="flex min-w-44 justify-end">
              {!!main && <Button size="sm" onClick={() => main === Next.Open ? record(r) : job(next[main as keyof typeof next])}>{tr(main === Next.Open && r.phase === 7 ? "wf-fix-draft" : "wf-next-" + main)}</Button>}
            </div>
            {selectable && <details className="relative">
              <summary aria-label={tr("wf-more")} className="cursor-pointer list-none rounded p-2 hover:bg-muted"><MoreHorizontal size={18} /></summary>
              <div className="absolute right-0 z-10 grid min-w-44 rounded-md border bg-background p-1 shadow-lg" onClick={e => e.currentTarget.closest("details")?.removeAttribute("open")}>
                {!!(r.sent || r.received) && <Button variant="ghost" onClick={() => record(r)}>{tr("wf-open")}</Button>}
                {r.next === Next.Make && <Button variant="ghost" onClick={() => job(Action.Advance)}>{tr("wf-action-3")}</Button>}
                {r.final_invoice && <Button variant="ghost" onClick={() => job(Action.Differences)}>{tr("wf-action-5")}</Button>}
                {r.final_invoice && r.status === "draft" && <Button variant="ghost" onClick={() => job(Action.Refill)}>{tr("wf-action-4")}</Button>}
                {!!r.order && r.status === "draft" && <Button variant="ghost" onClick={() => job(Action.Discard)}>{tr("wf-action-6")}</Button>}
                {!!r.booking && <Button variant="ghost" onClick={() => job(Action.Undo)}>{tr("wf-action-10")}</Button>}
                {!!r.document && <Button variant="ghost" onClick={() => job(Action.Offset)}>{tr("wf-action-12")}</Button>}
                {r.lines.map(l => <Button key={l.id} variant="ghost" onClick={() => job(Action.Receive, { line: l.id })}>{tr("wf-action-13")} · {l.name}</Button>)}
              </div>
            </details>}
          </div>
          {tab === "payments" && r.payments.map(p => <div key={p.id} className="flex items-center justify-between rounded bg-muted/50 px-3 py-1 text-sm">
            {p.name}<Button variant="ghost" size="sm" onClick={() => p.paired ? job(Action.Undo, { booking: p.paired }) : job(Action.Book, { payment: p.id })}>{tr(p.paired ? "wf-action-10" : "wf-action-9")}</Button>
          </div>)}
        </section>;
      })}
    </div>}
    {dialog && data && <Review {...dialog} data={data} close={changed => { open(undefined); if (changed) void load(); }} />}
  </PageLayout>;
}
