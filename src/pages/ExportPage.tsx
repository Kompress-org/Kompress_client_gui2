import { translate as tr } from "@/i18n";
import { useState } from "react";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { open } from "@tauri-apps/plugin-dialog";
import { FileOutput, Download, Eye, ShieldCheck } from "lucide-react";

export default function ExportPage() {
  const ws = useWorkspace();
  const defaultProfile = ws.selectedProfileForTable || ws.selectedProfile || "";
  const defaultTable = ws.selectedTable || "";
  const [profileName, setProfileName] = useState(defaultProfile);
  const [tableName, setTableName] = useState(defaultTable);
  const [directory, setDirectory] = useState("");
  const [filename, setFilename] = useState("export.csv");
  const [includeSystem, setIncludeSystem] = useState(false);
  const [previewHeaders, setPreviewHeaders] = useState<string[]>([]);
  const [previewTableHeaders, setPreviewTableHeaders] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [previewTotalRows, setPreviewTotalRows] = useState<number | null>(null);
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
    try {
      const res: any = await api.previewExport(profileName.trim(), tableName.trim(), includeSystem);
      setPreviewHeaders(res.headers ?? res.columns ?? []);
      setPreviewTableHeaders(res.table_headers ?? res.tableHeaders ?? []);
      setPreviewRows(res.rows ?? []);
      setPreviewTotalRows(res.total_rows ?? res.totalRows ?? null);
      setLines(res.lines ?? []);
      if ((res.rows ?? []).length === 0) setSuccess("Preview is empty — table has no rows.");
      else setSuccess("");
    } catch (e: any) {
      setError(String(e?.message ?? e));
      setPreviewHeaders([]);
      setPreviewRows([]);
    } finally { setBusy(false); }
  }

  async function doExport() {
    if (!profileName.trim() || !tableName.trim()) { setError("Profile and table are required for export"); return; }
    if (!directory.trim()) { setError("Choose a directory"); return; }
    if (!filename.trim()) { setError("Filename is required"); return; }
    setBusy(true); setError(""); setSuccess("");
    try {
      const res: any = await api.exportCsv(profileName.trim(), tableName.trim(), directory.trim(), filename.trim(), includeSystem);
      setSuccess(res.message ?? `Exported to ${res.path}`);
      setError("");
    } catch (e: any) { setError(String(e?.message ?? e)); } finally { setBusy(false); }
  }

  const hasPreview = previewHeaders.length > 0 || previewRows.length > 0;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><FileOutput className="h-6 w-6 text-primary" />{tr("export-title")}</h1>
        <p className="text-sm text-muted-foreground">Preview and safely export the table to a CSV file. Non-overwriting safe export (create_new guard, portable filename). Mirrors the web export — same column set and write_csv_record quoting.</p>
      </div>
      {error && <Alert variant={error.includes("Choose") || error.includes("required") ? "default" : "destructive"}><AlertDescription className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{error}</AlertDescription></Alert>}
      {success && <Alert><AlertDescription className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{success}</AlertDescription></Alert>}

      <Card>
        <CardHeader>
          <CardTitle>{tr("builder-preview-th-source")}</CardTitle>
          <CardDescription>Profile and table (comma-separated for multi-table export). Defaults to the selected workspace table.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>{tr("analytics-profile")}</Label>
              <Select value={profileName} onValueChange={setProfileName}>
                <SelectTrigger className="w-full min-w-0"><SelectValue placeholder={tr("analytics-profile")} /></SelectTrigger>
                <SelectContent>{ws.profiles.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
              </Select>
              <Input value={profileName} onChange={(e) => setProfileName(e.target.value)} placeholder="e.g. default" className="mt-1 font-mono text-xs" />
            </div>
            <div className="space-y-1">
              <Label>Table(s)</Label>
              <Input value={tableName} onChange={(e) => setTableName(e.target.value)} placeholder="e.g. invoices or a,b" className="font-mono text-xs" />
              <p className="text-xs text-muted-foreground">Comma-separated for multi-table export — table header row is written first, like the import expects.</p>
            </div>
          </div>
          <Label className="flex items-center gap-2 text-sm">
            <Checkbox checked={includeSystem} onCheckedChange={(v) => setIncludeSystem(!!v)} /> Include system columns (id, deleted, row_revision)
          </Label>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={preview}><Eye className="mr-2 h-4 w-4" />Preview</Button>
            {hasPreview && previewTotalRows !== null && <Badge variant="secondary" className="self-center">{previewTotalRows} total row(s)</Badge>}
          </div>

          {hasPreview && (
            <div className="space-y-2">
              {previewTableHeaders.length > 0 && (
                <div className="break-all rounded-md border bg-muted/20 px-3 py-2 font-mono text-xs">
                  <span className="text-muted-foreground">Table header:</span> {previewTableHeaders.join(" , ")}
                </div>
              )}
              <div className="max-h-[380px] min-w-0 max-w-full overflow-x-hidden overflow-y-auto rounded-lg border">
                  <Table>
                    <TableHeader className="sticky top-0 bg-card z-10">
                      <TableRow>
                        {previewHeaders.map((h, idx) => {
                          const th = previewTableHeaders[idx] ?? "";
                          return (
                            <TableHead key={idx} className="font-mono text-xs whitespace-nowrap">
                              {th ? <><span className="text-muted-foreground">{th}.</span>{h}</> : h}
                            </TableHead>
                          );
                        })}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {previewRows.map((row, i) => (
                        <TableRow key={i}>
                          {previewHeaders.map((_, j) => (
                            <TableCell key={j} className="font-mono text-xs max-w-[160px] truncate" title={row[j] ?? ""}>{row[j] ?? ""}</TableCell>
                          ))}
                        </TableRow>
                      ))}
                      {previewRows.length === 0 && (
                        <TableRow><TableCell colSpan={previewHeaders.length || 1} className="text-center text-muted-foreground py-8">No rows in this table.</TableCell></TableRow>
                      )}
                    </TableBody>
                  </Table>
              </div>
              {lines.length > 0 && (
                <Collapsible className="text-xs">
                  <CollapsibleTrigger asChild><Button type="button" variant="link" size="xs" className="h-auto p-0 text-muted-foreground">Raw preview lines ({lines.length})</Button></CollapsibleTrigger>
                  <CollapsibleContent><ScrollArea className="mt-2 max-h-[200px] rounded border bg-muted p-2">
                    <pre className="font-mono text-[11px] whitespace-pre-wrap break-all">{lines.join("\n")}</pre>
                  </ScrollArea></CollapsibleContent>
                </Collapsible>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" />Destination</CardTitle>
          <CardDescription>Non-overwriting safe export — create_new guard and portable filename check. Existing file is never overwritten.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <Label>Directory</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input value={directory} onChange={(e) => setDirectory(e.target.value)} placeholder="Export directory… (empty = Downloads/komp_ac_exports)" className="min-w-0 flex-1 font-mono text-xs" />
              <Button variant="outline" onClick={pickDir} className="w-full sm:w-auto">Browse…</Button>
            </div>
          </div>
          <div className="space-y-1">
            <Label>Filename</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input value={filename} onChange={(e) => setFilename(e.target.value)} placeholder="export.csv" className="min-w-0 flex-1 font-mono text-xs" />
              <Button disabled={busy} onClick={doExport} className="w-full sm:w-auto"><Download className="mr-2 h-4 w-4" />{tr("nav-export")}</Button>
            </div>
            <p className="text-xs text-muted-foreground">Portable filename only — no path separators. Server streams rows with write_csv_record quoting.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
