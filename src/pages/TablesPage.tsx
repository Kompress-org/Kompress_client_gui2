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
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table2, Database, SearchX, RefreshCw, Eye, ExternalLink } from "lucide-react";

export default function TablesPage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<{ name: string; profile: string } | null>(null);
  const [columns, setColumns] = useState<any[]>([]);
  const [inspectBusy, setInspectBusy] = useState(false);

  async function load() {
    if (!ws.selectedProfile) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.getTableCatalog(ws.selectedProfile);
      ws.setTables(res.tables ?? res ?? []);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.selectedProfile]);

  async function inspect(table: any) {
    const name = table.name ?? table.table_name ?? table.id;
    const profile = table.profile_name ?? ws.selectedProfile;
    ws.setSelectedTable(name, profile);
    setSelected({ name, profile });
    setInspectBusy(true);
    try {
      const s = await api.getTableStructure(profile, name);
      setColumns(s.columns ?? []);
    } catch {
      setColumns([]);
    } finally {
      setInspectBusy(false);
    }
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

  const emptyProfiles = !ws.selectedProfile;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><Table2 className="h-6 w-6 text-primary" /> Tables</h1>
          <p className="text-sm text-muted-foreground">
            Browse tables in <span className="font-medium text-foreground">{ws.selectedProfile || "—"}</span>
            {filtered.length > 0 && <span className="ml-2 text-xs">· {filtered.length} table(s)</span>}
          </p>
        </div>
        <div className="ml-auto flex gap-2">
          <div className="w-48">
            <Label className="sr-only">Profile</Label>
            <Select value={ws.selectedProfile} onValueChange={(v) => ws.setSelectedProfile(v)}>
              <SelectTrigger><SelectValue placeholder="Choose profile" /></SelectTrigger>
              <SelectContent>{ws.profiles.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Button variant="outline" onClick={load} disabled={loading || emptyProfiles}>
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      {emptyProfiles && (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center space-y-2">
            <Database className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium">No workspace selected</p>
            <p className="text-xs text-muted-foreground">Choose a profile on Home, or create one in Design.</p>
            <Button size="sm" variant="outline" onClick={() => nav("/home")}>Go to Home</Button>
          </CardContent>
        </Card>
      )}

      {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription></Alert>}

      {!emptyProfiles && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 gap-2">
            <div>
              <CardTitle className="text-base">Catalog</CardTitle>
              <CardDescription>{loading ? "Loading…" : `${filtered.length} table(s)`}{q ? ` · filtered by "${q}"` : ""}</CardDescription>
            </div>
            <div className="relative max-w-xs w-full">
              <SearchX className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none hidden" />
              <Input placeholder="Filter tables…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <SearchX className="mx-auto h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-medium">No tables match</p>
                <p className="text-xs text-muted-foreground">{q ? `No table name contains "${q}".` : "This profile has no tables yet."}</p>
                {q ? <Button variant="ghost" size="sm" onClick={() => setQ("")}>Clear filter</Button> : <Button variant="outline" size="sm" onClick={() => nav("/create-table")}>Create table</Button>}
              </div>
            ) : (
              <div className="rounded-md border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow><TableHead>Table</TableHead><TableHead>Profile</TableHead><TableHead className="w-[200px] text-right">Actions</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((t: any, i: number) => {
                      const name = t.name ?? t.table_name ?? t.id ?? `table-${i}`;
                      const profile = t.profile_name ?? ws.selectedProfile;
                      const isSystem = (t.table_kind ?? t.tableKind) === "system";
                      const isGlobal = !!t.global;
                      const isSelected = selected?.name === name && selected?.profile === profile;
                      return (
                        <TableRow key={`${profile}.${name}`} className={isSelected ? "bg-muted/60" : ""}>
                          <TableCell className="font-medium">
                            <span className="flex items-center gap-2">
                              {name}
                              {isGlobal && <Badge variant="secondary" className="text-[10px]">global</Badge>}
                              {isSystem && <Badge variant="outline" className="text-[10px]">system</Badge>}
                            </span>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-xs">{profile}</TableCell>
                          <TableCell className="text-right space-x-2">
                            <Button size="sm" variant="secondary" onClick={() => inspect(t)}><Eye className="mr-1 h-3 w-3" /> Inspect</Button>
                            <Button size="sm" onClick={() => openRecord(t)}><ExternalLink className="mr-1 h-3 w-3" /> Open</Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {selected && (
              <div className="mt-4 rounded-lg border bg-muted/20 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold flex items-center gap-2"><Database className="h-4 w-4" /> {selected.name}</h3>
                  <Badge variant="secondary">{selected.profile}</Badge>
                  <Button size="sm" className="ml-auto" onClick={() => nav("/record")}>Open form</Button>
                </div>
                {inspectBusy ? (
                  <div className="space-y-2"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /></div>
                ) : columns.length > 0 ? (
                  <div className="text-xs space-y-2">
                    <div className="font-medium">Columns · {columns.length}</div>
                    <ScrollArea className="max-h-[160px]">
                      <div className="flex flex-wrap gap-1 pr-2">
                        {columns.map((c: any) => (
                          <Badge key={c.name} variant="outline" className="font-mono text-[11px]">
                            {c.name} · {c.data_type ?? c.dataType ?? "text"}
                            {c.read_only && " · read-only"}
                            {c.generated && " · generated"}
                          </Badge>
                        ))}
                      </div>
                    </ScrollArea>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No column details available.</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
