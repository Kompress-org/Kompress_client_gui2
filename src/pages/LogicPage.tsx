import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Code2, FileCode, Plus, RefreshCw, SearchX } from "lucide-react";

type ScriptView = { target_column: string; target_column_type: string; description: string; script: string };

export default function LogicPage() {
  const ws = useWorkspace();
  const [tables, setTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState(ws.selectedTable ? `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}` : "");
  const [logicName, setLogicName] = useState("");
  const [targetColumn, setTargetColumn] = useState("");
  const [script, setScript] = useState("");
  const [description, setDescription] = useState("");
  const [scripts, setScripts] = useState<ScriptView[]>([]);
  const [scriptsBusy, setScriptsBusy] = useState(false);
  const [scriptsError, setScriptsError] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.getProfileTree().then((tree: any) => {
      const list: string[] = [];
      for (const p of tree.profiles ?? []) {
        for (const t of p.tables ?? []) {
          if (t.table_kind !== "system") list.push(`${p.name}.${t.name}`);
        }
      }
      const sorted = Array.from(new Set(list)).sort();
      setTables(sorted);
      if (!selectedTable && sorted[0]) setSelectedTable(sorted[0]);
      else if (ws.selectedTable) {
        const cur = `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}`;
        if (sorted.includes(cur)) setSelectedTable(cur);
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (ws.selectedTable) {
      const cur = `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}`;
      if (cur.includes(".") && tables.includes(cur) && cur !== selectedTable) setSelectedTable(cur);
    }
  }, [ws.selectedTable, ws.selectedProfileForTable, ws.selectedProfile]);

  async function loadScripts(forTable?: string) {
    const sel = (forTable ?? selectedTable).trim();
    const dot = sel.indexOf(".");
    if (dot === -1) { setScripts([]); return; }
    const profile = sel.slice(0, dot);
    const table = sel.slice(dot + 1);
    setScriptsBusy(true);
    setScriptsError("");
    try {
      const res: any = await api.getTableScripts(profile, table);
      const list: ScriptView[] = (res.scripts ?? res.table_scripts ?? res ?? []) as any[];
      // normalize snake/camel
      const norm = (Array.isArray(list) ? list : []).map((s: any) => ({
        target_column: s.target_column ?? s.targetColumn ?? "",
        target_column_type: s.target_column_type ?? s.targetColumnType ?? "",
        description: s.description ?? "",
        script: s.script ?? "",
      }));
      setScripts(norm);
    } catch (e: any) {
      setScriptsError(String(e?.message ?? e));
      setScripts([]);
    } finally {
      setScriptsBusy(false);
    }
  }

  useEffect(() => {
    if (selectedTable) loadScripts(selectedTable);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTable]);

  async function save() {
    const sel = selectedTable.trim();
    const dot = sel.indexOf(".");
    if (dot === -1) { setError("Choose a table."); return; }
    const profile = sel.slice(0, dot);
    const table = sel.slice(dot + 1);
    const col = targetColumn.trim();
    const scr = script.trim();
    if (!col || !scr || !scr.startsWith("(")) { setError("Choose a target column and enter a Steel expression starting with '('."); return; }
    setBusy(true); setError(""); setOk("");
    try {
      const details: any = await api.getProfileDetails(profile);
      const def = (details.tables ?? []).find((t: any) => t.name === table);
      if (!def) throw new Error("The selected table no longer exists.");
      if (!(def.columns ?? []).some((c: any) => c.name === col)) throw new Error("The target column does not exist in the selected table.");
      const res: any = await api.postTableScript({ table_definition_id: def.id ?? def.table_definition_id ?? def.tableDefinitionId, target_column: col, script: scr, description: description.trim() });
      setOk(res.warnings ? `Logic saved as script #${res.id ?? res.script_id ?? "?"}. ${res.warnings}` : `Logic saved as script #${res.id ?? res.script_id ?? "?"}.`);
      setScript("");
      setDescription("");
      setLogicName("");
      loadScripts(sel);
    } catch (e: any) { setError(String(e?.message ?? e)); } finally { setBusy(false); }
  }

  const empty = scripts.length === 0 && !scriptsBusy && !scriptsError;

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><FileCode className="h-6 w-6 text-primary" /> Table logic</h1>
        <p className="text-sm text-muted-foreground">Create or replace a computed-column Steel script. Existing scripts for the selected table are listed below — same source as the admin table-definition detail.</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription></Alert>}
      {ok && <Alert><AlertDescription className="whitespace-pre-wrap">{ok}</AlertDescription></Alert>}

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <CardTitle className="text-base">Select table</CardTitle>
            <Button variant="ghost" size="sm" className="ml-auto h-7" onClick={() => loadScripts()} disabled={scriptsBusy}><RefreshCw className={`mr-1 h-3 w-3 ${scriptsBusy ? "animate-spin" : ""}`} /> Refresh scripts</Button>
          </div>
          <CardDescription>Table logic is per table. Pick a non-system table.</CardDescription>
        </CardHeader>
        <CardContent>
          <Select value={selectedTable} onValueChange={setSelectedTable}>
            <SelectTrigger><SelectValue placeholder="profile.table" /></SelectTrigger>
            <SelectContent>{tables.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Code2 className="h-4 w-4" /> Existing scripts {scriptsBusy ? <Badge variant="secondary">loading…</Badge> : <Badge variant="secondary">{scripts.length} script(s)</Badge>}</CardTitle>
          <CardDescription>Computed columns backed by Steel — same scripts that drive `forms/scripts.rs` recompute on the TUI.</CardDescription>
        </CardHeader>
        <CardContent>
          {scriptsError && <Alert variant="destructive" className="mb-3"><AlertDescription className="whitespace-pre-wrap">{scriptsError}</AlertDescription></Alert>}
          {scriptsBusy ? (
            <p className="text-sm text-muted-foreground">Loading scripts…</p>
          ) : empty ? (
            <div className="rounded-lg border border-dashed bg-muted/20 p-6 text-center space-y-2">
              <SearchX className="mx-auto h-6 w-6 text-muted-foreground" />
              <p className="text-sm font-medium">No scripts for this table</p>
              <p className="text-xs text-muted-foreground">Add one below. A script targets a column and is evaluated with the row's fields in scope.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {scripts.map((s, idx) => (
                <div key={idx} className="rounded-lg border bg-card p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono text-xs">{s.target_column}</Badge>
                    {s.target_column_type && <span className="text-xs text-muted-foreground">{s.target_column_type}</span>}
                    {s.description && <span className="text-xs text-muted-foreground truncate">— {s.description}</span>}
                    <Button variant="ghost" size="sm" className="ml-auto h-6 text-xs" onClick={() => { setTargetColumn(s.target_column); setScript(s.script); setDescription(s.description); window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }); }}>Edit</Button>
                  </div>
                  <ScrollArea className="max-h-[160px] rounded border bg-muted/30">
                    <pre className="p-2 font-mono text-xs whitespace-pre-wrap break-words">{s.script}</pre>
                  </ScrollArea>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Plus className="h-4 w-4" /> Create or replace logic</CardTitle><CardDescription>Target column is validated against the table's columns before saving. The script must be a Steel expression starting with '('.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Logic name</Label><Input value={logicName} onChange={(e) => setLogicName(e.target.value)} placeholder="Logic name (for display)" /></div>
            <div className="space-y-2"><Label>Target column *</Label><Input value={targetColumn} onChange={(e) => setTargetColumn(e.target.value)} placeholder="Target column" /></div>
          </div>
          <div className="space-y-2">
            <Label>Steel script *</Label>
            <div className="rounded-lg border bg-muted/20 p-2">
              <Textarea value={script} onChange={(e) => setScript(e.target.value)} placeholder="(define ...)" className="min-h-[220px] font-mono text-xs border-0 bg-transparent focus-visible:ring-0" />
            </div>
            <p className="text-xs text-muted-foreground">The script runs with the current row's fields bound — see <code className="text-xs">client/src/pages/forms/scripts.rs</code> for the evaluation contract.</p>
          </div>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optional)" />
          <Separator />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setScript(""); setTargetColumn(""); setDescription(""); setLogicName(""); setError(""); }}>Clear</Button>
            <Button disabled={busy || !selectedTable || !targetColumn.trim() || !script.trim()} onClick={save}>{busy ? "Saving…" : "Save logic"}</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
