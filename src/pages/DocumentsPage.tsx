import { translate as tr } from "@/i18n";
import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { Files, FileText, Download, Eye, RefreshCw, SearchX, Database } from "lucide-react";

export default function DocumentsPage() {
  const ws = useWorkspace();
  const profile = ws.selectedProfileForTable || ws.selectedProfile;
  const table = ws.selectedTable;
  const [docs, setDocs] = useState<any[]>([]);
  const [filter, setFilter] = useState("");
  const [content, setContent] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);

  async function load() {
    if (!profile || !table) { setError(tr("msg-choose-a-workspace-and-table-first-home-tables-open")); return; }
    setBusy(true); setError("");
    try { const res = await api.listDocuments(profile, table); setDocs(res.documents ?? res ?? []); } catch(e:any){ setError(String(e?.message ?? e)); } finally { setBusy(false); }
  }

  useEffect(() => {
    if (profile && table) load();
    else setDocs([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, table]);

  const filtered = docs.filter((d: any) => {
    if (!filter.trim()) return true;
    const q = filter.toLowerCase();
    return String(d.label ?? d.id ?? "").toLowerCase().includes(q) || String(d.id).includes(q);
  });

  async function openDoc(id: number, version?: number) {
    setOpening(true); setError("");
    try {
      const res = version != null ? await api.getDocumentVersion(id, version) : await api.getDocument(id);
      setContent(JSON.stringify(res, null, 2)); setSelectedId(String(id)); setSelectedVersion(version ?? null);
    } catch(e:any){ setError(String(e?.message ?? e)); } finally { setOpening(false); }
  }

  async function saveSnapshot() {
    if (!selectedId) return;
    try {
      const path = await save({ defaultPath: `document-${selectedId}${selectedVersion != null ? `-v${selectedVersion}` : ""}.json` });
      if (path) await writeTextFile(path, content);
    } catch(e:any){ setError(String(e?.message ?? e)); }
  }

  if (!profile || !table) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><Files className="h-6 w-6 text-primary" />{tr("nav-documents")}</h1>
          <p className="text-sm text-muted-foreground">{tr("gui-row-document-listing-exact-snapshot-version-opening-and")}</p>
        </div>
        <Card className="border-dashed">
          <CardContent className="py-10 text-center space-y-2">
            <Database className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium">{tr("gui-no-table-selected")}</p>
            <p className="text-xs text-muted-foreground">{tr("gui-choose-a-workspace-on-home-then-open-a-table-on-tables--2")}</p>
            <Button size="sm" variant="outline" onClick={() => window.location.hash = "#/tables"}>{tr("gui-go-to-tables")}</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-w-0 max-w-full space-y-4 overflow-x-hidden">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><Files className="h-6 w-6 text-primary" />{tr("nav-documents")}</h1>
          <p className="text-sm text-muted-foreground">{tr("gui-row-document-listing-exact-snapshot-version-opening-and-2")}<span className="font-medium text-foreground">{profile}/{table}</span></p>
        </div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={busy}><RefreshCw className={`mr-2 h-4 w-4 ${busy ? "animate-spin" : ""}`} />{tr("gui-refresh")}</Button>
        </div>
      </div>
      {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription></Alert>}
      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)]">
        <Card className="flex min-w-0 flex-col">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <CardTitle className="text-base">{tr("nav-documents")}</CardTitle>
              <Badge variant="secondary" className="ml-auto">{filtered.length} / {docs.length} {tr("msg-item-s")}</Badge>
            </div>
            <CardDescription>{tr("gui-snapshot-versions-are-immutable-opening-a-version-fetch")}</CardDescription>
            <div className="pt-2">
              <Label className="sr-only">{tr("gui-filter")}</Label>
              <Input placeholder={tr("gui-filter-by-label-or-id")} value={filter} onChange={(e) => setFilter(e.target.value)} className="h-8" />
            </div>
          </CardHeader>
          <CardContent className="space-y-3 flex-1 flex flex-col min-h-0">
            <div className="flex gap-2">
              <Button onClick={load} disabled={busy} size="sm" className="w-full"><RefreshCw className={`mr-2 h-4 w-4 ${busy ? "animate-spin" : ""}`} /> {busy ? tr("msg-loading") : tr("msg-load-documents")}</Button>
            </div>
            <Separator />
            {busy ? (
              <div className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
            ) : (
              <ScrollArea className="max-h-[min(32rem,55vh)] min-h-0 flex-1">
                <div className="min-w-0 divide-y rounded-lg border">
                  {filtered.map((d:any)=>{
                    const id = String(d.id ?? d.document_id ?? "");
                    const isSelected = id === selectedId;
                    return (
                      <Button type="button" variant="ghost" key={id || d.label} onClick={()=>openDoc(Number(d.id ?? d.document_id), d.version != null ? Number(d.version ?? d.row_version) : undefined)} className={`h-auto min-w-0 w-full justify-start rounded-none px-3 py-2.5 text-left ${isSelected?"bg-accent":""}`}>
                        <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate">{d.label ?? tr("dynamic-document-id", { id: d.id })}</div>
                          <div className="flex min-w-0 flex-wrap gap-x-2 whitespace-normal break-all [overflow-wrap:anywhere] text-xs text-muted-foreground">{tr("msg-v")}{d.version ?? d.row_version ?? 0} · {d.updated_at ?? d.created_at ?? ""} {d.table_name ? tr("dynamic-table-name", { table_name: d.table_name }) : ""}</div>
                        </div>
                        <Eye className="h-3 w-3 text-muted-foreground shrink-0" />
                      </Button>
                    );
                  })}
                  {filtered.length===0 && <div className="p-8 text-center space-y-2"><SearchX className="mx-auto h-6 w-6 text-muted-foreground" /><p className="text-sm text-muted-foreground">{docs.length===0 ? tr("msg-no-documents-load-to-fetch") : tr("msg-no-documents-match-the-filter")}</p>{filter && <Button variant="ghost" size="sm" onClick={() => setFilter("")}>{tr("gui-clear-filter")}</Button>}</div>}
                </div>
              </ScrollArea>
            )}
          </CardContent>
        </Card>
        <Card className="flex min-w-0 flex-col">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <CardTitle className="text-base">{tr("msg-snapshot")}{selectedId ? tr("dynamic-selectedid-value2", { selectedId: selectedId, value2: selectedVersion != null ? ` v${selectedVersion}` : "" }) : ""}</CardTitle>
              {selectedId && <Badge variant="outline" className="ml-auto font-mono text-xs">{tr("gui-json")}</Badge>}
            </div>
            <CardDescription>{tr("gui-exact-snapshot-version-json-non-overwriting-file-export")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 flex-1 flex flex-col min-h-0">
            {opening ? <Skeleton className="h-[420px] w-full" /> : (
              <Textarea value={content} onChange={(e)=>setContent(e.target.value)} placeholder={tr("gui-open-a-document-to-view-its-exact-snapshot-versioned-ro")} className="h-[clamp(20rem,52vh,36rem)] min-h-0 max-w-full flex-none resize-y overflow-auto whitespace-pre font-mono text-xs" />
            )}
            <div className="flex flex-wrap gap-2">
              <Button disabled={!selectedId} onClick={saveSnapshot}><Download className="mr-2 h-4 w-4" />{tr("gui-save-snapshot")}</Button>
              <Button variant="outline" disabled={!selectedId} onClick={async()=>{ if(!selectedId) return; const path=await save({defaultPath:`document-${selectedId}.json`}); if(path) await writeTextFile(path, content); }}><Download className="mr-2 h-4 w-4" />{tr("gui-export")}</Button>
              <span className="text-xs text-muted-foreground self-center ml-auto">{content ? tr("dynamic-length-chars", { length: content.length }) : ""}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
