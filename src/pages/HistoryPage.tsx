import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default function HistoryPage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function search() {
    const profile = ws.selectedProfileForTable || ws.selectedProfile;
    const table = ws.selectedTable;
    if (!profile || !table) { setError("Choose a table first"); return; }
    setBusy(true); setError("");
    try { const res = await api.searchHistory(profile, table, q); setRows(res.hits ?? res.results ?? []); } catch(e:any){ setError(String(e)); } finally { setBusy(false); }
  }

  async function openVersion(hit: any) {
    const id = Number(hit.id);
    const version = Number(hit.version ?? hit.row_version ?? 0);
    try {
      const data = await api.getRecordVersion(ws.selectedProfileForTable || ws.selectedProfile, ws.selectedTable, id, version);
      // store in session and navigate to record – for now just navigate
      nav("/record");
    } catch(e:any){ setError(String(e)); }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">History</h1>
        <p className="text-sm text-muted-foreground">Archived row search and exact archived-version opening.</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <Card>
        <CardHeader><CardTitle>Search archived rows</CardTitle><CardDescription>Version scope: archived only</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search archived…" className="flex-1" onKeyDown={(e)=>e.key==="Enter" && search()} />
            <Button onClick={search} disabled={busy}>{busy?"Searching…":"Search"}</Button>
          </div>
          {!ws.selectedTable && <p className="text-xs text-amber-600">Choose a table first (Home → Tables → Open).</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Results</CardTitle><CardDescription>{rows.length} archived row(s)</CardDescription></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow><TableHead>Label</TableHead><TableHead>Version</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r:any,i:number)=><TableRow key={r.id ?? i}><TableCell>{r.label ?? r.id}</TableCell><TableCell className="text-muted-foreground">{r.version ?? r.row_version ?? ""}</TableCell><TableCell className="text-right"><Button size="sm" onClick={()=>openVersion(r)}>Open version</Button></TableCell></TableRow>)}
              {rows.length===0 && <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground">No archived rows.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
