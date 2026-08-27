import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";

export default function AnalyticsPage() {
  const ws = useWorkspace();
  const [profile, setProfile] = useState(ws.selectedProfile || "");
  const [catalog, setCatalog] = useState<any[]>([]);
  const [sql, setSql] = useState("SELECT * FROM \"my_table\" LIMIT 100;");
  const [maxRows, setMaxRows] = useState("1000");
  const [columns, setColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [chartType, setChartType] = useState("table");

  async function loadCatalog() {
    if (!profile) { setError("Choose a profile"); return; }
    try { const res = await api.getAnalyticsCatalog(profile); setCatalog(res.tables ?? []); setError(""); } catch(e:any){ setError(String(e)); }
  }

  async function run() {
    if (!profile) { setError("Choose a profile"); return; }
    setBusy(true); setError("");
    try {
      const res = await api.executeQuery(profile, sql, Number(maxRows));
      const cols = (res.columns ?? []).map((c:any)=>c.name ?? c);
      setColumns(cols);
      setRows(res.rows ?? []);
      setStatus(`${res.row_count ?? res.rows?.length ?? 0} rows · ${res.elapsed_ms ?? 0} ms${res.truncated ? " · truncated":""}`);
    } catch(e:any){ setError(String(e)); } finally { setBusy(false); }
  }

  useEffect(() => { if (profile) loadCatalog(); }, [profile]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Analytics</h1>
        <p className="text-sm text-muted-foreground">Read-only analytics catalog and SELECT runner. Streaming batches, same status line as the web page.</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <div className="flex gap-2">
        <Select value={profile} onValueChange={setProfile}>
          <SelectTrigger className="max-w-xs"><SelectValue placeholder="Profile" /></SelectTrigger>
          <SelectContent>{ws.profiles.map((p)=><SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant="outline" onClick={loadCatalog}>Load catalog</Button>
        <span className="text-xs text-muted-foreground self-center">{catalog.length} table(s)</span>
      </div>

      {catalog.length>0 && (
        <Card>
          <CardHeader><CardTitle>Catalog</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {catalog.map((t:any)=><div key={t.name} className="flex gap-2 text-sm"><span className="font-medium">{t.name}</span><span className="text-muted-foreground truncate">{(t.columns ?? []).map((c:any)=>c.name).join(", ")}</span><Button size="sm" variant="ghost" className="ml-auto h-6" onClick={()=>setSql(`SELECT * FROM "${t.name}" LIMIT 100;`)}>Use</Button></div>)}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Query</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Textarea value={sql} onChange={(e)=>setSql(e.target.value)} placeholder="SELECT …" className="min-h-[120px] font-mono text-xs" />
          <div className="flex gap-2">
            <div className="space-y-1">
              <Label>Max rows</Label>
              <Input value={maxRows} onChange={(e)=>setMaxRows(e.target.value)} className="w-32" />
            </div>
            <div className="space-y-1">
              <Label>Chart</Label>
              <Select value={chartType} onValueChange={setChartType}>
                <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="table">Table</SelectItem><SelectItem value="bar">Bar</SelectItem><SelectItem value="line">Line</SelectItem><SelectItem value="pie">Pie</SelectItem><SelectItem value="scatter">Scatter</SelectItem></SelectContent>
              </Select>
            </div>
            <Button className="self-end" onClick={run} disabled={busy}>{busy?"Running…":"Run query"}</Button>
            {status && <Badge variant="secondary" className="self-end">{status}</Badge>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Results</CardTitle><CardDescription>{rows.length} row(s) · {columns.length} column(s)</CardDescription></CardHeader>
        <CardContent>
          <ScrollArea className="w-full overflow-auto">
            <Table>
              <TableHeader><TableRow>{columns.map((c)=><TableHead key={c}>{c}</TableHead>)}</TableRow></TableHeader>
              <TableBody>{rows.slice(0,500).map((r,i)=><TableRow key={i}>{r.map((cell,j)=><TableCell key={j} className="font-mono text-xs">{cell}</TableCell>)}</TableRow>)}
              {rows.length===0 && <TableRow><TableCell colSpan={columns.length || 1} className="text-center text-muted-foreground">No rows. Run a query.</TableCell></TableRow>}</TableBody>
            </Table>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
}
