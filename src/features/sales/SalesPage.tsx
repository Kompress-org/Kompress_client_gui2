import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, RefreshCw, Settings2, FileText } from "lucide-react";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { moduleScope } from "@/lib/modules";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { canManage, permissionsPermit, STRUCT_TABLE } from "@/lib/authz";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/lib/temporal";
import { confirmDiscardUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { PageLayout, PageHeaderRow } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { SALES_MODULE, SaleKind, SaleState, SalesAction, Integration, newQuote, newLine, attention, subtract, type Sale, type Workspace, type ActionInput } from "./contracts";
import { SettingsEditor, Select } from "./SettingsEditor";
import { RecordChoice } from "./RecordChoice";

export default function SalesPage() {
  const profile = useWorkspace(s => s.selectedProfile); const auth = useAuth(); const connection = useConnection(); useTranslation();
  const modules = useModuleConfiguration(moduleScope(profile)); const blocked = moduleUnavailable(modules, SALES_MODULE);
  const context = JSON.stringify([profile, auth.serverId, auth.userId, auth.role, auth.permissions, connection.endpoint, connection.status, modules.revision, blocked]);
  return <PageLayout><PageHeaderRow><PageHeader title={tr("sales-title")} description={tr("sales-description")} /></PageHeaderRow>
    {!profile && <p>{tr("modules-choose-profile")}</p>}{profile && <ModuleNotice state={modules} module={SALES_MODULE} />}
    {profile && !blocked && <SalesWorkspace key={context} profile={profile} />}
  </PageLayout>;
}
function SalesWorkspace({ profile }: { profile: string }) {
  const auth = useAuth(); const navigate = useNavigate(); useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [workspace, setWorkspace] = useState<Workspace | null>(null); const [selected, setSelected] = useState<Sale | null>(null);
  const [draft, setDraft] = useState<Sale | null>(null); const [setup, setSetup] = useState(false); const [tab, setTab] = useState<"quotes" | "orders" | "attention">("quotes");
  const [search, setSearch] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [action, setAction] = useState<ActionInput | null>(null); const [document, setDocument] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Record<string, string>>({});
  const alive = useRef(true); const occupied = useRef(false); const retry = useRef<{ body: string; key: string } | null>(null);
  const permission = (kind: number, operation: string) => permissionsPermit(auth.permissions, `data:${profile}/${kind === SaleKind.Quote ? "sales_quotes" : "sales_orders"}`, operation);
  const dirty = draft !== null && (!selected || JSON.stringify(draft) !== JSON.stringify(selected));
  const settings = workspace?.settings;
  async function work(task: () => Promise<void>) {
    if (occupied.current || !alive.current) return;
    occupied.current = true; setBusy(true); setError(""); setNotice("");
    try { await task(); } catch (e) { if (alive.current) setError(translateError(e)); }
    finally { occupied.current = false; if (alive.current) setBusy(false); }
  }
  async function reload(more = false) {
    const result = await api.salesWorkspace(profile, more ? workspace?.next_after_id : "");
    if (alive.current) setWorkspace(current => more && current ? { ...result, sales: [...current.sales, ...result.sales.filter(v => !current.sales.some(s => s.id === v.id))] } : result);
  }
  useEffect(() => { alive.current = true; void work(() => reload()); return () => { alive.current = false; }; }, []);
  useEffect(() => registerUnsavedDiscardHandler(() => { setDraft(null); setAction(null); setSetup(false); setSuggestions({}); }), []);
  async function open(sale: Sale) {
    if (busy || !await confirmDiscardUnsavedChanges()) return;
    await work(async () => { const value = await api.salesGet(profile, sale.id); if (alive.current) { setSelected(value); setDraft(null); setSuggestions({}); setSetup(false); } });
  }
  function operationId(body: unknown) {
    const json = JSON.stringify(body);
    if (retry.current?.body !== json) retry.current = { body: json, key: crypto.randomUUID() };
    return retry.current.key;
  }
  async function accepted(value: Sale) {
    if (!alive.current) return;
    setSelected(value); setDraft(null); setAction(null); setSuggestions({}); retry.current = null; setNotice(tr("sales-saved"));
    setTab(value.kind === SaleKind.Quote ? "quotes" : "orders");
    try { const refreshed = await api.salesGet(profile, value.id); if (alive.current) setSelected(refreshed); await reload(); }
    catch (e) { if (alive.current) setError(`${tr("sales-saved-refresh-failed")} ${translateError(e)}`); }
  }
  function beginAction(kind: number) {
    if (!selected || !workspace) return;
    const integration = kind === SalesAction.Deliver ? Integration.Delivery : kind === SalesAction.Invoice ? Integration.Invoice : kind === SalesAction.Return ? Integration.Return : kind === SalesAction.Credit ? Integration.Credit : null;
    const quantities = integration ? selected.lines.map(line => {
      const progress = selected.progress.find(v => v.line_id === line.id);
      const used = integration === Integration.Delivery || integration === Integration.Return ? progress?.delivered ?? "0" : progress?.invoiced ?? "0";
      const remaining = integration === Integration.Return || integration === Integration.Credit ? used : subtract(line.quantity, used);
      return { line_id: line.id, quantity: remaining.startsWith("-") ? "0" : remaining, original: null };
    }) : [];
    setAction({ profile_name: profile, operation_id: crypto.randomUUID(), sale_id: selected.id, expected_revision: selected.revision, action: kind, reason: "", date: workspace.today, quantities });
  }
  const visible = workspace?.sales.filter(sale => (tab === "attention" ? attention(sale, workspace.today) : sale.kind === (tab === "quotes" ? SaleKind.Quote : SaleKind.Order))
    && `${sale.number} ${sale.customer?.name ?? ""}`.toLowerCase().includes(search.toLowerCase())) ?? [];
  const editable = selected && permission(selected.kind, "update");
  const form = draft;
  const update = (patch: Partial<Sale>) => { setSuggestions({}); setDraft(current => current ? { ...current, ...patch } : current); };
  const available = (kind: number) => settings?.bindings.some(b => b.kind === kind && (!b.required_module || workspace?.enabled_modules.includes(b.required_module))) ?? false;
  const lineUpdate = (id: string, patch: Partial<Sale["lines"][number]>) => { setSuggestions({}); setDraft(current => current ? { ...current, lines: current.lines.map(v => v.id === id ? { ...v, ...patch } : v) } : current); };
  return <div className="space-y-5" data-dirty={dirty || !!action}>
    <div className="flex flex-wrap items-center gap-2">
      {permission(SaleKind.Quote, "insert") && <Button disabled={busy || !workspace} onClick={async () => { if (!workspace || !await confirmDiscardUnsavedChanges()) return; setSelected(null); setDraft(newQuote(workspace.today, settings?.currency ?? "EUR")); setSetup(false); }}><Plus />{tr("sales-new-quote")}</Button>}
      <Button variant="outline" disabled={busy} onClick={() => void work(async () => { if (!await confirmDiscardUnsavedChanges()) return; await reload(); if (selected) { const v = await api.salesGet(profile, selected.id); if (alive.current) setSelected(v); } })}><RefreshCw className={busy ? "animate-spin" : ""} />{tr("sales-refresh")}</Button>
      {canManage(auth.permissions, STRUCT_TABLE) && <Button variant="outline" disabled={busy || !settings} onClick={async () => { if (await confirmDiscardUnsavedChanges()) { setSetup(true); setDraft(null); } }}><Settings2 />{tr("sales-setup")}</Button>}
      {busy && <span role="status" className="text-sm text-muted-foreground">{tr("sales-working")}</span>}
    </div>
    {error && <ErrorAlert>{error}</ErrorAlert>}{notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</p>}
    {setup && settings && workspace && <SettingsEditor initial={settings} tables={workspace.tables} modules={workspace.enabled_modules} busy={busy}
      onSave={value => void work(async () => { const saved = await api.salesSettings(profile, value); if (alive.current) { setWorkspace(current => current ? { ...current, settings: saved } : current); setSetup(false); setNotice(tr("sales-saved")); } })}
      onClose={() => void confirmDiscardUnsavedChanges().then(ok => { if (ok) setSetup(false); })} />}
    {!setup && <div className="grid gap-5 xl:grid-cols-[minmax(260px,1fr)_minmax(0,2fr)]">
      <section className="space-y-3"><div className="flex flex-wrap gap-1">{(["quotes", "orders", "attention"] as const).map(value => <Button key={value} variant={tab === value ? "default" : "outline"} onClick={() => setTab(value)}>{tr(`sales-${value}`)}</Button>)}</div>
        <Input aria-label={tr("sales-search")} placeholder={tr("sales-search")} value={search} onChange={e => setSearch(e.target.value)} />
        <div className="divide-y rounded-lg border">{visible.map(sale => <button key={sale.id} disabled={busy} onClick={() => void open(sale)} className={`block w-full space-y-2 p-4 text-left hover:bg-muted ${selected?.id === sale.id ? "bg-muted" : ""}`}>
          <div className="flex items-center justify-between gap-2"><strong>{sale.number}</strong><Badge variant="outline">{tr(sale.expired ? "sales-expired" : `sales-state-${sale.state}`)}</Badge></div>
          <p className="truncate text-sm">{sale.customer?.name}</p><div className="flex justify-between text-xs text-muted-foreground"><span>{formatTemporal(sale.date)}</span><span>{sale.total} {sale.currency}</span></div>
        </button>)}{!visible.length && !busy && <p className="p-5 text-sm text-muted-foreground">{tr("sales-empty")}</p>}</div>
        {workspace?.next_after_id && <Button variant="outline" disabled={busy} onClick={() => void work(() => reload(true))}>{tr("sales-load-more")}</Button>}
      </section>
      <section className="min-w-0 space-y-4 rounded-lg border p-5">
        {!selected && !form && <div className="py-12 text-center text-muted-foreground"><FileText className="mx-auto mb-3 size-8" /><p>{tr("sales-select-help")}</p></div>}
        {form && <fieldset disabled={busy} className="space-y-5">
          <h2 className="text-lg font-semibold">{form.number || tr("sales-new-quote")}</h2>
          <RecordChoice profile={profile} table={settings?.customer_table_id ?? ""} label={tr("sales-find-customer")} disabled={busy} onChoose={v => update({ customer: { record: v.record, name: v.label, address: "" } })} />
          <div className="grid gap-3 md:grid-cols-2"><label className="space-y-1 text-sm">{tr("sales-customer")}<Input value={form.customer?.name ?? ""} onChange={e => update({ customer: { record: form.customer?.record ?? null, name: e.target.value, address: form.customer?.address ?? "" } })} /></label>
            <label className="space-y-1 text-sm">{tr("sales-address")}<Textarea value={form.customer?.address ?? ""} onChange={e => update({ customer: { record: form.customer?.record ?? null, name: form.customer?.name ?? "", address: e.target.value } })} /></label></div>
          <div className="grid gap-3 md:grid-cols-4">{(["date", "valid_until", "promised_date"] as const).map(key => <label key={key} className="space-y-1 text-sm">{tr(`sales-${key.replaceAll("_", "-")}`)}<Input type="date" value={form[key]} onChange={e => update({ [key]: e.target.value })} /></label>)}
            <label className="space-y-1 text-sm">{tr("sales-currency")}<Input value={form.currency} maxLength={3} onChange={e => update({ currency: e.target.value.toUpperCase() })} /></label></div>
          <div className="space-y-4">{form.lines.map((line, index) => <div className="space-y-3 rounded border p-3" key={line.id}>
            <div className="flex items-center justify-between"><strong className="text-sm">{tr("sales-line")} {index + 1}</strong><Button variant="ghost" size="sm" disabled={form.lines.length === 1} onClick={() => update({ lines: form.lines.filter(v => v.id !== line.id) })}>{tr("sales-remove")}</Button></div>
            <RecordChoice profile={profile} table={settings?.item_table_id ?? ""} label={tr("sales-find-item")} disabled={busy} onChoose={v => lineUpdate(line.id, { item: v.record, description: v.label })} />
            <Input aria-label={tr("sales-item-description")} placeholder={tr("sales-item-description")} value={line.description} onChange={e => lineUpdate(line.id, { description: e.target.value })} />
            <div className="grid gap-3 sm:grid-cols-3">{(["quantity", "unit", "unit_price"] as const).map(key => <label key={key} className="space-y-1 text-sm">{tr(`sales-${key.replaceAll("_", "-")}`)}<Input inputMode={key === "unit" ? "text" : "decimal"} value={line[key]} onChange={e => { lineUpdate(line.id, { [key]: e.target.value }); setSuggestions({}); }} /></label>)}</div>
            {available(Integration.Pricing) && <div className="flex items-center gap-2"><Button variant="outline" size="sm" onClick={() => void work(async () => { const price = await api.salesPrice(profile, form, line.id); if (alive.current) { if (price.found) setSuggestions(current => ({ ...current, [line.id]: price.amount })); else setNotice(tr("sales-no-price")); } })}>{tr("sales-suggest-price")}</Button>
              {suggestions[line.id] !== undefined && <Button variant="secondary" size="sm" onClick={() => { lineUpdate(line.id, { unit_price: suggestions[line.id] }); setSuggestions({}); }}>{tr("sales-use-price")} {suggestions[line.id]} {form.currency}</Button>}</div>}
          </div>)}</div>
          <Button variant="outline" onClick={() => update({ lines: [...form.lines, newLine()] })}><Plus />{tr("sales-add-line")}</Button>
          <label className="block space-y-1 text-sm">{tr("sales-terms")}<Textarea value={form.terms} onChange={e => update({ terms: e.target.value })} /></label>
          <p className="text-xs text-muted-foreground">{tr("sales-net-help")}</p>
          <div className="flex gap-2"><Button onClick={() => void work(async () => accepted(await api.salesSaveQuote(profile, operationId(form), form)))}>{tr("sales-save-quote")}</Button>
            <Button variant="outline" onClick={async () => { if (await confirmDiscardUnsavedChanges()) setDraft(null); }}>{tr("sales-close")}</Button></div>
        </fieldset>}
        {selected && !form && <>
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold">{selected.number}</h2><Badge>{tr(selected.expired ? "sales-expired" : `sales-state-${selected.state}`)}</Badge></div>
          <div><p className="font-medium">{selected.customer?.name}</p><p className="whitespace-pre-wrap text-sm text-muted-foreground">{selected.customer?.address}</p></div>
          <div className="flex flex-wrap gap-4 text-sm"><span>{tr("sales-date")}: {formatTemporal(selected.date)}</span>{selected.valid_until && <span>{tr("sales-valid-until")}: {formatTemporal(selected.valid_until)}</span>}{selected.promised_date && <span>{tr("sales-promised-date")}: {formatTemporal(selected.promised_date)}</span>}</div>
          <div className="flex flex-wrap gap-2">
            {editable && selected.state === SaleState.Draft && <Button disabled={busy} onClick={() => setDraft(structuredClone(selected))}>{tr("sales-edit")}</Button>}
            {editable && selected.state === SaleState.Draft && <Button variant="outline" disabled={busy} onClick={() => beginAction(SalesAction.MarkSent)}>{tr("sales-mark-sent")}</Button>}
            {editable && selected.state === SaleState.Sent && <Button variant="outline" disabled={busy} onClick={() => beginAction(SalesAction.Revise)}>{tr("sales-revise")}</Button>}
            {editable && [SaleState.Draft, SaleState.Sent].includes(selected.state as 1 | 2) && permission(SaleKind.Order, "insert") && <Button disabled={busy || selected.expired} onClick={() => beginAction(SalesAction.Accept)}>{tr("sales-accept")}</Button>}
            {editable && [1,2,4].includes(selected.state) && <Button variant="outline" disabled={busy} onClick={() => beginAction(SalesAction.Cancel)}>{tr("sales-cancel")}</Button>}
            {editable && selected.kind === SaleKind.Order && [4,5].includes(selected.state) && ([SalesAction.Deliver, SalesAction.Invoice, SalesAction.Return, SalesAction.Credit] as const).map((value, index) => available(index + 1) && (selected.state === 4 || value >= SalesAction.Return) && <Button key={value} variant="outline" disabled={busy} onClick={() => beginAction(value)}>{tr(`sales-action-${value}`)}</Button>)}
            <Button variant="outline" disabled={busy} onClick={() => void work(async () => { const v = await api.salesDocument(profile, selected.id); if (alive.current) setDocument(v.text); })}>{tr("sales-preview")}</Button>
          </div>
          <Table><TableHeader><TableRow><TableHead>{tr("sales-item-description")}</TableHead><TableHead>{tr("sales-quantity")}</TableHead><TableHead>{tr("sales-unit-price")}</TableHead><TableHead>{tr("sales-total")}</TableHead>{selected.kind === SaleKind.Order && <><TableHead>{tr("sales-delivered")}</TableHead><TableHead>{tr("sales-invoiced")}</TableHead><TableHead>{tr("sales-to-deliver")}</TableHead><TableHead>{tr("sales-to-invoice")}</TableHead></>}</TableRow></TableHeader>
            <TableBody>{selected.lines.map(line => { const p = selected.progress.find(v => v.line_id === line.id); return <TableRow key={line.id}><TableCell>{line.description}</TableCell><TableCell>{line.quantity} {line.unit}</TableCell><TableCell>{line.unit_price}</TableCell><TableCell>{line.total}</TableCell>{selected.kind === SaleKind.Order && <><TableCell>{p?.state === 1 ? p.delivered : tr("sales-unavailable")}</TableCell><TableCell>{p?.state === 1 ? p.invoiced : tr("sales-unavailable")}</TableCell><TableCell>{p?.state === 1 ? subtract(line.quantity, p.delivered) : tr("sales-unavailable")}</TableCell><TableCell>{p?.state === 1 ? subtract(line.quantity, p.invoiced) : tr("sales-unavailable")}</TableCell></>}</TableRow>; })}</TableBody></Table>
          <p className="text-right font-semibold">{tr("sales-total-net")}: {selected.total} {selected.currency}</p><p className="whitespace-pre-wrap text-sm">{selected.terms}</p>
          {(selected.order_id || selected.quote_id) && <Button variant="link" disabled={busy} onClick={() => void work(async () => { const v = await api.salesGet(profile, selected.order_id || selected.quote_id); if (alive.current) setSelected(v); })}>{tr(selected.order_id ? "sales-open-order" : "sales-open-quote")}</Button>}
          {selected.related.length > 0 && <div className="space-y-2"><h3 className="font-medium">{tr("sales-related")}</h3>{selected.related.map(r => <div className="flex flex-wrap items-center gap-2 text-sm" key={`${r.record?.table_id}:${r.record?.row_id}`}><Button variant="link" onClick={async () => { if (r.record && await confirmDiscardUnsavedChanges() && useWorkspace.getState().openExactRecord(profile, r.table_name, r.record.row_id)) navigate("/record?view=form"); }}>{tr(`sales-integration-${r.kind}`)} #{r.record?.row_id}</Button><span>{r.quantity}</span>{r.outstanding !== "" && <span>{tr("sales-outstanding")}: {r.outstanding} {selected.currency}</span>}</div>)}</div>}
          <details><summary className="cursor-pointer text-sm font-medium">{tr("sales-history")}</summary><div className="mt-2 flex flex-wrap gap-1">{Array.from({ length: Math.min(Number(selected.revision), 30) }, (_, i) => (BigInt(selected.revision) - BigInt(i)).toString()).map(revision => <Button key={revision} size="sm" variant="outline" disabled={busy} onClick={() => void work(async () => { const v = await api.salesDocument(profile, selected.id, revision); if (alive.current) setDocument(v.text); })}>{tr("sales-revision")} {revision}</Button>)}</div><ol className="mt-3 space-y-2">{selected.activity.map((v,i) => <li key={i} className="text-sm"><span className="text-muted-foreground">{formatTemporal(v.at)}</span> — {v.description}</li>)}</ol></details>
        </>}
      </section>
    </div>}
    <Dialog open={!!action} onOpenChange={open => { if (!open && !busy) void confirmDiscardUnsavedChanges(true).then(ok => { if (ok) setAction(null); }); }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{tr(`sales-action-${action?.action ?? 1}`)}</DialogTitle><DialogDescription>{tr("sales-action-help")}</DialogDescription></DialogHeader>
      {error && <ErrorAlert>{error}</ErrorAlert>}{action && <fieldset disabled={busy} className="space-y-4">
        {action.quantities.length > 0 && <><label className="block space-y-1 text-sm">{tr("sales-date")}<Input type="date" value={action.date} onChange={e => setAction({ ...action, date: e.target.value, operation_id: crypto.randomUUID() })} /></label>
          {action.quantities.map((q,i) => <label className="block space-y-1 text-sm" key={q.line_id}>{selected?.lines.find(v => v.id === q.line_id)?.description}<Input inputMode="decimal" value={q.quantity} onChange={e => setAction({ ...action, operation_id: crypto.randomUUID(), quantities: action.quantities.map((v,j) => i === j ? { ...v, quantity: e.target.value } : v) })} />{action.action >= SalesAction.Return && <Select label={tr("sales-original")} value={q.original ? `${q.original.table_id}:${q.original.row_id}` : ""} onChange={value => { const record = selected?.related.find(r => `${r.record?.table_id}:${r.record?.row_id}` === value)?.record ?? null; setAction({ ...action, operation_id: crypto.randomUUID(), quantities: action.quantities.map((v,j) => i === j ? { ...v, original: record } : v) }); }}><option value="">{tr("sales-original")}</option>{selected?.related.filter(r => r.line_id === q.line_id && r.kind === (action.action === SalesAction.Return ? Integration.Delivery : Integration.Invoice)).map(r => <option key={r.record?.row_id} value={`${r.record?.table_id}:${r.record?.row_id}`}>{r.table_name} #{r.record?.row_id} ({r.quantity})</option>)}</Select>}</label>)}<p className="text-xs text-muted-foreground">{tr("sales-zero-skip")}</p></>}
        <label className="block space-y-1 text-sm">{tr("sales-reason")}<Textarea value={action.reason} onChange={e => setAction({ ...action, reason: e.target.value, operation_id: crypto.randomUUID() })} /></label>
        <Button onClick={() => void work(async () => accepted(await api.salesAct({ ...action, quantities: action.quantities.filter(q => !/^0+(\.0+)?$/.test(q.quantity)) })))}>{tr("sales-confirm")}</Button>
      </fieldset>}
    </DialogContent></Dialog>
    <Dialog open={document !== null} onOpenChange={open => { if (!open) setDocument(null); }}><DialogContent className="max-h-[85vh] max-w-3xl overflow-auto"><DialogHeader><DialogTitle>{tr("sales-preview")}</DialogTitle><DialogDescription>{tr("sales-preview-help")}</DialogDescription></DialogHeader><pre className="whitespace-pre-wrap text-sm">{document}</pre><Button disabled={busy} onClick={() => void work(async () => { const content = document; const path = await save({ defaultPath: `${selected?.number ?? "quote"}.txt`, filters: [{ name: "Text", extensions: ["txt"] }] }); if (path && content !== null && alive.current) await writeTextFile(path, content); })}>{tr("sales-download")}</Button></DialogContent></Dialog>
  </div>;
}
