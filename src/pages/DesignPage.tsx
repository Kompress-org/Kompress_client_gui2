import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { ArrowUp, ArrowDown } from "lucide-react";

export default function DesignPage() {
  const ws = useWorkspace();
  const profile = ws.selectedProfileForTable || ws.selectedProfile;
  const table = ws.selectedTable;

  const [tab, setTab] = useState("columns");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [columns, setColumns] = useState<any[]>([]);
  const [columnTypes, setColumnTypes] = useState<string[]>([]);
  const [linkTargets, setLinkTargets] = useState<string[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [hasData, setHasData] = useState(false);
  const [rowVersion, setRowVersion] = useState(0);
  const [staged, setStaged] = useState<any[]>([]);
  const [generatedAliases, setGeneratedAliases] = useState("");
  const [newTableName, setNewTableName] = useState("");

  // add-column form
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState("text");
  const [newCurrency, setNewCurrency] = useState("");
  const [newRequired, setNewRequired] = useState(false);
  const [newIndexed, setNewIndexed] = useState(false);
  const [newQuantityLedger, setNewQuantityLedger] = useState(false);
  const [newRounded, setNewRounded] = useState(false);
  const [newLinkTarget, setNewLinkTarget] = useState("");

  // profile tab
  const [copyTarget, setCopyTarget] = useState("");
  const [copyTables, setCopyTables] = useState("");
  const [templateTable, setTemplateTable] = useState("");
  const [templatePath, setTemplatePath] = useState("");
  const [templateDisplay, setTemplateDisplay] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [stagedAliases, setStagedAliases] = useState<Record<string, string>>({});

  async function load() {
    if (!profile || !table) return;
    setBusy(true); setError("");
    try {
      const [details, types, catalog] = await Promise.all([
        api.getProfileDetails(profile),
        api.listColumnTypes(),
        api.getTableCatalog(profile),
      ]);
      const detail = (details.tables ?? []).find((t: any) => t.name === table);
      if (!detail) { setError(`Table '${table}' was not found in '${profile}'.`); return; }
      setRowVersion(detail.row_version ?? detail.rowVersion ?? 0);
      setHasData(!!detail.has_data);
      setNewTableName(detail.name ?? table);
      const behaviors: Record<string, any> = detail.column_behaviors ?? detail.columnBehaviors ?? {};
      const cols: any[] = (detail.columns ?? []).map((col: any, idx: number) => {
        const b = behaviors[col.name] ?? {};
        return {
          column_id: String(b.column_id ?? b.columnId ?? col.name),
          name: col.name,
          field_type: col.field_type ?? col.fieldType ?? "text",
          required: !!col.required,
          renameable: !!b.renameable,
          position: idx,
          removable: !b.read_only && !b.readOnly,
          selected_for_removal: false,
        };
      });
      setColumns(cols);
      const typeList: any[] = types.column_types ?? types.columnTypes ?? types ?? [];
      const filtered = typeList.filter((t: any) => t.declarable && !t.creation_only && !t.creationOnly).map((t: any) => t.name);
      setColumnTypes(filtered.length ? filtered : ["text","integer","decimal","date","boolean","money","link"]);
      const targets = (catalog.tables ?? []).filter((t: any) => t.name !== table && t.name !== "ledger_accounts").filter((t: any) => !detail.global || t.global).map((t: any) => t.name);
      const uniq = Array.from(new Set(targets)).sort();
      setLinkTargets(uniq);
    } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  useEffect(() => { load(); }, [profile, table]);

  function stageColumn() {
    const name = newName.trim();
    if (!name || !/^[a-z][a-z0-9_]*$/.test(name) || ["id","deleted","created_at","row_revision"].includes(name)) {
      setError("Column names are lowercase: letter first, then letters, digits, underscores."); return;
    }
    const currency = newCurrency.trim().toUpperCase();
    const fieldType = newType === "link" ? (newLinkTarget ? `link(${newLinkTarget})` : "") : newType;
    if (newType === "link" && !newLinkTarget) { setError("A link needs the name of the table it points at."); return; }
    if (newType === "money" && (currency.length !== 3 || !/^[A-Z]{3}$/.test(currency))) { setError("MONEY columns need a three-letter ISO-4217 currency code."); return; }
    if (newType !== "money" && currency) { setError("Only money columns take a currency."); return; }
    if (staged.some((c) => c.name === name)) { setError(`Column '${name}' is already staged.`); return; }
    setStaged((prev) => [...prev, {
      name, field_type: fieldType, indexed: newType !== "link" && newIndexed, quantity_ledger: newQuantityLedger, required: newRequired, rounded: newType === "money" && newRounded, currency,
    }]);
    setNewName(""); setNewLinkTarget(""); setNewCurrency(""); setNewIndexed(false); setNewQuantityLedger(false); setNewRequired(false); setNewRounded(false); setError(""); setOk("Column staged.");
  }

  async function applyDefinition() {
    const removals = columns.filter((c) => c.selected_for_removal).map((c) => Number(c.column_id)).filter((n) => !isNaN(n));
    const effectiveNewName = newTableName.trim();
    const isRename = effectiveNewName && effectiveNewName !== table;
    if (staged.length === 0 && removals.length === 0 && !isRename) { setError("Stage an addition, removal, or table rename first."); return; }
    if (hasData && (removals.length > 0 || isRename)) { setError("A table containing rows is append-only."); return; }
    let aliases: any[] = [];
    if (generatedAliases.trim()) {
      try {
        aliases = generatedAliases.split("\n").map((s) => s.trim()).filter(Boolean).map((pair) => {
          const idx = pair.indexOf("="); if (idx === -1) throw new Error(`Generated aliases use generated_name=Display alias: ${pair}`);
          return { generated_name: pair.slice(0, idx).trim(), alias: pair.slice(idx + 1).trim() };
        });
      } catch (e: any) { setError(String(e)); return; }
    }
    setBusy(true);
    try {
      const indexes = staged.filter((c) => c.indexed).map((c) => c.name);
      const addColumns = staged.map((c) => ({ name: c.name, field_type: c.field_type, quantity_ledger: c.quantity_ledger, currency: c.currency, required: c.required, rounding: c.rounded ? 1 : 0 }));
      if (removals.length > 0 || isRename) {
        const res: any = await api.putTableDefinition({ profile_name: profile, table_name: table, remove_column_ids: removals, add_columns: addColumns, add_indexes: indexes, generated_aliases: aliases, expected_row_version: rowVersion, new_table_name: isRename ? effectiveNewName : "" });
        if (res.success) { setStaged([]); setGeneratedAliases(""); setOk(res.sql || "Structural changes applied."); load(); }
        else setError(res.sql || res.message || "The structural change was refused.");
      } else {
        const res: any = await api.addTableColumns({ profile_name: profile, table_name: table, columns: addColumns, indexes, generated_aliases: aliases });
        if (res.success) { setStaged([]); setGeneratedAliases(""); setOk(res.sql || "Columns added."); load(); }
        else setError(res.message || res.sql || "Add columns refused.");
      }
    } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  async function renameColumn(id: string, alias: string) {
    if (!alias.trim() || alias !== alias.trim()) { setError("The alias is empty, too long, or contains unsupported characters."); return; }
    setBusy(true);
    try {
      const res: any = await api.setColumnPresentation({ profile_name: profile, table_name: table, columns: columns.map((c) => ({ column_id: Number(c.column_id), alias: String(c.column_id) === id ? alias.trim() : c.name })), expected_row_version: rowVersion });
      if (res.success) { setOk("Saved."); load(); } else setError(res.message || "The rename was refused.");
    } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  async function moveColumn(id: string, delta: number) {
    const idx = columns.findIndex((c) => c.column_id === id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= columns.length) return;
    const ordered = [...columns]; const tmp = ordered[idx]; ordered[idx] = ordered[target]; ordered[target] = tmp;
    setBusy(true);
    try {
      const res: any = await api.setColumnPresentation({ profile_name: profile, table_name: table, columns: ordered.map((c) => ({ column_id: Number(c.column_id), alias: c.name })), expected_row_version: rowVersion });
      if (res.success) { setOk("Order saved."); load(); } else setError(res.message || "The reorder was refused — the table changed underneath.");
    } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  async function doDelete() {
    if (deleteConfirmation !== table) { setError(`Type '${table}' to confirm deletion.`); return; }
    setBusy(true);
    try { const res: any = await api.deleteTable(profile, table); if (res.success) { setOk(`Table '${table}' deleted.`); ws.setSelectedTable("", ""); } else setError(res.message || "The delete was refused."); } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  if (!table) return <Alert><AlertDescription>Choose a table on Tables → Open to edit its design.</AlertDescription></Alert>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Design</h1>
        <p className="text-sm text-muted-foreground">Designing {table} in {profile} · {hasData ? "contains rows — append-only" : "empty table"}</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {ok && <Alert><AlertDescription>{ok}</AlertDescription></Alert>}

      <Tabs value={tab} onValueChange={(v) => { setTab(v); if (v === "history") loadHistory(); }}>
        <TabsList>
          <TabsTrigger value="columns">Columns</TabsTrigger>
          <TabsTrigger value="presentation">Presentation</TabsTrigger>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>

        <TabsContent value="columns" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Add column</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="column_name" className="w-[170px]" />
                <Select value={newType} onValueChange={setNewType}>
                  <SelectTrigger className="w-[145px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{columnTypes.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
                {newType === "link" && (
                  <Select value={newLinkTarget} onValueChange={setNewLinkTarget}>
                    <SelectTrigger className="w-[145px]"><SelectValue placeholder="Target table" /></SelectTrigger>
                    <SelectContent>{linkTargets.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                  </Select>
                )}
                {newType === "money" && <Input value={newCurrency} onChange={(e) => setNewCurrency(e.target.value.toUpperCase())} placeholder="Currency" className="w-[110px]" />}
              </div>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={newRequired} onCheckedChange={(v) => setNewRequired(!!v)} /> Required</label>
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={newIndexed} disabled={newType === "link"} onCheckedChange={(v) => setNewIndexed(!!v)} /> Indexed</label>
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={newQuantityLedger} onCheckedChange={(v) => setNewQuantityLedger(!!v)} /> Quantity ledger</label>
                {(newType === "money") && <label className="flex items-center gap-2 text-sm"><Checkbox checked={newRounded} onCheckedChange={(v) => setNewRounded(!!v)} /> Half-up rounding</label>}
                <Button size="sm" disabled={busy || !table} onClick={stageColumn}>Stage column</Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-4 space-y-2">
              {columns.map((col) => (
                <div key={col.column_id} className="flex items-center gap-3 rounded-lg border p-2">
                  <span className="w-[200px] font-semibold text-sm">{col.name}</span>
                  <span className="flex-1 text-xs text-muted-foreground">{col.field_type}</span>
                  {col.required && <Badge variant="secondary">required</Badge>}
                  <label className="flex items-center gap-2 text-xs">
                    <Checkbox checked={col.selected_for_removal} disabled={!col.removable || hasData} onCheckedChange={() => {
                      setColumns((prev) => prev.map((c) => c.column_id === col.column_id ? { ...c, selected_for_removal: !c.selected_for_removal } : c));
                    }} /> Remove
                  </label>
                </div>
              ))}
              {columns.length === 0 && <p className="text-sm text-muted-foreground">No columns.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Staged additions ({staged.length})</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {staged.map((col, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-[170px] font-semibold text-sm">{col.name}</span>
                  <span className="flex-1 text-xs text-muted-foreground">{col.field_type}</span>
                  <Button size="icon" variant="ghost" disabled={idx === 0} onClick={() => setStaged((p) => { const a = [...p]; [a[idx - 1], a[idx]] = [a[idx], a[idx - 1]]; return a; })}><ArrowUp className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" disabled={idx === staged.length - 1} onClick={() => setStaged((p) => { const a = [...p]; [a[idx], a[idx + 1]] = [a[idx + 1], a[idx]]; return a; })}><ArrowDown className="h-4 w-4" /></Button>
                  <Button size="sm" variant="ghost" onClick={() => setStaged((p) => p.filter((_, i) => i !== idx))}>Remove</Button>
                </div>
              ))}
              <Textarea value={generatedAliases} onChange={(e) => setGeneratedAliases(e.target.value)} placeholder="Generated aliases: one generated=Display alias per line" className="min-h-[84px]" />
              {!hasData && <Input value={newTableName} onChange={(e) => setNewTableName(e.target.value)} placeholder="New table name (optional)" />}
              {hasData && <p className="text-xs text-amber-600">This table contains rows: additions are append-only.</p>}
              <Button disabled={busy} onClick={applyDefinition}>{busy ? "Applying…" : "Apply structural changes"}</Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="presentation" className="space-y-3">
          <p className="text-xs text-muted-foreground">Renaming a column and reordering columns are separate writes, so one cannot corrupt the other.</p>
          {columns.map((col, idx) => (
            <div key={col.column_id} className="flex items-center gap-2 rounded-lg border p-2">
              <span className="w-[160px] font-semibold text-sm">{col.name}</span>
              <span className="w-[130px] text-xs text-muted-foreground">{col.field_type}</span>
              <Input value={stagedAliases[col.column_id] ?? col.name} onChange={(e) => setStagedAliases((p) => ({ ...p, [col.column_id]: e.target.value }))} placeholder="Alias" className="w-[180px]" disabled={!col.renameable} />
              <Button size="sm" disabled={!col.renameable || (stagedAliases[col.column_id] ?? col.name) === col.name || !(stagedAliases[col.column_id] ?? col.name).trim()} onClick={() => renameColumn(col.column_id, stagedAliases[col.column_id] ?? col.name)}>Rename</Button>
              <div className="ml-auto flex gap-1">
                <Button size="icon" variant="ghost" disabled={idx === 0} onClick={() => moveColumn(col.column_id, -1)}><ArrowUp className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" disabled={idx === columns.length - 1} onClick={() => moveColumn(col.column_id, 1)}><ArrowDown className="h-4 w-4" /></Button>
              </div>
            </div>
          ))}
        </TabsContent>

        <TabsContent value="profile" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Copy profile</CardTitle><CardDescription>Copies definitions into a new profile. Leave the table list empty to copy the whole profile.</CardDescription></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Input value={copyTarget} onChange={(e) => setCopyTarget(e.target.value)} placeholder="Target profile name" className="w-[240px]" />
              <Input value={copyTables} onChange={(e) => setCopyTables(e.target.value)} placeholder="Tables, comma separated (optional)" className="w-[280px]" />
              <Button disabled={busy} onClick={async () => {
                if (!copyTarget.trim() || !/^[a-z][a-z0-9_]*$/.test(copyTarget.trim())) { setError("Profile names follow the same lowercase rules."); return; }
                setBusy(true);
                try {
                  const res: any = await api.copyProfile({ source_profile_name: profile, target_profile_name: copyTarget.trim(), table_names: copyTables.split(",").map((s) => s.trim()).filter(Boolean) });
                  if (res.success) setOk(`Copied into '${copyTarget.trim()}'.`); else setError(res.message || "The copy was refused.");
                } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
              }}>{busy ? "Working…" : "Copy profile"}</Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Table from invoice template</CardTitle><CardDescription>Generates a table family from a Typst invoice template file.</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Input value={templateTable} onChange={(e) => setTemplateTable(e.target.value)} placeholder="New table name" className="w-[200px]" />
                <Input value={templatePath} onChange={(e) => setTemplatePath(e.target.value)} placeholder="/path/to/template.typ" className="flex-1" />
              </div>
              <div className="flex flex-wrap gap-2">
                <Input value={templateDisplay} onChange={(e) => setTemplateDisplay(e.target.value)} placeholder="Row display columns (comma separated)" className="flex-1" />
                <Button disabled={busy} onClick={async () => {
                  if (!templateTable.trim()) { setError("Table name required"); return; }
                  const src = await api.renderTemplate(templatePath.trim()).catch((e: any) => { throw new Error(`Could not read '${templatePath.trim()}': ${e}`); });
                  setBusy(true);
                  try {
                    const res: any = await api.createFromTemplate({ profile_name: profile, table_name: templateTable.trim(), typst_source: String(src), row_display_columns: templateDisplay.split(",").map((s) => s.trim()).filter(Boolean) });
                    if (res.success) { setOk("Invoice template tables generated."); ws.setSelectedTable(templateTable.trim(), profile); }
                    else setError("The template was refused.");
                  } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
                }}>{busy ? "Working…" : "Generate"}</Button>
              </div>
            </CardContent>
          </Card>
          <Card className="border-destructive/50">
            <CardHeader><CardTitle className="text-destructive">Danger zone</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Input value={deleteConfirmation} onChange={(e) => setDeleteConfirmation(e.target.value)} placeholder={`Type ${table} to confirm`} className="w-[260px]" />
              <Button variant="destructive" disabled={busy || deleteConfirmation !== table} onClick={doDelete}>{busy ? "Deleting…" : "Delete this table"}</Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history" className="space-y-3">
          <Button variant="outline" size="sm" onClick={loadHistory}>Reload</Button>
          {history.length === 0 ? <p className="text-sm text-muted-foreground">No renames recorded.</p> : (
            <div className="space-y-2">
              {history.map((e: any, i: number) => (
                <div key={i} className="flex gap-3 rounded-lg border p-3 text-sm">
                  <span className="w-[140px] font-semibold">{e.table_name ?? e.tableName}</span>
                  <span className="flex-1 text-primary">{e.old_column_name ?? e.oldColumnName} → {e.new_column_name ?? e.newColumnName}</span>
                  <span className="w-[190px] text-xs text-muted-foreground">{e.created_at ?? e.createdAt}</span>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );

  async function loadHistory() {
    if (!profile) return;
    try {
      // need table_definition_id – fetch via getProfileDetails
      const details: any = await api.getProfileDetails(profile);
      const tbl = (details.tables ?? []).find((t: any) => t.name === table);
      const id = tbl?.id;
      const res: any = await api.getColumnHistory(profile, id ? undefined : table);
      // If we have id, the Tauri handler expects table_name but we pass undefined to get all – filter client-side
      const entries: any[] = res.entries ?? res ?? [];
      setHistory(entries.filter((e: any) => !table || (e.table_name ?? e.tableName) === table));
    } catch (e: any) { setError(String(e)); }
  }
}
