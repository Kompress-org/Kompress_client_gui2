import { PageLayout } from "@/shared/layout/PageLayout";
import { formatTemporal } from "@/shared/temporal/temporal";
import { ImportBatchStatus, parseImportBatchStatus } from "@/shared/utils/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { exchangeRatesApi } from "@/modules/exchange_rates/api";
import { recordsApi } from "@/records/api";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import { canManage, STRUCT_TABLE, tableCapabilities } from "@/auth/authz";
import type { ExactRecordTarget } from "@/records/lib/openExactRecord";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { EXCHANGE_RATES_MODULE, moduleScope } from "@/modules/shared/modules";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { ConversionPreview } from "@/modules/exchange_rates/components/ConversionPreview";
import { ConversionEvidence } from "@/modules/exchange_rates/components/ConversionEvidence";
import { WaitingConversions } from "@/modules/exchange_rates/components/WaitingConversions";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { Input } from "@/shared/ui/input";
import { Badge } from "@/shared/ui/badge";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Checkbox } from "@/shared/ui/checkbox";
import { Label } from "@/shared/ui/label";
import { uiText } from "@/shared/utils/uiText";
import { PageHeader } from "@/shared/layout/PageHeader";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";

const CURRENCY_SOURCES_TABLE = "rate_sources";

type Batch = { batch_id: string; status: ImportBatchStatus; window: string; endpoint: string; started_at: string; finished_at: string; took: string; verified_through: string; observations: string; error: string };
type CurrencyRow = { currency: string; default_source: string; sources: string };

// ── port of web/src/pages/admin/ecb/state.rs helpers ───────────────────────
function moment(raw: string): string {
  if (!raw) return raw;
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw;
  // "2026-08-12T17:00:04.512Z" → "2026-08-12 17:00 UTC"
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${formatTemporal(d.toISOString().slice(0, 10))} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}
function timeOfDay(raw: string): string {
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw;
  const pad = (n: number) => String(n).padStart(2, "0");
  return tr("ui-value1-value2-value3", { value1: pad(d.getUTCHours()), value2: pad(d.getUTCMinutes()), value3: pad(d.getUTCSeconds()) });
}
function coarse(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  if (days > 0) return tr("ui-days-d-hours-h", { days: days, hours: hours });
  if (hours > 0) return tr("ui-hours-h-minutes-m", { hours: hours, minutes: minutes });
  if (minutes > 0) return tr("ui-minutes-m-value2-s", { minutes: minutes, value2: s % 60 });
  if (s > 0) return tr("ui-s-s", { s: s });
  return tr("ecb-less-than-one-second");
}
function elapsedBetween(from: string, to: string): string | null {
  const a = new Date(from).getTime();
  const b = new Date(to).getTime();
  if (isNaN(a) || isNaN(b)) return null;
  return coarse((b - a) / 1000);
}
function fromNow(raw: string): string | null {
  const t = new Date(raw).getTime();
  if (isNaN(t)) return null;
  const now = Date.now();
  if (t >= now) return tr("ui-in-value1", { value1: coarse((t - now) / 1000) });
  return tr("ui-value1-ago", { value1: coarse((now - t) / 1000) });
}
function observationsLabel(inserted?: number | null, total?: number | null): string {
  if (inserted != null && total != null) {
    if (inserted === total) return String(inserted);
    return tr("ecb-new-of", { inserted: inserted, total: total });
  }
  if (total != null) return String(total);
  return "—";
}

