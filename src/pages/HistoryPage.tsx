import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { History, Search, SearchX, Clock, Eye, Database, RefreshCw } from "lucide-react";
import { archivedTargetFromHit, archivedVersionFromHit } from "@/lib/forms/historyVersionTarget";
import type { ExactRecordTarget } from "@/lib/forms/openExactRecord";

export default function HistoryPage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const profile = ws.selectedProfileForTable || ws.selectedProfile;
  const table = ws.selectedTable;
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewJson, setPreviewJson] = useState("");
  const [previewMeta, setPreviewMeta] = useState("");
  const [previewTarget, setPreviewTarget] = useState<ExactRecordTarget | null>(null);

  async function search() {
    if (!profile || !table) { setError("Choose a workspace and table first (Home → Tables → Open)."); return; }
    setBusy(true); setError("");
    try {
      const res: any = await api.searchHistory(profile, table, q.trim());
      const hits: any[] = res.hits ?? res.results ?? [];
      setRows(hits.map((h: any) => ({
        id: h.id,
        version: archivedVersionFromHit(h),
        label: h.label ?? ((h.row_display_values ?? h.rowDisplayValues ?? []).join(" · ") || `Row #${h.id}`),
        archived_at: h.archived_at ?? h.archivedAt ?? h.created_at ?? "",
        table_name: h.table_name ?? table,
        profile_name: h.profile_name ?? profile,
        raw: h,
      })));
      if (hits.length === 0) setError("");
    } catch(e:any){ setError(String(e?.message ?? e)); } finally { setBusy(false); }
  }

  async function openVersion(hit: any) {
    const target = archivedTargetFromHit(hit.raw ?? hit, profile, table);
    if (!target?.version) { setError("Missing or invalid id or version for this archived row."); return; }
    setBusy(true); setError("");
    try {
      const data: any = await api.getRecordVersion(target.profile, target.table, target.id, target.version);
      setPreviewJson(JSON.stringify(data, null, 2));
      setPreviewMeta(`Archived version ${target.version} of ${target.table} #${target.id} — ${target.profile}`);
      setPreviewTarget(target);
      setPreviewOpen(true);
      // Also navigate on demand is available via button inside dialog
    } catch(e:any){ setError(String(e?.message ?? e)); } finally { setBusy(false); }
  }

  if (!profile || !table) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><History className="h-6 w-6 text-primary" /> History</h1>
          <p className="text-sm text-muted-foreground">Archived row search and exact archived-version opening. Version scope: archived only.</p>
        </div>
        <Card className="border-dashed">
          <CardContent className="py-10 text-center space-y-2">
            <Database className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium">No table selected</p>
            <p className="text-xs text-muted-foreground">Choose a workspace on Home, then open a table on Tables. History is per table and versioned.</p>
            <Button size="sm" variant="outline" onClick={() => nav("/tables")}>Go to Tables</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><History className="h-6 w-6 text-primary" /> History</h1>
          <p className="text-sm text-muted-foreground">Archived row search and exact archived-version opening for <span className="font-medium text-foreground">{profile}/{table}</span> · version scope: archived only.</p>
        </div>
        <Badge variant="secondary" className="ml-auto">{rows.length} archived row(s)</Badge>
      </div>
      {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription></Alert>}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><Search className="h-4 w-4" /> Search archived rows</CardTitle>
          <CardDescription>Same search engine as Search, scoped to archived versions. Free-text + column constraints. Opening a version fetches that exact row_revision.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search archived… e.g. INV-001 or %status:archived" className="pl-9" onKeyDown={(e)=>e.key==="Enter" && search()} />
            </div>
            <Button onClick={search} disabled={busy}>{busy?"Searching…":"Search"}</Button>
            <Button variant="outline" disabled={busy || !q} onClick={() => { setQ(""); setRows([]); }}><RefreshCw className="h-4 w-4" /></Button>
          </div>
          <p className="text-xs text-muted-foreground flex items-center gap-1"><Clock className="h-3 w-3" /> Archived rows are immutable — opening a version shows that revision, not the latest.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
          <div>
            <CardTitle className="text-base">Results</CardTitle>
            <CardDescription>{busy ? "Searching archived rows…" : rows.length ? `${rows.length} archived row(s)` : "No archived rows yet"}</CardDescription>
          </div>
          {busy && <Badge>Working…</Badge>}
        </CardHeader>
        <CardContent>
          {busy ? (
            <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
          ) : rows.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <SearchX className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">No archived rows</p>
              <p className="text-xs text-muted-foreground">{q.trim() ? "No archived rows match this query." : "Archive a record on the Record page to see it here, then search to find it."}</p>
            </div>
          ) : (
            <div className="rounded-md border overflow-hidden">
              <ScrollArea className="max-h-[480px]">
                <Table>
                  <TableHeader className="sticky top-0 bg-card z-10">
                    <TableRow><TableHead>Label</TableHead><TableHead>Version</TableHead><TableHead>Archived</TableHead><TableHead className="w-[140px] text-right"></TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r:any,i:number)=>(
                      <TableRow key={`${r.id}:${r.version}:${i}`}>
                        <TableCell className="font-medium max-w-[320px] truncate" title={r.label}>{r.label}</TableCell>
                        <TableCell><Badge variant="outline" className="font-mono text-xs">v{r.version}</Badge></TableCell>
                        <TableCell className="text-xs text-muted-foreground truncate max-w-[180px]">{r.archived_at || "—"}</TableCell>
                        <TableCell className="text-right"><Button size="sm" variant="secondary" onClick={()=>openVersion(r)}><Eye className="mr-1 h-3 w-3" /> Open version</Button></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-3xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Archived version preview</DialogTitle>
            <DialogDescription className="whitespace-pre-wrap break-words">{previewMeta}</DialogDescription>
          </DialogHeader>
          <Separator />
          <ScrollArea className="flex-1 min-h-0">
            <pre className="rounded-lg border bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-words">{previewJson || "No content."}</pre>
          </ScrollArea>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPreviewOpen(false)}>Close</Button>
            <Button disabled={!previewTarget} onClick={() => {
              if (!previewTarget || !ws.openExactRecord(previewTarget.profile, previewTarget.table, previewTarget.id, previewTarget.version)) return;
              setPreviewOpen(false);
              nav("/record");
            }}>Go to Record</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
