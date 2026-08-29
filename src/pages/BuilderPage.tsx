import { translate as tr, translateError } from "@/i18n";
import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { ArrowUp, ArrowDown } from "lucide-react";

export default function BuilderPage() {
  const ws = useWorkspace();
  const [tableName, setTableName] = useState("");
  const [profile, setProfile] = useState(ws.selectedProfile || "");
  const [global, setGlobal] = useState(false);
  const [newProfile, setNewProfile] = useState(false);
  const [newProfileName, setNewProfileName] = useState("");
  const [accountingCurrency, setAccountingCurrency] = useState("EUR");
  const [rateSource, setRateSource] = useState("");
  const [foreignCurrencies, setForeignCurrencies] = useState("");
  const [rowDisplayColumns, setRowDisplayColumns] = useState("");
  const [columns, setColumns] = useState<any[]>([]);
  const [pendingName, setPendingName] = useState("");
  const [pendingType, setPendingType] = useState("text");
  const [pendingLinkTarget, setPendingLinkTarget] = useState("");
  const [pendingCurrency, setPendingCurrency] = useState("");
  const [pendingIndexed, setPendingIndexed] = useState(false);
  const [pendingQuantityLedger, setPendingQuantityLedger] = useState(false);
  const [pendingRequired, setPendingRequired] = useState(false);
  const [pendingRounded, setPendingRounded] = useState(false);
  const [generatedAliases, setGeneratedAliases] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [types, setTypes] = useState<string[]>([]);
  const [typeMeta, setTypeMeta] = useState<Record<string, any>>({});
  const [linkTargets, setLinkTargets] = useState<string[]>([]);
  const [rateSources, setRateSources] = useState<string[]>([]);
  const [profiles, setProfiles] = useState<string[]>([]);

  useEffect(() => {
    loadBuilder();
  }, []);

  useEffect(() => {
    if (ws.selectedProfile && !profile && !global && !newProfile) setProfile(ws.selectedProfile);
  }, [ws.selectedProfile]);

  useEffect(() => {
    if (global) return;
    const p = newProfile ? "" : profile;
    if (!p && !ws.selectedProfile) return;
    const targetProfile = p || ws.selectedProfile || undefined;
    api.getTableCatalog(targetProfile).then((catalog: any) => {
      const targets: string[] = (catalog.tables ?? []).filter((t: any) => t.name !== "ledger_accounts").map((t: any) => String(t.name));
      setLinkTargets(Array.from(new Set(targets)).sort());
    }).catch(() => {});
  }, [profile, global, newProfile, ws.selectedProfile]);

  async function loadBuilder() {
    setBusy(true);
    try {
      const [typesRes, tree, catalog, sources] = await Promise.all([
        api.listColumnTypes(),
        api.getProfileTree(),
        api.getTableCatalog(undefined),
        api.listRateSources().catch(() => ({ sources: [] } as any)),
      ]);
      const colTypes: any[] = typesRes.column_types ?? typesRes.columnTypes ?? [];
      const meta: Record<string, any> = {};
      colTypes.forEach((t: any) => { meta[t.name] = t; });
      setTypeMeta(meta);
      const declarable = colTypes.filter((t: any) => t.declarable).map((t: any) => t.name);
      setTypes(declarable.length ? declarable : ["text","integer","decimal","date","boolean","money","link"]);
      const profs: string[] = (tree.profiles ?? []).map((p: any) => p.name).sort();
      setProfiles(profs);
      if (!profile && profs[0]) setProfile(profs[0]);
      const targets: string[] = (catalog.tables ?? []).filter((t: any) => t.name !== "ledger_accounts").map((t: any) => String(t.name));
      setLinkTargets(Array.from(new Set(targets)).sort());
      const srcs: string[] = (sources.sources ?? []).map((s: any) => s.id ?? s).sort();
      setRateSources(srcs);
      if (!rateSource && srcs[0]) setRateSource(srcs[0]);
    } catch (e: any) { setError(translateError(e)); } finally { setBusy(false); }
  }

  function stageColumn() {
    const t = pendingType.trim().toLowerCase();
    const meta = typeMeta[t] ?? typeMeta[pendingType] ?? {};
    const isCompound = !!meta.compound;
    const name = isCompound ? t : pendingName.trim();
    if (!name || !/^[a-z][a-z0-9_]*$/.test(name) || ["id","deleted","created_at","row_revision"].includes(name)) {
      setError(tr("msg-column-names-start-with-a-lowercase-letter-and-contain-")); return;
    }
    if (columns.some((c) => c.name === name)) { setError(tr("dynamic-column-name-is-already-in-the-draft", { name: name })); return; }
    const fieldType = t === "link" ? (pendingLinkTarget ? `link(${pendingLinkTarget})` : "") : t;
    if (t === "link" && (!pendingLinkTarget || pendingLinkTarget === tableName)) { setError(tr("msg-choose-another-table-as-the-link-target")); return; }
    const currency = pendingCurrency.trim().toUpperCase();
    const requiresCurrency = !!meta.requires_currency || !!meta.requiresCurrency;
    if (requiresCurrency && (currency.length !== 3 || !/^[A-Z]{3}$/.test(currency))) { setError(tr("msg-money-and-accounting-columns-require-a-three-letter-cur")); return; }
    if (!requiresCurrency && currency) { setError(tr("msg-only-money-and-accounting-columns-take-a-currency")); return; }
    const allowsQL = meta.allows_quantity_ledger ?? meta.allowsQuantityLedger ?? true;
    if (pendingQuantityLedger && !allowsQL) { setError(tr("dynamic-value1-columns-cannot-post-to-the-quantity-ledger", { value1: t.toUpperCase() })); return; }
    setColumns((prev) => [...prev, {
      name, field_type: fieldType, indexed: !isCompound && t !== "link" && pendingIndexed, quantity_ledger: pendingQuantityLedger, required: !isCompound && pendingRequired, rounded: requiresCurrency && pendingRounded, currency,
    }]);
    setPendingName(""); setPendingLinkTarget(""); setPendingCurrency(""); setPendingIndexed(false); setPendingQuantityLedger(false); setPendingRequired(false); setPendingRounded(false); setError(""); setOk(tr("msg-column-staged"));
  }

  async function create() {
    if (!tableName.trim() || !/^[a-zA-Z0-9_-]+$/.test(tableName.trim())) { setError(tr("msg-invalid-or-reserved-table-name")); return; }
    const effProfile = global ? "" : newProfile ? newProfileName.trim() : profile.trim();
    if (!global && (!effProfile || !/^[a-z][a-z0-9_]*$/.test(effProfile))) { setError(tr("msg-choose-or-enter-a-valid-profile-name")); return; }
    if (columns.length === 0) { setError(tr("msg-add-at-least-one-column")); return; }
    const acctCurr = accountingCurrency.trim().toUpperCase();
    if (newProfile && (acctCurr.length !== 3 || !/^[A-Z]{3}$/.test(acctCurr))) { setError(tr("msg-a-new-profile-requires-a-three-letter-accounting-curren")); return; }
    if (global && columns.some((c) => ["account","accounting","accounting_transfer"].includes((c.field_type ?? "").toLowerCase()))) { setError(tr("msg-shared-tables-cannot-contain-profile-accounting-column-")); return; }
    let aliases: any[] = [];
    if (generatedAliases.trim()) {
      try {
        aliases = generatedAliases.split("\n").map((s) => s.trim()).filter(Boolean).map((pair) => {
          const idx = pair.indexOf("="); if (idx === -1) throw new Error(tr("dynamic-generated-aliases-use-generated-name-display-alias-pair", { pair: pair }));
          return { generated_name: pair.slice(0, idx).trim(), alias: pair.slice(idx + 1).trim() };
        });
      } catch (e: any) { setError(translateError(e)); return; }
    }
    const rowDisplay = rowDisplayColumns.split(",").map((s) => s.trim()).filter(Boolean);
    setBusy(true);
    try {
      const res: any = await api.createTable({
        table_name: tableName.trim(),
        columns: columns.map((c) => ({ name: c.name, field_type: c.field_type, quantity_ledger: c.quantity_ledger, currency: c.currency, required: c.required, rounding: c.rounded ? 1 : 0 })),
        indexes: columns.filter((c) => c.indexed).map((c) => c.name),
        profile_name: effProfile,
        row_display_columns: rowDisplay,
        accounting_currency: newProfile ? acctCurr : "",
        global,
        generated_aliases: aliases,
        rate_source_id: newProfile ? rateSource.trim().toLowerCase() : "",
        foreign_currencies: newProfile ? foreignCurrencies.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean) : [],
      });
      if (res.success) { setColumns([]); setTableName(""); setGeneratedAliases(""); setOk(tr("dynamic-table-value1-created-value2", { value1: tableName.trim(), value2: res.sql ?? "" })); }
      else setError(res.sql || (res.message ? translateError(res.message) : tr("ui-the-backend-refused-the-table")));
    } catch (e: any) { setError(translateError(e)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{tr("builder-create-table")}</h1>
        <p className="text-sm text-muted-foreground">{tr("gui-port-of-the-slint-builder-shared-global-new-profile-and")}</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {ok && <Alert><AlertDescription>{ok}</AlertDescription></Alert>}

      <Card>
        <CardHeader><CardTitle>{tr("builder-table-details")}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-4">
            <Label className="flex items-center gap-2 text-sm"><Checkbox checked={global} onCheckedChange={(v) => { setGlobal(!!v); if (v) setNewProfile(false); setPendingLinkTarget(""); }} />{tr("gui-shared-globally")}</Label>
            <Label className="flex items-center gap-2 text-sm"><Checkbox checked={newProfile} disabled={global} onCheckedChange={(v) => { setNewProfile(!!v); setPendingLinkTarget(""); }} />{tr("gui-create-a-new-profile")}</Label>
          </div>
          <div className="flex flex-wrap gap-2">
            {!global && !newProfile && (
              <Select value={profile} onValueChange={setProfile}>
                <SelectTrigger className="w-full sm:w-[220px]"><SelectValue placeholder={tr("analytics-profile")} /></SelectTrigger>
                <SelectContent>{profiles.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
              </Select>
            )}
            {!global && newProfile && <Input value={newProfileName} onChange={(e) => setNewProfileName(e.target.value)} placeholder={tr("td-new-profile-name")} className="w-full sm:w-[220px]" />}
            <Input value={tableName} onChange={(e) => setTableName(e.target.value)} placeholder={tr("label-table-name")} className="w-full sm:w-[220px]" />
            <Input value={rowDisplayColumns} onChange={(e) => setRowDisplayColumns(e.target.value)} placeholder={tr("gui-row-label-columns-comma-separated-optional")} className="min-w-0 basis-full sm:flex-1" />
          </div>
          {!global && newProfile && (
            <div className="flex flex-wrap gap-2">
              <Input value={accountingCurrency} onChange={(e) => setAccountingCurrency(e.target.value.toUpperCase())} placeholder={tr("builder-accounting-currency")} className="w-full sm:w-[130px]" />
              <Select value={rateSource} onValueChange={setRateSource}>
                <SelectTrigger className="w-full sm:w-[210px]"><SelectValue placeholder={tr("gui-rate-source")} /></SelectTrigger>
                <SelectContent>{rateSources.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
              <Input value={foreignCurrencies} onChange={(e) => setForeignCurrencies(e.target.value)} placeholder={tr("gui-initial-foreign-currencies-comma-separated")} className="min-w-0 basis-full sm:flex-1" />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{tr("gui-stage-a-column")}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input value={pendingName} onChange={(e) => setPendingName(e.target.value)} placeholder={tr("gui-column-name")} className="w-full sm:w-[180px]" disabled={typeMeta[pendingType]?.compound} />
            <Select value={pendingType} onValueChange={setPendingType}>
              <SelectTrigger className="w-full sm:w-[190px]"><SelectValue /></SelectTrigger>
              <SelectContent>{types.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
            {pendingType === "link" && (
              <Select value={pendingLinkTarget} onValueChange={setPendingLinkTarget}>
                <SelectTrigger className="w-full sm:w-[190px]"><SelectValue placeholder={tr("import-target-tables")} /></SelectTrigger>
                <SelectContent>{linkTargets.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            )}
            {(typeMeta[pendingType]?.requires_currency || typeMeta[pendingType]?.requiresCurrency) && <Input value={pendingCurrency} onChange={(e) => setPendingCurrency(e.target.value.toUpperCase())} placeholder={tr("td-currency")} className="w-full sm:w-[110px]" />}
          </div>
          <div className="flex flex-wrap gap-4">
            <Label className="flex items-center gap-2 text-sm"><Checkbox checked={pendingIndexed} disabled={pendingType === "link" || typeMeta[pendingType]?.compound} onCheckedChange={(v) => setPendingIndexed(!!v)} />{tr("td-col-indexed")}</Label>
            <Label className="flex items-center gap-2 text-sm"><Checkbox checked={pendingQuantityLedger} onCheckedChange={(v) => setPendingQuantityLedger(!!v)} />{tr("td-quantity-ledger")}</Label>
            <Label className="flex items-center gap-2 text-sm"><Checkbox checked={pendingRequired} disabled={!!typeMeta[pendingType]?.compound} onCheckedChange={(v) => setPendingRequired(!!v)} />{tr("td-required")}</Label>
            {(typeMeta[pendingType]?.requires_currency || typeMeta[pendingType]?.requiresCurrency) && <Label className="flex items-center gap-2 text-sm"><Checkbox checked={pendingRounded} onCheckedChange={(v) => setPendingRounded(!!v)} />{tr("gui-half-up-rounding")}</Label>}
            <Button size="sm" disabled={busy} onClick={stageColumn} className="w-full sm:ml-auto sm:w-auto">{tr("gui-add-to-draft")}</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{tr("msg-columns-2")}{columns.length})</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {columns.length === 0 ? <p className="text-sm text-muted-foreground">{tr("gui-add-at-least-one-column")}</p> : columns.map((col, idx) => (
            <div key={idx} className="flex flex-col items-start gap-2 rounded-lg bg-muted p-2 sm:flex-row sm:items-center">
              <span className="min-w-0 w-full break-words font-semibold text-sm sm:w-[170px]">{col.name}</span>
              <span className="min-w-0 w-full break-words text-xs text-muted-foreground sm:w-[180px]">{col.field_type}</span>
              <span className="min-w-0 w-full break-words text-xs text-muted-foreground sm:flex-1">{[col.required && tr("column-flag-required"), col.indexed && tr("builder-option-indexed"), col.quantity_ledger && tr("column-flag-quantity-ledger"), col.currency].filter(Boolean).join(" · ")}</span>
              <div className="flex flex-wrap gap-1">
                <Button size="icon" variant="ghost" disabled={idx === 0} onClick={() => setColumns((p) => { const a = [...p]; [a[idx - 1], a[idx]] = [a[idx], a[idx - 1]]; return a; })}><ArrowUp className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" disabled={idx === columns.length - 1} onClick={() => setColumns((p) => { const a = [...p]; [a[idx], a[idx + 1]] = [a[idx + 1], a[idx]]; return a; })}><ArrowDown className="h-4 w-4" /></Button>
                <Button size="sm" variant="ghost" onClick={() => setColumns((p) => p.filter((_, i) => i !== idx))}>{tr("common-remove")}</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{tr("gui-generated-column-aliases")}</CardTitle><CardDescription>{tr("gui-optional-one-generated-name-display-alias-pair-per-line")}</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <Textarea value={generatedAliases} onChange={(e) => setGeneratedAliases(e.target.value)} placeholder={tr("gui-tax-point-date-tax-point-date")} className="min-h-[84px]" />
          <Button disabled={busy || columns.length === 0 || !tableName.trim()} onClick={create}>{busy ? tr("msg-creating") : tr("msg-create-table")}</Button>
        </CardContent>
      </Card>
    </div>
  );
}