export default function RatesPage() {
  const ws = useWorkspace();
  const navigate = useNavigate();
  const profile = ws.selectedProfile;
  const auth = useAuth();
  const modules = useModuleConfiguration(moduleScope(profile));
  const moduleBlocked = moduleUnavailable(modules, EXCHANGE_RATES_MODULE);
  const [healthy, setHealthy] = useState(false);
  const [verifiedThrough, setVerifiedThrough] = useState("");
  const [daysBehind, setDaysBehind] = useState("0");
  const [importLine, setImportLine] = useState("");
  const [nextImportAt, setNextImportAt] = useState("");
  const [importRunning, setImportRunning] = useState(false);
  const [postableThrough, setPostableThrough] = useState("");
  const [covered, setCovered] = useState("");
  const [lastSuccess, setLastSuccess] = useState("");
  const [batches, setBatches] = useState<Batch[]>([]);
  const [providerOptions, setProviderOptions] = useState<string[]>([]);
  const [accountingCurrency, setAccountingCurrency] = useState("");
  const [currencyRows, setCurrencyRows] = useState<CurrencyRow[]>([]);
  const canConfigure = canManage(auth.permissions, STRUCT_TABLE);
  const [newCurrency, setNewCurrency] = useState("");
  const [newSource, setNewSource] = useState("");
  const [newMakeDefault, setNewMakeDefault] = useState(true);
  const [evidenceTable, setEvidenceTable] = useState("");
  const [evidenceRecord, setEvidenceRecord] = useState("");
  const [evidenceColumn, setEvidenceColumn] = useState("");
  const [evidenceSummary, setEvidenceSummary] = useState("");
  const [evidenceRows, setEvidenceRows] = useState<{ title: string; detail: string; moduleId: string; providerEvidenceJson: string }[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const context = JSON.stringify([auth.serverId, auth.username, profile, moduleBlocked, modules.revision]);
  const currentContext = useRef(context);
  currentContext.current = context;
  const loadSequence = useRef(0);

  const headline = !verifiedThrough || verifiedThrough === "—"
    ? (!verifiedThrough ? tr("rates-never-ran") : tr("rates-behind"))
    : healthy ? tr("rates-current") : tr("rates-behind");
  const explanation = healthy
    ? tr("rates-current-explanation")
    : !verifiedThrough || verifiedThrough === "—"
      ? tr("rates-no-successful-import")
      : tr("rates-days-behind", { days: Number(daysBehind) });
  const healthClass = healthy ? "healthy" : "unhealthy";

  async function openCurrencySources() {
    const requestedContext = context;
    if (!await confirmDiscardUnsavedChanges() || currentContext.current !== requestedContext) return;
    if (useWorkspace.getState().openRecordBuffer(profile, CURRENCY_SOURCES_TABLE)) navigate("/record?view=grid");
  }

  async function load() {
    if (!profile || moduleBlocked) return;
    const sequence = ++loadSequence.current;
    const current = () => context === currentContext.current && sequence === loadSequence.current;
    setBusy(true);
    try {
      const res: any = await exchangeRatesApi.getEcbStatus(25);
      if (!current()) return;
      const status = res.status ?? res;
      const vt = status.verified_through_date ?? status.verifiedThrough ?? status.verified_through ?? "";
      setHealthy(!!status.healthy);
      setVerifiedThrough(vt || "—");
      setDaysBehind(String(status.days_behind ?? status.daysBehind ?? 0));
      const running = !!status.import_running;
      setImportRunning(running);
      const nextAt: string = status.next_import_at ?? status.nextImportAt ?? "";
      setNextImportAt(nextAt);
      if (nextAt) {
        const rel = fromNow(nextAt);
        setImportLine(running
          ? tr("rates-import-running-next", { time: moment(nextAt), suffix: rel ? tr("rates-relative-suffix", { relative: rel }) : "." })
          : tr("rates-import-idle-next", { time: moment(nextAt), suffix: rel ? tr("rates-relative-suffix", { relative: rel }) : "." }));
      } else {
        setImportLine(running ? tr("rates-import-running") : tr("rates-import-idle"));
      }
      setPostableThrough(tr("rates-postable-through", { transactions: status.transactions_postable_through ?? status.transactionsPostableThrough ?? "?", statements: status.statements_postable_through ?? status.statementsPostableThrough ?? "?" }));
      const coveredList: string[] = [...(status.covered_currencies ?? status.coveredCurrencies ?? [])].sort();
      setCovered(coveredList.join(", "));
      // last success = first succeeded batch's completed_at or started_at, with relative time
      const rawBatches = (status.batches ?? []).map((batch: any) => ({ ...batch, status: parseImportBatchStatus(batch.status) }));
      const lastSucceeded = rawBatches.find((b: any) => b.status === ImportBatchStatus.Succeeded);
      if (lastSucceeded) {
        const when = lastSucceeded.completed_at ?? lastSucceeded.completedAt ?? lastSucceeded.started_at ?? lastSucceeded.startedAt ?? "";
        const rel = when ? fromNow(when) : null;
        setLastSuccess(when ? tr("ui-value1-value2", { value1: moment(when), value2: rel ? ` (${rel})` : "" }) : "");
      } else setLastSuccess("");
      setBatches(rawBatches.map((b: any) => {
        const from = b.requested_from ?? b.requestedFrom ?? "";
        const through = b.requested_through ?? b.requestedThrough ?? "";
        const window = from && through ? (from === through ? formatTemporal(from) : `${formatTemporal(from)} → ${formatTemporal(through)}`) : formatTemporal(from || through || "");
        const startedAt: string = b.started_at ?? b.startedAt ?? "";
        const completedAt: string | undefined = b.completed_at ?? b.completedAt ?? undefined;
        const took = startedAt && completedAt ? elapsedBetween(startedAt, completedAt) ?? "" : "";
        return {
          batch_id: String(b.batch_id ?? b.batchId ?? ""),
          status: b.status,
          window,
          endpoint: b.endpoint ?? "",
          started_at: startedAt,
          finished_at: completedAt ?? "",
          took,
          verified_through: b.verified_through_date ?? b.verifiedThrough ?? "—",
          observations: observationsLabel(b.inserted_observation_count ?? b.insertedObservationCount ?? null, b.observation_count ?? b.observationCount ?? null),
          error: b.error_message ?? b.error ?? "",
        };
      }));

      const providers: any = canConfigure ? await exchangeRatesApi.listRateSources() : { sources: [] };
      if (!current()) return;
      setProviderOptions((providers.sources ?? []).map((s: any) => s.id ?? s));
      const settings: any = await exchangeRatesApi.getProfileRateSettings(profile);
      if (!current()) return;
      if (settings) {
        setAccountingCurrency(settings.accounting_currency ?? settings.accountingCurrency ?? "");
        const rows: any[] = settings.foreign_currencies ?? settings.foreignCurrencies ?? [];
        setCurrencyRows(rows.map((c: any) => ({
          currency: c.currency ?? "",
          default_source: c.default_source_id ?? c.defaultSourceId ?? "",
          sources: (c.sources ?? []).map((s: any) => {
            const coverage = tr(s.coverage_complete ? "ecb-coverage-complete" : "ecb-coverage-partial");
            const through = s.verified_through_date ?? s.verifiedThroughDate ?? "?";
            const from = s.verified_from_date ?? s.verifiedFromDate ?? "?";
            return tr("ui-value1-coverage-from-through", { value1: s.source_id ?? s.sourceId, coverage: coverage, from: formatTemporal(from), through: formatTemporal(through) });
          }).join("; "),
        })));
        if (!newSource && providers.sources?.[0]) setNewSource(providers.sources[0].id ?? providers.sources[0]);
      }
      setError("");
    } catch (e: any) { if (current()) setError(translateError(e)); } finally { if (current()) setBusy(false); }
  }

  async function openWaitingRecord(target: ExactRecordTarget) {
    if (!await confirmDiscardUnsavedChanges() || currentContext.current !== context) return;
    const access = tableCapabilities(useAuth.getState().permissions, target.profile, target.table);
    if (!access.canRead || !access.canUpdate || !useWorkspace.getState().openExactRecord(target.profile, target.table, target.id)) {
      setError(tr("msg-cannot-open-the-selected-record"));
      return;
    }
    navigate("/record?view=form");
  }

  const timerRef = useRef<number | null>(null);
  useEffect(() => {
    if (importRunning && !busy && !moduleBlocked) {
      timerRef.current = window.setInterval(() => load(), 1000);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importRunning, busy, profile, moduleBlocked]);

  useEffect(() => {
    setCurrencyRows([]);
    setAccountingCurrency("");
    setEvidenceRows([]);
    setEvidenceSummary("");
    setError("");
    setBusy(false);
    if (profile && !moduleBlocked) void load();
  }, [profile, moduleBlocked, modules.revision]);

  if (moduleBlocked) return <PageLayout>
    <PageHeader title={tr("admin-exchange-rates")} />
    <ModuleNotice state={modules} module={EXCHANGE_RATES_MODULE} />
  </PageLayout>;

  return (
    <PageLayout>
      <PageHeader
        title={tr("admin-exchange-rates")}
        hint="gui-provider-health-profile-currency-configuration-and-conv"
      />
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}

      {profile && <WaitingConversions key={context} profile={profile} permissions={auth.permissions} onOpen={openWaitingRecord} />}

      <Card className={healthClass === "healthy" ? "border-success-text" : "border-warning-text"}>
        <CardHeader>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <CardTitle className="min-w-0 break-words">{tr("msg-provider-health")}{headline}</CardTitle>
            <div
              className="ml-auto h-3 w-3 rounded-full"
              style={{ background: !verifiedThrough || verifiedThrough === "—" ? "var(--muted-foreground)" : healthy ? "var(--success)" : "var(--destructive)" }}
            />
          </div>
          <CardDescription>{explanation}</CardDescription>
          <p className={uiText.hint}>
            {verifiedThrough && verifiedThrough !== "—"
              ? tr("dynamic-rates-verified-through-verifiedthrough-daysbehind-day-s", { verifiedThrough: formatTemporal(verifiedThrough), daysBehind: daysBehind })
              : tr("msg-provider-status-has-not-been-loaded-yet")}
          </p>
          <p className={uiText.hint}>{importLine}</p>
          {lastSuccess && (
            <p className={uiText.hint}>{tr("msg-last-success")}{lastSuccess}</p>
          )}
          {covered && (
            <p className={uiText.hint}>{tr("msg-covered-currencies")}{covered}</p>
          )}
          {postableThrough && (
            <p className={uiText.hint}>{postableThrough}</p>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {batches.length === 0 ? (
            <p className={uiText.help}>{tr("gui-no-batches-loaded-click-refresh")}</p>
          ) : (
            <div className="space-y-2">
              {batches.map((b) => (
                <div key={b.batch_id} className="rounded-lg border p-3 space-y-1">
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="font-semibold">#{b.batch_id}</span>
                    <Badge variant={b.status === ImportBatchStatus.Succeeded ? "default" : b.status === ImportBatchStatus.Failed ? "destructive" : "secondary"}>
                      {b.status === ImportBatchStatus.Succeeded
                        ? tr("ecb-batch-succeeded")
                        : b.status === ImportBatchStatus.Failed
                          ? tr("ecb-batch-failed")
                          : tr("ecb-batch-running")}
                    </Badge>
                    <span className="w-full break-words text-muted-foreground sm:ml-auto sm:w-auto">
                      {moment(b.started_at)}
                      {b.finished_at ? tr("dynamic-finished-at", { finished_at: timeOfDay(b.finished_at) }) : ""}
                      {b.took ? tr("dynamic-took", { took: b.took }) : ""}
                    </span>
                    <span className="text-muted-foreground">{b.observations}</span>
                  </div>
                  <div className={uiText.hint}>
                    {b.window}
                    {" "}
                    {tr("msg-verified")}
                    {formatTemporal(b.verified_through)}
                  </div>
                  <div className="break-all text-xs text-muted-foreground">{b.endpoint}</div>
                  {b.error && (
                    <div className="text-xs text-destructive-text whitespace-pre-wrap">
                      {translateError(b.error)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          <RefreshButton label={tr("msg-refresh")} loading={busy} onRefresh={load} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start gap-2 sm:items-center">
            <CardTitle>{tr("gui-profile-currencies")}</CardTitle>
            <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
              <Button variant="outline" disabled={!profile} onClick={() => void openCurrencySources()}>
                {tr("rates-edit-currency-sources")}
              </Button>
              <RefreshButton label={tr("msg-refresh")} loading={busy} onRefresh={load} />
            </div>
          </div>
          {accountingCurrency && (
            <CardDescription>
              {tr("gui-accounting-currency")}
              <span className="font-semibold text-primary-text">{accountingCurrency}</span>
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          {currencyRows.length === 0 ? (
            <p className={uiText.help}>
              {tr("gui-no-foreign-currencies-configured-for-this-profile")}
            </p>
          ) : (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-normal">{tr("td-currency")}</TableHead>
                  <TableHead className="whitespace-normal">{tr("gui-default-source")}</TableHead>
                  <TableHead className="whitespace-normal">{tr("gui-sources")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {currencyRows.map((r) => (
                  <TableRow key={r.currency}>
                    <TableCell className="break-words font-semibold">{r.currency}</TableCell>
                    <TableCell className="break-all whitespace-normal text-primary-text">
                      {r.default_source}
                    </TableCell>
                    <TableCell className="break-all whitespace-normal text-xs text-muted-foreground">
                      {r.sources}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canConfigure && (
        <Card>
          <CardHeader>
            <CardTitle>{tr("gui-enable-a-foreign-currency")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Input
              value={newCurrency}
              onChange={(e) => setNewCurrency(e.target.value.toUpperCase())}
              placeholder={tr("gui-currency-iso-4217")}
              className="w-full sm:w-[180px]"
              maxLength={3}
            />
            <Select value={newSource} onValueChange={setNewSource}>
              <SelectTrigger className="w-full sm:w-[200px]">
                <SelectValue placeholder={tr("rates-provider")} />
              </SelectTrigger>
              <SelectContent>
                {providerOptions.map((p) => (
                  <SelectItem key={p} value={p}>{p}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Label className="flex items-center gap-2 text-sm">
              <Checkbox checked={newMakeDefault} onCheckedChange={(v) => setNewMakeDefault(!!v)} />
              {tr("rates-make-default")}
            </Label>
            <Button
              className="w-full sm:w-auto"
              disabled={busy || !profile}
              onClick={async () => {
                if (newCurrency.length !== 3) {
                  setError(tr("msg-a-currency-is-its-three-letter-iso-4217-code"));
                  return;
                }
                if (!newSource) {
                  setError(tr("msg-choose-a-rate-provider"));
                  return;
                }
                setBusy(true);
                try {
                  await recordsApi.createRecord(profile, CURRENCY_SOURCES_TABLE, {
                    foreign_currency: newCurrency,
                    source_id: newSource,
                    is_default: newMakeDefault ? "true" : "false",
                  });
                  if (context !== currentContext.current) return;
                  setNewCurrency("");
                  load();
                } catch (e: any) {
                  if (context === currentContext.current) setError(translateError(e));
                } finally {
                  if (context === currentContext.current) setBusy(false);
                }
              }}
            >
              {busy ? tr("msg-working") : tr("msg-enable")}
            </Button>
          </CardContent>
        </Card>
      )}

      <ConversionPreview profile={profile} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">{tr("gui-conversion-audit")}<Hint id="gui-look-up-why-a-stored-value-carries-the-rate-it-does" /></CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input
              value={evidenceTable}
              onChange={(e) => setEvidenceTable(e.target.value)}
              placeholder={tr("label-table-name")}
              className="w-full sm:w-[170px]"
            />
            <Input
              value={evidenceRecord}
              onChange={(e) => setEvidenceRecord(e.target.value)}
              placeholder={tr("gui-record-id")}
              className="w-full sm:w-[110px]"
            />
            <Input
              value={evidenceColumn}
              onChange={(e) => setEvidenceColumn(e.target.value)}
              placeholder={tr("label-column-name")}
              className="w-full sm:w-[170px]"
            />
            <Button
              className="w-full sm:w-auto"
              disabled={busy || !profile}
              onClick={async () => {
                const id = evidenceRecord.trim();
                if (!/^[1-9]\d*$/.test(id)) {
                  setError(tr("msg-a-record-id-is-a-positive-number"));
                  return;
                }
                if (!profile) {
                  setError(tr("msg-choose-a-profile-first"));
                  return;
                }
                setBusy(true);
                try {
                  const res: any = await exchangeRatesApi.listEvidence(
                    {
                      profile_name: profile,
                      table_name: evidenceTable.trim(),
                      record_id: id,
                      column_name: evidenceColumn.trim(),
                      limit: 50
                    }
                  );
                  if (context !== currentContext.current) return;
                  const hasExchange = res.has_exchange ?? res.hasExchange ?? false;
                  const hasMore = res.has_more ?? res.hasMore ?? false;
                  setEvidenceSummary(!hasExchange ? tr("rates-no-conversion") : hasMore ? tr("rates-more-evidence") : "");
                  const ev: any[] = res.evidence ?? [];
                  setEvidenceRows(
                    ev.map((x: any) => ({
                      moduleId: String(x.module_id ?? ""),
                      providerEvidenceJson: String(x.provider_evidence_json ?? ""),
                      title: tr(
                        "dynamic-value1-value2-value3-value4-value5",
                        {
                          value1: x.evidence_id ?? x.evidenceId,
                          value2: x.original?.amount,
                          value3: x.original?.currency,
                          value4: x.converted?.amount,
                          value5: x.converted?.currency
                        }
                      ),
                      detail: tr(
                        "ui-revision-value1-source-value2-value3-rate-date-value4-r",
                        {
                          value1: x.row_revision ?? x.rowRevision,
                          value2: x.source_id ?? x.sourceId,
                          value3: x.determination_method ?? x.determinationMethod,
                          value4: formatTemporal(x.rate_date ?? x.rateDate ?? "?"),
                          value5: formatTemporal(x.evidence_created_at ?? x.evidenceCreatedAt ?? ""),
                          value6: x.selection_reason ?? x.selectionReason
                        }
                      ),
                    }))
                  );
                  setError("");
                } catch (e: any) {
                  if (context === currentContext.current) setError(translateError(e));
                } finally {
                  if (context === currentContext.current) setBusy(false);
                }
              }}
            >
              {busy ? tr("msg-working") : tr("msg-find-evidence")}
            </Button>
          </div>
          {evidenceSummary && (
            <p className="text-xs font-semibold text-muted-foreground">{evidenceSummary}</p>
          )}
          <div className="space-y-2">
            {evidenceRows.map((r, i) => (
              <div key={i} className="min-w-0 rounded-lg border p-3">
                <div className="break-all text-xs font-semibold">{r.title}</div>
                <div className="break-all text-xs text-muted-foreground">{r.detail}</div>
                <ConversionEvidence moduleId={r.moduleId} evidenceJson={r.providerEvidenceJson} />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </PageLayout>
  );
}
