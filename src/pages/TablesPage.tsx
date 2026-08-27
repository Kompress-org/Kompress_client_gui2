import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";

export default function TablesPage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<{ name: string; profile: string } | null>(null);
  const [columns, setColumns] = useState<any[]>([]);

  async function load() {
    if (!ws.selectedProfile) return;
    setLoading(true); setError("");
    try {
      const res = await api.getTableCatalog(ws.selectedProfile);
      ws.setTables(res.tables ?? res ?? []);
      if (res.tables?.[0] && !selected) {
        const t = res.tables[0];
        // prefetch columns for first table
      }
    } catch (e: any) { setError(String(e)); } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, [ws.selectedProfile]);

  async function inspect(table: any) {
    const name = table.name ?? table.table_name ?? table.id;
    const profile = table.profile_name ?? ws.selectedProfile;
    ws.setSelectedTable(name, profile);
    try {
      const s = await api.getTableStructure(profile, name);
      setColumns(s.columns ?? []);
    } catch {}
    // stay on page and show detail panel
    setSelected({ name, profile });
  }

  function openRecord(table: any) {
    const name = table.name ?? table.table_name ?? table.id;
    const profile = table.profile_name ?? ws.selectedProfile;
    ws.setSelectedTable(name, profile);
    nav("/record");
  }

  const filtered = (ws.tables as any[]).filter((t) => {
    const name = (t.name ?? t.table_name ?? "").toLowerCase();
    return !q || name.includes(q.toLowerCase());
  });

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Tables</h1>
          <p className="text-sm text-muted-foreground">Browse tables in <span className="font-medium">{ws.selectedProfile || "—"}</span></p>
        </div>
        <div className="ml-auto flex gap-2">
          <div className="w-48">
            <Label className="sr-only">Profile</Label>
            <Select value={ws.selectedProfile} onValueChange={(v) => ws.setSelectedProfile(v)}>
              <SelectTrigger><SelectValue placeholder="Profile" /></SelectTrigger>
              <SelectContent>{ws.profiles.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Button variant="outline" onClick={load} disabled={loading}>Refresh</Button>
        </div>
      </div>

      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Catalog</CardTitle>
            <CardDescription>{filtered.length} table(s)</CardDescription>
          </div>
          <Input placeholder="Filter tables…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        </CardHeader>
        <CardContent>
          {loading ? <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div> : (
            <Table>
              <TableHeader>
                <TableRow><TableHead>Table</TableHead><TableHead>Profile</TableHead><TableHead></TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((t: any, i: number) => {
                  const name = t.name ?? t.table_name ?? t.id ?? `table-${i}`;
                  const profile = t.profile_name ?? ws.selectedProfile;
                  return (
                    <TableRow key={`${profile}.${name}`} className={selected?.name === name ? "bg-muted/60" : ""}>
                      <TableCell className="font-medium">{name}</TableCell>
                      <TableCell className="text-muted-foreground">{profile}</TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button size="sm" variant="secondary" onClick={() => inspect(t)}>Inspect</Button>
                        <Button size="sm" onClick={() => openRecord(t)}>Open</Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {filtered.length === 0 && <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground">No tables match.</TableCell></TableRow>}
              </TableBody>
            </Table>
          )}

          {selected && (
            <div className="mt-4 rounded-lg border p-4 space-y-2">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold">{selected.name}</h3>
                <Badge variant="secondary">{selected.profile}</Badge>
                <Button size="sm" className="ml-auto" onClick={() => nav("/record")}>Open form</Button>
              </div>
              {columns.length > 0 && (
                <div className="text-xs">
                  <div className="font-medium mb-1">Columns</div>
                  <div className="flex flex-wrap gap-1">
                    {columns.map((c: any) => <Badge key={c.name} variant="outline">{c.name} · {c.data_type}</Badge>)}
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
