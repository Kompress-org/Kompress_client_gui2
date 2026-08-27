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

export default function LogicPage() {
  const ws = useWorkspace();
  const [tables, setTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState(ws.selectedTable ? `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}` : "");
  const [logicName, setLogicName] = useState("");
  const [targetColumn, setTargetColumn] = useState("");
  const [script, setScript] = useState("");
  const [description, setDescription] = useState("");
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
      const res: any = await api.postTableScript({ table_definition_id: def.id, target_column: col, script: scr, description: description.trim() });
      setOk(res.warnings ? `Logic saved as script #${res.id}. ${res.warnings}` : `Logic saved as script #${res.id}.`);
    } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Table logic</h1>
        <p className="text-sm text-muted-foreground">Create or replace a computed-column Steel script.</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {ok && <Alert><AlertDescription>{ok}</AlertDescription></Alert>}
      <Card>
        <CardHeader><CardTitle>Create table logic</CardTitle><CardDescription>Target column is validated against the table's columns before saving.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <Select value={selectedTable} onValueChange={setSelectedTable}>
            <SelectTrigger><SelectValue placeholder="Table" /></SelectTrigger>
            <SelectContent>{tables.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Logic name</Label><Input value={logicName} onChange={(e) => setLogicName(e.target.value)} placeholder="Logic name (for display)" /></div>
            <div className="space-y-2"><Label>Target column</Label><Input value={targetColumn} onChange={(e) => setTargetColumn(e.target.value)} placeholder="Target column" /></div>
          </div>
          <div className="rounded-lg border p-2">
            <Textarea value={script} onChange={(e) => setScript(e.target.value)} placeholder="(define ...)" className="min-h-[250px] font-mono text-xs border-0 focus-visible:ring-0" />
          </div>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optional)" />
          <div className="flex justify-end">
            <Button disabled={busy || !selectedTable || !targetColumn.trim() || !script.trim()} onClick={save}>{busy ? "Saving…" : "Save logic"}</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
