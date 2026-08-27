import { useState } from "react";
import { api } from "@/api/tauri";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { open } from "@tauri-apps/plugin-dialog";

export default function ImportPage() {
  const [path, setPath] = useState("");
  const [lines, setLines] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function pick() {
    const selected = await open({ filters: [{ name: "CSV", extensions: ["csv"] }] });
    if (typeof selected === "string") setPath(selected);
  }

  async function preview() {
    if (!path) return;
    setBusy(true); setError("");
    try { const res = await api.previewCsv(path); setLines(res.lines ?? []); } catch(e:any){ setError(String(e)); } finally { setBusy(false); }
  }

  async function doImport() {
    if (!path) return;
    setBusy(true); setProgress(10);
    try { await api.importCsv(path); setProgress(100); } catch(e:any){ setError(String(e)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Import CSV</h1>
        <p className="text-sm text-muted-foreground">Preview and atomically import CSV into the selected table.</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <Card>
        <CardHeader><CardTitle>Source file</CardTitle><CardDescription>Atomic import: either all rows land or none do.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input value={path} onChange={(e) => setPath(e.target.value)} placeholder="Path to CSV…" className="flex-1" />
            <Button variant="outline" onClick={pick}>Browse…</Button>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={!path || busy} onClick={preview}>Preview</Button>
            <Button disabled={!path || busy} onClick={doImport}>Import</Button>
          </div>
          {busy && <Progress value={progress} />}
          {lines.length>0 && (
            <div className="rounded-lg border max-h-[320px] overflow-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Preview (first {lines.length} lines)</TableHead></TableRow></TableHeader>
                <TableBody>{lines.map((l,i)=><TableRow key={i}><TableCell className="font-mono text-xs whitespace-pre">{l}</TableCell></TableRow>)}</TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
