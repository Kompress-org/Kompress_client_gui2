import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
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
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Action, Next, Phase, nextAction, nextLabel, money, request, run, settings, type Job, type Result, type Setup, type State } from "./api";
import { SetupForm } from "./Setup";
import { Review } from "./Review";

const tabs = ["orders", "documents", "payments", "setup"] as const;
export default function WorkflowPage() {
  const selected = useWorkspace(s => s.selectedProfile);
  const [query] = useSearchParams();
  const profile = query.get("profile") || selected;
  const auth = useAuth();
  return <Year key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role])} profile={profile} order={Number(query.get("order"))} />;
}

function Year({ profile, order }: { profile: string; order: number }) {
  useTranslation();
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const navigate = useNavigate();
  const canConfigure = useAuth(s => s.role === "superadmin");
  const modules = useModuleConfiguration(moduleScope(profile));
  const blocked = moduleUnavailable(modules, "efaktura_workflow");
  const [setup, install] = useState<Setup>();
  const [data, setData] = useState<Result>();
  const [tab, select] = useState<typeof tabs[number]>("orders");
  const [view, scope] = useState("todo");
  const [limit, more] = useState(100);
  const [search, filter] = useState("");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [dialog, open] = useState<{ job: Job; row: State }>();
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
      if (result.states.length && result.states.every(r => !r.sent && !r.received && !r.next)) scope("all");
      const row = result.states.find(v => v.order === initial.current && (!v.sent || v.final_invoice));
      if (initial.current && row) {
        const action = nextAction[row.next];
        if (row.next === Next.Open) record(row);
        else if (action) open({ job: request(profile, action, row), row });
      }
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
  const orders = tab === "orders";
  const payments = tab === "payments";
  function main(r: State) {
    if (!payments) return r.next;
    if (!r.unpaid || !Number(r.unpaid.amount)) return Next.None;
    return r.credit && r.offsets.length ? Next.Offset : Next.Payment;
  }
  function matches(r: State) {
    if (orders ? !r.order || (r.sent && !r.final_invoice) : payments ? !r.document || !r.unpaid : !(r.sent || r.received) || (r.year && r.year !== profile)) return false;
    const pending = payments && r.payments.some(p => p.bookable);
    if (view === "todo" && !main(r) && !pending) return false;
    if (view === "waiting" && (payments || r.phase !== Phase.Waiting)) return false;
    if (view === "done" && (payments ? pending || !!main(r) : r.phase !== Phase.Done)) return false;
    return [r.order_number, r.label, r.firm, r.year].join(" ").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  }
  const rows = (data?.states.filter(matches) ?? []).sort((a, b) =>
    (orders ? b.order_date.localeCompare(a.order_date) : b.date.localeCompare(a.date)) ||
    (orders ? b.order - a.order : (b.sent || b.received) - (a.sent || a.received)));
  return <PageLayout>
    <PageHeaderRow>
      <PageHeader title={tr("wf-title")} description={profile} />
      <Button variant="outline" disabled={busy} onClick={load}><RefreshCw />{tr("msg-refresh")}</Button>
    </PageHeaderRow>
    <div className="flex flex-wrap gap-1 border-b pb-2">
      {tabs.map(t => <Button key={t} size="sm" variant={tab === t ? "secondary" : "ghost"} aria-pressed={tab === t}
        disabled={!setup?.installed && t !== "setup"} onClick={() => { select(t); filter(""); more(100); scope("todo"); }}>{tr("wf-" + t)}</Button>)}
    </div>
    {error && <p role="alert" className="text-destructive-text">{error}</p>}
    {busy && <p>{tr("msg-loading")}</p>}
    {tab === "setup" && !canConfigure && <p>{tr("wf-admin")}</p>}
    {tab === "setup" && canConfigure && setup?.settings && <SetupForm profile={profile} setup={setup} saved={() => {
      invalidateModuleConfiguration(); select("orders"); void load();
    }} />}
    {tab !== "setup" && <>
      <div className="flex flex-wrap gap-3">
        <Input className="max-w-md" placeholder={tr("wf-search")} value={search} onChange={e => { filter(e.target.value); more(100); }} />
        <select className="rounded-md border bg-background px-3 text-sm" value={view} onChange={e => { scope(e.target.value); more(100); }}>
          {["todo", "waiting", "done", "all"].map(v => <option value={v} key={v}>{tr("wf-" + v)}</option>)}
        </select>
      </div>
      <div className="divide-y rounded-lg border">
        {!rows.length && !busy && <p className="p-6 text-muted-foreground">{tr("wf-empty")}</p>}
        {rows.slice(0, limit).map(r => {
          const job = (action: Action, patch?: Partial<Job>) => open({ job: { ...request(profile, action, r), ...patch }, row: r });
          const primary = main(r);
          const kind = r.credit ? "credit-note" : r.correction ? "correction" : r.advance ? "advance" : r.debit ? "debit-note" : "invoice";
          const date = orders ? r.order_date : payments ? r.due : r.date;
          const linked = r.order && r.sent && r.status === "draft";
          const hasDocument = !!(r.sent || r.received);
          return <section className="space-y-2 p-4" key={[r.order, r.sent, r.received].join(":")}>
            <div className="grid items-center gap-3 text-sm sm:grid-cols-2 xl:grid-cols-[1.2fr_1.4fr_1fr_1fr_1.6fr_auto]">
              <div><strong>{orders ? r.order_number : r.label}</strong>
                <p className="text-muted-foreground">{payments && date && tr("wf-due") + " "}{formatTemporal(date)}</p>
                {!orders && !payments && <span>{tr("wf-" + kind)}</span>}
                {payments && r.late && <p className="text-destructive-text">{tr("wf-late")}</p>}
              </div>
              <span>{r.firm}</span>
              <div>{orders ? r.label : payments ? <>
                <p>{tr("wf-payable")} {money(r.payable)}</p><p>{tr("wf-paid")} {money(r.paid)}</p>
              </> : r.year ? r.order_number : r.tax_date && <p>{tr("wf-tax-date")} {formatTemporal(r.tax_date)}</p>}</div>
              <div className="text-right font-medium tabular-nums">{payments && <p className="text-xs text-muted-foreground">{tr("wf-unpaid")}</p>}{money(payments ? r.unpaid : r.total)}</div>
              <div>{payments ? r.year : tr("wf-phase-" + r.phase)}
                {r.status === "undelivered" && <p className="text-xs text-muted-foreground">{tr("wf-undelivered")}</p>}
                {r.status === "refused by buyer" && <p className="text-xs text-muted-foreground">{tr("wf-buyer-refused")}</p>}
              </div>
              <div className="flex min-w-48 items-center justify-end gap-2">
                {!!primary && <Button size="sm" onClick={() => primary === Next.Open ? record(r) : job(nextAction[primary]!)}>{nextLabel({ ...r, next: primary }, profile)}</Button>}
                {(hasDocument || r.next === Next.Make) && <details className="relative">
                  <summary aria-label={tr("wf-more")} className="cursor-pointer list-none rounded p-2 hover:bg-muted"><MoreHorizontal size={18} /></summary>
                  <div className="absolute right-0 z-10 grid min-w-48 rounded-md border bg-background p-1 shadow-lg" onClick={e => e.currentTarget.closest("details")?.removeAttribute("open")}>
                    {hasDocument && <Button variant="ghost" onClick={() => record(r)}>{tr("wf-open")}</Button>}
                    {r.next === Next.Make && <Button variant="ghost" onClick={() => job(Action.Advance)}>{tr("wf-action-3")}</Button>}
                    {r.final_invoice && <Button variant="ghost" onClick={() => job(Action.Differences)}>{tr("wf-action-5")}</Button>}
                    {!!linked && <Button variant="ghost" onClick={() => job(Action.Discard)}>{tr("wf-action-6")}</Button>}
                    {!!r.booking && <Button variant="ghost" onClick={() => job(Action.Undo)}>{tr("wf-action-10")}</Button>}
                    {!!r.offsets.length && primary !== Next.Offset && <Button variant="ghost" onClick={() => job(Action.Offset)}>{tr("wf-action-12")}</Button>}
                    {primary !== Next.Payment && !!Number(r.unpaid?.amount) && <Button variant="ghost" onClick={() => job(Action.Pay)}>{tr("wf-action-11")}</Button>}
                    {r.goods && primary !== Next.Stock && <Button variant="ghost" onClick={() => job(Action.Receive)}>{tr("wf-action-13")}</Button>}
                  </div>
                </details>}
              </div>
            </div>
            {payments && r.payments.map(p => <div key={p.id} className="flex items-center gap-4 rounded bg-muted/50 px-3 py-2 text-sm">
              <span>{formatTemporal(p.date)} · {p.year}</span><strong className="ml-auto">{money(p.amount)}</strong>
              {p.bookable && <Button size="sm" onClick={() => job(Action.Book, { payment: p.id })}>{tr("wf-book-payment")}</Button>}
              {!!p.booking && <Button size="sm" variant="ghost" onClick={() => job(Action.Undo, { booking: p.booking })}>{tr("wf-action-10")}</Button>}
            </div>)}
          </section>;
        })}
      </div>
      {rows.length > limit && <Button variant="outline" onClick={() => more(limit + 100)}>{tr("wf-load-more")}</Button>}
    </>}
    {dialog && data && <Review {...dialog} data={data} days={setup?.settings?.due_days ?? 14}
      open={sent => { open(undefined); record({ ...dialog.row, sent }); }}
      close={changed => { open(undefined); if (changed) void load(); }} />}
  </PageLayout>;
}
