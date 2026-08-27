import { useEffect, useState, useRef } from "react";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";

type Batch = { batch_id: string; status: string; window: string; endpoint: string; started_at: string; completed_at: string; duration: string; verified_through: string; observations: string; error: string };
type CurrencyRow = { currency: string; default_source: string; sources: string };

export default function RatesPage() {
  const ws = useWorkspace();
  const [profile, setProfile] = useState(ws.selectedProfile || ws.selectedProfileForTable || "");
  const [healthy, setHealthy] = useState(false);
  const [verifiedThrough, setVerifiedThrough] = useState("");
  const [daysBehind, setDaysBehind] = useState("0");
  const [importLine, setImportLine] = useState("");
  const [importRunning, setImportRunning] = useState(false);
  const [postableThrough, setPostableThrough] = useState("");
  const [covered, setCovered] = useState("");
  const [batches, setBatches] = useState<Batch[]>([]);
  const [providerOptions, setProviderOptions] = useState<string[]>([]);
  const [accountingCurrency, setAccountingCurrency] = useState("");
  const [currencyRows, setCurrencyRows] = useState<CurrencyRow[]>([]);
  const [canConfigure] = useState(true);
  const [newCurrency, setNewCurrency] = useState("");
  const [newSource, setNewSource] = useState("");
  const [newMakeDefault, setNewMakeDefault] = useState(true);
  const [evidenceTable, setEvidenceTable] = useState("");
  const [evidenceRecord, setEvidenceRecord] = useState("");
  const [evidenceColumn, setEvidenceColumn] = useState("");
  const [evidenceSummary, setEvidenceSummary] = useState("");
  const [evidenceRows, setEvidenceRows] = useState<{ title: string; detail: string }[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    if (!profile) return;
    setBusy(true);
    try {
      // mirror `rates/mod.rs:54 load_rates` – 3 calls together
      const res: any = await api.getEcbStatus(25);
      // The Tauri command returns GetEcbPipelineStatusResponse directly; adapt both shapes
      const status = res.status ?? res;
      setHealthy(!!status.healthy);
      setVerifiedThrough(status.verified_through_date ?? status.verifiedThrough ?? "—");
      setDaysBehind(String(status.days_behind ?? status.daysBehind ?? 0));
      setImportRunning(!!status.import_running);
      setImportLine(status.import_running ? `Import running; next scheduled at ${status.next_import_at ?? ""}.` : `Import idle; next scheduled at ${status.next_import_at ?? ""}.`);
      setPostableThrough(`transactions ${status.transactions_postable_through ?? "?"}, statements ${status.statements_postable_through ?? "?"}`);
      setCovered((status.covered_currencies ?? []).join(", "));
      const rawBatches: any[] = status.batches ?? [];
      setBatches(rawBatches.map((b: any) => ({
        batch_id: String(b.batch_id ?? b.batchId ?? ""),
        status: b.status ?? "",
        window: b.requested_from === b.requested_through ? (b.requested_from ?? "") : `${b.requested_from ?? ""} → ${b.requested_through ?? ""}`,
        endpoint: b.endpoint ?? "",
        started_at: b.started_at ?? b.startedAt ?? "",
        completed_at: b.completed_at ?? b.completedAt ?? "",
        duration: b.duration ?? "",
        verified_through: b.verified_through_date ?? b.verifiedThrough ?? "—",
        observations: b.observation_count != null ? `${b.inserted_observation_count ?? 0} inserted of ${b.observation_count}` : "",
        error: b.error_message ?? b.error ?? "",
      })));

      // provider options + accounting currency
      const providers: any = await api.listRateSources().catch(() => ({ sources: [] }));
      setProviderOptions((providers.sources ?? []).map((s: any) => s.id ?? s));
      const settings: any = await api.getProfileRateSettings(profile).catch(() => null);
      if (settings) {
        setAccountingCurrency(settings.accounting_currency ?? settings.accountingCurrency ?? "");
        const rows: any[] = settings.foreign_currencies ?? settings.foreignCurrencies ?? [];
        setCurrencyRows(rows.map((c: any) => ({
          currency: c.currency ?? "",
          default_source: c.default_source_id ?? c.defaultSourceId ?? "",
          sources: (c.sources ?? []).map((s: any) => {
            const coverage = s.coverage_complete ? "complete" : "partial";
            const through = s.verified_through_date ?? s.verifiedThroughDate ?? "?";
            const from = s.verified_from_date ?? s.verifiedFromDate ?? "?";
            return `${s.source_id ?? s.sourceId} (${coverage}, ${from} → ${through})`;
          }).join("; "),
        })));
        if (!newSource && providers.sources?.[0]) setNewSource(providers.sources[0].id ?? providers.sources[0]);
      }
      setError("");
    } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  // poll while import running – mirrors Slint Timer `import-running && !busy`
  const timerRef = useRef<number | null>(null);
  useEffect(() => {
    if (importRunning && !busy) {
      timerRef.current = window.setInterval(() => load(), 1000);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [importRunning, busy, profile]);

  useEffect(() => { if (profile) load(); }, [profile]);
  useEffect(() => { if (ws.selectedProfile && !profile) setProfile(ws.selectedProfile); }, [ws.selectedProfile]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Exchange rates</h1>
        <p className="text-sm text-muted-foreground">Provider health, profile currency configuration, and conversion audit trail.</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle>Provider health</CardTitle>
            <div className="ml-auto h-3 w-3 rounded-full" style={{ background: !verifiedThrough ? "hsl(var(--muted-foreground))" : healthy ? "hsl(142 76% 36%)" : "hsl(0 84% 60%)" }} />
          </div>
          <CardDescription>{verifiedThrough ? `Rates verified through ${verifiedThrough} · ${daysBehind} day(s) behind` : "Provider status has not been loaded yet."}</CardDescription>
          <p className="text-xs text-muted-foreground">{importLine}</p>
          {covered && <p className="text-xs text-muted-foreground">Covered currencies: {covered}</p>}
          {postableThrough && <p className="text-xs text-muted-foreground">{postableThrough}</p>}
        </CardHeader>
        <CardContent className="space-y-3">
          {batches.length === 0 ? <p className="text-sm text-muted-foreground">No batches loaded. Click Refresh.</p> : (
            <div className="space-y-2">
              {batches.map((b) => (
                <div key={b.batch_id} className="rounded-lg border p-3 space-y-1">
                  <div className="flex gap-2 text-xs">
                    <span className="font-semibold">#{b.batch_id}</span>
                    <Badge variant={b.status === "succeeded" ? "success" : b.status === "failed" ? "destructive" : "secondary"}>{b.status}</Badge>
                    <span className="ml-auto text-muted-foreground">{b.started_at}</span>
                    <span className="text-muted-foreground">{b.observations}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">{b.window} · {b.duration} · verified {b.verified_through}</div>
                  <div className="text-xs text-muted-foreground truncate">{b.endpoint}</div>
                  {b.error && <div className="text-xs text-destructive">{b.error}</div>}
                </div>
              ))}
            </div>
          )}
          <Button variant="outline" size="sm" disabled={busy} onClick={load}>{busy ? "Working…" : "Refresh"}</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle>Profile currencies</CardTitle>
            <div className="ml-auto flex gap-2">
              <Select value={profile} onValueChange={setProfile}>
                <SelectTrigger className="w-[200px]"><SelectValue placeholder="Profile" /></SelectTrigger>
                <SelectContent>{ws.profiles.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
              </Select>
              <Button variant="outline" size="sm" disabled={busy} onClick={load}>{busy ? "Working…" : "Refresh"}</Button>
            </div>
          </div>
          {accountingCurrency && <CardDescription>Accounting currency: <span className="font-semibold text-primary">{accountingCurrency}</span></CardDescription>}
        </CardHeader>
        <CardContent>
          {currencyRows.length === 0 ? <p className="text-sm text-muted-foreground">No foreign currencies configured for this profile.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>Currency</TableHead><TableHead>Default source</TableHead><TableHead>Sources</TableHead></TableRow></TableHeader>
              <TableBody>{currencyRows.map((r) => <TableRow key={r.currency}><TableCell className="font-semibold">{r.currency}</TableCell><TableCell className="text-primary">{r.default_source}</TableCell><TableCell className="text-xs text-muted-foreground">{r.sources}</TableCell></TableRow>)}</TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canConfigure && (
        <Card>
          <CardHeader><CardTitle>Enable a foreign currency</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Input value={newCurrency} onChange={(e) => setNewCurrency(e.target.value.toUpperCase())} placeholder="Currency (ISO-4217)" className="w-[180px]" maxLength={3} />
            <Select value={newSource} onValueChange={setNewSource}>
              <SelectTrigger className="w-[200px]"><SelectValue placeholder="Provider" /></SelectTrigger>
              <SelectContent>{providerOptions.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
            </Select>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={newMakeDefault} onCheckedChange={(v) => setNewMakeDefault(!!v)} /> Make default</label>
            <Button disabled={busy || !profile} onClick={async () => {
              if (newCurrency.length !== 3) { setError("A currency is its three-letter ISO-4217 code."); return; }
              if (!newSource) { setError("Choose a rate provider."); return; }
              setBusy(true);
              try { await api.addCurrencySource(profile, newCurrency, newSource, newMakeDefault); setNewCurrency(""); load(); } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
            }}>{busy ? "Working…" : "Enable"}</Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Conversion audit</CardTitle><CardDescription>Look up why a stored value carries the rate it does.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input value={evidenceTable} onChange={(e) => setEvidenceTable(e.target.value)} placeholder="Table name" className="w-[170px]" />
            <Input value={evidenceRecord} onChange={(e) => setEvidenceRecord(e.target.value)} placeholder="Record id" className="w-[110px]" />
            <Input value={evidenceColumn} onChange={(e) => setEvidenceColumn(e.target.value)} placeholder="Column name" className="w-[170px]" />
            <Button disabled={busy || !profile} onClick={async () => {
              const id = Number(evidenceRecord);
              if (!id || id <= 0) { setError("A record id is a positive number."); return; }
              if (!profile) { setError("Choose a profile first."); return; }
              setBusy(true);
              try {
                const res: any = await api.listEvidence({ profile_name: profile, table_name: evidenceTable.trim(), record_id: id, column_name: evidenceColumn.trim(), limit: 50 });
                const hasExchange = res.has_exchange ?? res.hasExchange ?? false;
                const hasMore = res.has_more ?? res.hasMore ?? false;
                setEvidenceSummary(!hasExchange ? "No conversion recorded for this value." : hasMore ? "More evidence exists; narrow the lookup to continue." : "");
                const ev: any[] = res.evidence ?? [];
                setEvidenceRows(ev.map((x: any) => ({
                  title: `#${x.evidence_id ?? x.evidenceId} · ${x.original_amount ?? x.originalAmount} ${x.original_currency ?? x.originalCurrency} → ${x.converted_amount ?? x.convertedAmount} ${x.accounting_currency ?? x.accountingCurrency}`,
                  detail: `revision ${x.row_revision ?? x.rowRevision} · source ${x.source_id ?? x.sourceId} · ${x.determination_method ?? x.determinationMethod} · rate date ${x.rate_date ?? x.rateDate ?? "?"} · recorded ${x.evidence_created_at ?? x.evidenceCreatedAt} · ${x.selection_reason ?? x.selectionReason}`,
                })));
                setError("");
              } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
            }}>{busy ? "Working…" : "Find evidence"}</Button>
          </div>
          {evidenceSummary && <p className="text-xs font-semibold text-muted-foreground">{evidenceSummary}</p>}
          <div className="space-y-2">
            {evidenceRows.map((r, i) => <div key={i} className="rounded-lg border p-3"><div className="text-xs font-semibold">{r.title}</div><div className="text-xs text-muted-foreground">{r.detail}</div></div>)}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
