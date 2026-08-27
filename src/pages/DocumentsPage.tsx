import { useState } from "react";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";

export default function DocumentsPage() {
  const ws = useWorkspace();
  const [docs, setDocs] = useState<any[]>([]);
  const [content, setContent] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const profile = ws.selectedProfileForTable || ws.selectedProfile;
    const table = ws.selectedTable;
    if (!profile || !table) { setError("Choose a table first"); return; }
    setBusy(true); setError("");
    try { const res = await api.listDocuments(profile, table); setDocs(res.documents ?? res ?? []); } catch(e:any){ setError(String(e)); } finally { setBusy(false); }
  }

  async function openDoc(id: number) {
    setBusy(true);
    try { const res = await api.getDocument(id); setContent(JSON.stringify(res, null, 2)); setSelectedId(String(id)); } catch(e:any){ setError(String(e)); } finally { setBusy(false); }
  }

  async function saveSnapshot() {
    if (!selectedId) return;
    try {
      const path = await save({ defaultPath: `document-${selectedId}.json` });
      if (path) await writeTextFile(path, content);
    } catch(e:any){ setError(String(e)); }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Documents</h1>
        <p className="text-sm text-muted-foreground">Row-document listing, exact snapshot-version opening, and file export.</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-4">
        <Card>
          <CardHeader><CardTitle>Documents</CardTitle><CardDescription>{docs.length} item(s)</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Button onClick={load} disabled={busy} size="sm">Load</Button>
            <div className="rounded-lg border divide-y max-h-[520px] overflow-auto">
              {docs.map((d:any)=>(
                <button key={d.id ?? d.document_id} onClick={()=>openDoc(Number(d.id ?? d.document_id))} className={`flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent ${String(d.id)===selectedId?"bg-accent":""}`}>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{d.label ?? `Document #${d.id}`}</div>
                    <div className="text-xs text-muted-foreground">v{d.version ?? d.row_version ?? 0} · {d.updated_at ?? ""}</div>
                  </div>
                </button>
              ))}
              {docs.length===0 && <div className="p-6 text-center text-sm text-muted-foreground">No documents. Load to fetch.</div>}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Snapshot</CardTitle><CardDescription>JSON snapshot/version. Non-overwriting file export.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Textarea value={content} onChange={(e)=>setContent(e.target.value)} placeholder="Open a document to view its snapshot…" className="min-h-[420px] font-mono text-xs" />
            <div className="flex gap-2">
              <Button disabled={!selectedId} onClick={saveSnapshot}>Save snapshot…</Button>
              <Button variant="outline" disabled={!selectedId} onClick={async()=>{ if(!selectedId) return; const path=await save({defaultPath:`document-${selectedId}.json`}); if(path) await writeTextFile(path, content); }}>Export…</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
