import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";

export default function SearchPage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function search() {
    const profile = ws.selectedProfileForTable || ws.selectedProfile;
    if (!profile) { setError("Choose a workspace first"); return; }
    setLoading(true); setError("");
    try {
      const res = await api.search(profile, null, q, 50, 0);
      setResults(res.hits ?? res.results ?? res ?? []);
    } catch (e: any) { setError(String(e)); } finally { setLoading(false); }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Search</h1>
        <p className="text-sm text-muted-foreground">Global search across the workspace. Related-record picker shares the same engine.</p>
      </div>

      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <Card>
        <CardHeader><CardTitle>Query</CardTitle><CardDescription>Free-text search plus column constraints on the server Tantivy index.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search all tables…" onKeyDown={(e) => e.key==="Enter" && search()} className="flex-1" />
            <Button onClick={search} disabled={loading}>{loading ? "Searching…" : "Search"}</Button>
          </div>
          {!ws.selectedProfile && <p className="text-xs text-amber-600">Choose a workspace on Home first.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Results</CardTitle><CardDescription>{results.length} hit(s)</CardDescription></CardHeader>
        <CardContent>
          {loading ? <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div> : (
            <Table>
              <TableHeader><TableRow><TableHead>Label</TableHead><TableHead>Table</TableHead><TableHead>Preview</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>
                {results.map((r: any, i: number) => (
                  <TableRow key={r.id ?? i}>
                    <TableCell className="font-medium">{r.label ?? r.id}</TableCell>
                    <TableCell className="text-muted-foreground">{r.table_name ?? r.profile_name}</TableCell>
                    <TableCell className="text-muted-foreground truncate max-w-[320px]">{r.preview ?? ""}</TableCell>
                    <TableCell className="text-right"><Button size="sm" onClick={() => { ws.setSelectedTable(r.table_name, r.profile_name); nav("/record"); }}>Open</Button></TableCell>
                  </TableRow>
                ))}
                {results.length===0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">No results. Try a broader query.</TableCell></TableRow>}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
