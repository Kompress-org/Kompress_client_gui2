import { useState } from "react";
import { api } from "@/api/tauri";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { open } from "@tauri-apps/plugin-dialog";

export default function ExportPage() {
  const [profileName, setProfileName] = useState("");
  const [tableName, setTableName] = useState("");
  const [directory, setDirectory] = useState("");
  const [filename, setFilename] = useState("export.csv");
  const [includeSystem, setIncludeSystem] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  async function pickDir() {
    const sel = await open({ directory: true });
    if (typeof sel === "string") setDirectory(sel);
  }

  async function preview() {
    if (!profileName.trim() || !tableName.trim()) { setError("Profile and table are required for preview"); return; }
    setBusy(true); setError(""); setSuccess("");
    try { const res = await api.previewExport(profileName.trim(), tableName.trim(), includeSystem); setLines(res.lines ?? []); } catch(e:any){ setError(String(e)); } finally { setBusy(false); }
  }

  async function doExport() {
    if (!profileName.trim() || !tableName.trim()) { setError("Profile and table are required for export"); return; }
    if (!directory) { setError("Choose a directory"); return; }
    setBusy(true); setError(""); setSuccess("");
    try { const res = await api.exportCsv(profileName.trim(), tableName.trim(), directory, filename, includeSystem); setSuccess(res.message ?? `Exported to ${res.path}`); setError(""); } catch(e:any){ setError(String(e)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Export CSV</h1>
        <p className="text-sm text-muted-foreground">Preview and safely export the table to a CSV file.</p>
      </div>
      {error && <Alert variant={error.includes("Choose")?"default":"destructive"}><AlertDescription>{error}</AlertDescription></Alert>}
      {success && <Alert><AlertDescription>{success}</AlertDescription></Alert>}
      <Card>
        <CardHeader><CardTitle>Source</CardTitle><CardDescription>Profile and table (comma-separated for multi-table export).</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label>Profile</Label>
              <Input value={profileName} onChange={(e) => setProfileName(e.target.value)} placeholder="e.g. default" />
            </div>
            <div className="space-y-1">
              <Label>Table(s)</Label>
              <Input value={tableName} onChange={(e) => setTableName(e.target.value)} placeholder="e.g. invoices or a,b" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={includeSystem} onCheckedChange={(v) => setIncludeSystem(!!v)} /> Include system columns
          </label>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={busy} onClick={preview}>Preview</Button>
          </div>
          {lines.length>0 && (
            <div className="rounded-lg border max-h-[320px] overflow-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Preview</TableHead></TableRow></TableHeader>
                <TableBody>{lines.map((l,i)=><TableRow key={i}><TableCell className="font-mono text-xs whitespace-pre">{l}</TableCell></TableRow>)}</TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Destination</CardTitle><CardDescription>Non-overwriting safe export (create_new guard, portable filename).</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input value={directory} onChange={(e) => setDirectory(e.target.value)} placeholder="Export directory…" className="flex-1" />
            <Button variant="outline" onClick={pickDir}>Browse…</Button>
          </div>
          <div className="flex gap-2">
            <Input value={filename} onChange={(e) => setFilename(e.target.value)} placeholder="export.csv" className="flex-1" />
            <Button disabled={busy} onClick={doExport}>Export</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
