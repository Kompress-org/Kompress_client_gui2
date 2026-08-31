import { translate as tr, translateError } from "@/i18n";
import { useState } from "react";
import { api } from "@/api/tauri";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { open } from "@tauri-apps/plugin-dialog";
import { FileInput, Upload, Eye, CheckCircle2, AlertTriangle, FileText } from "lucide-react";
import { useAuth } from "@/stores/app";
import { unauthorizedImportTables } from "@/lib/authz";

export default function ImportPage() {
  const auth = useAuth();
  const [path, setPath] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [tableHeaders, setTableHeaders] = useState<string[]>([]);
  const [profileHeader, setProfileHeader] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [tables, setTables] = useState<string[]>([]);
  const [profile, setProfile] = useState("");
  const [lines, setLines] = useState<string[]>([]);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [imported, setImported] = useState(false);

  function clearPreview() {
    setHeaders([]);
    setTableHeaders([]);
    setProfileHeader([]);
    setRows([]);
    setTables([]);
    setProfile("");
    setLines([]);
    setImported(false);
    setResult("");
  }

  async function pick() {
    const selected = await open({ filters: [{ name: "CSV", extensions: ["csv"] }] });
    if (typeof selected === "string") { setPath(selected); clearPreview(); setError(""); }
  }

  async function preview() {
    if (!path.trim()) { setError(tr("msg-choose-a-csv-file-first")); return; }
    setBusy(true);
    setError("");
    setResult("");
    try {
      const res: any = await api.previewCsv(path.trim());
      setHeaders(res.headers ?? res.columns ?? []);
      setTableHeaders(res.table_headers ?? res.tableHeaders ?? []);
      setProfileHeader(res.profile_header ?? res.profileHeader ?? []);
      setRows(res.rows ?? []);
      setTables((res.tables?.length ? res.tables : [...new Set((res.table_headers ?? res.tableHeaders ?? []).filter(Boolean))]) ?? []);
      setProfile(res.profile ?? "");
      setLines(res.lines ?? []);
      if ((res.rows ?? []).length === 0) setError(tr("msg-preview-is-empty-check-the-csv-and-its-header-rows"));
    } catch (e: any) {
      setError(translateError(e));
      clearPreview();
    } finally {
      setBusy(false);
    }
  }

  async function doImport() {
    if (!path.trim()) { setError(tr("msg-choose-a-csv-file-first")); return; }
    if (!hasPreview || !profile || tables.length === 0) { setError(tr("import-preview-targets-required")); return; }
    const unauthorized = unauthorizedImportTables(auth.permissions, profile, tables);
    if (unauthorized.length > 0) { setError(tr("import-permission-required", { tables: unauthorized.join(", ") })); return; }
    setBusy(true);
    setError("");
    setResult("");
    try {
      const res: any = await api.importCsv(path.trim());
      const msg = tr("import-completed-summary", { rows: res.rows_imported ?? res.inserted_rows ?? "?", profile: res.profile ?? profile, tables: res.tables?.length ? ` / ${res.tables.join(", ")}` : "" });
      setResult(msg);
      setImported(true);
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  const hasPreview = headers.length > 0 || rows.length > 0;
  const unauthorizedTables = profile ? unauthorizedImportTables(auth.permissions, profile, tables) : [];
  const importBlockedReason = !hasPreview || !profile || tables.length === 0
    ? tr("import-preview-targets-required")
    : unauthorizedTables.length > 0
      ? tr("import-permission-required", { tables: unauthorizedTables.join(", ") })
      : "";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><FileInput className="h-6 w-6 text-primary" />{tr("import-title")}</h1>
        <p className="text-sm text-muted-foreground">{tr("gui-preview-and-atomically-import-csv-into-the-selected-tab")}</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{error}</AlertDescription></Alert>}
      {result && <Alert><AlertDescription className="flex min-w-0 gap-2 whitespace-pre-wrap [overflow-wrap:anywhere]"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" /><span className="min-w-0 [overflow-wrap:anywhere]">{result}</span></AlertDescription></Alert>}
      {imported && <Alert><AlertDescription>{tr("gui-import-completed-atomically-re-preview-or-choose-anothe")}</AlertDescription></Alert>}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><FileText className="h-4 w-4" />{tr("gui-source-file")}</CardTitle>
          <CardDescription>{tr("gui-atomic-import-either-all-rows-land-or-none-do-the-file-")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <Label>{tr("gui-csv-path")}</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input value={path} onChange={(e) => { setPath(e.target.value); clearPreview(); }} placeholder={tr("gui-path-to-csv-e-g-tmp-export-csv")} className="min-w-0 flex-1 font-mono text-xs" />
              <Button variant="outline" onClick={pick} className="w-full sm:w-auto"><Upload className="mr-2 h-4 w-4" />{tr("gui-browse")}</Button>
            </div>
          </div>

          {(profileHeader.length > 0 || tableHeaders.length > 0 || headers.length > 0) && (
            <div className="flex flex-wrap gap-2 text-xs">
              {profileHeader.length > 0 && <Badge variant="secondary" className="max-w-full whitespace-normal break-all">{tr("grants-profile-prefix")}{profileHeader.join(" · ")}</Badge>}
              {tableHeaders.length > 0 && <Badge variant="outline" className="max-w-full whitespace-normal break-all">{tr("msg-tables-2")}{tableHeaders.join(" · ")}</Badge>}
              {tables.length > 0 && <Badge variant="outline" className="max-w-full whitespace-normal break-all">{tables.length} {tr("msg-table-s-detected")}{profile ? tr("dynamic-profile", { profile: profile }) : ""}</Badge>}
              {headers.length > 0 && <Badge variant="secondary">{headers.length} {tr("msg-columns")}</Badge>}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={!path.trim() || busy} onClick={preview}><Eye className="mr-2 h-4 w-4" /> {busy ? tr("msg-working") : tr("msg-preview")}</Button>
            <Button disabled={!path.trim() || busy || !!importBlockedReason} title={importBlockedReason || undefined} onClick={doImport}><Upload className="mr-2 h-4 w-4" /> {busy ? tr("msg-importing") : tr("msg-import-atomically")}</Button>
          </div>

          {hasPreview && importBlockedReason && <p className="flex gap-2 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle className="h-4 w-4 shrink-0" />{importBlockedReason}</p>}

          {hasPreview && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                {tr("gui-preview")}<Badge variant="secondary">{rows.length} {tr("msg-row-s-shown")}</Badge>
                <span className="text-muted-foreground">{tr("msg-first")}{Math.min(rows.length, 10)} {tr("msg-data-rows")}</span>
              </div>

              {profileHeader.length > 0 && (
                <div className="break-all rounded-md border bg-muted/20 px-3 py-2 font-mono text-xs">
                  <span className="text-muted-foreground">{tr("gui-profile-header")}</span> {profileHeader.join(" , ")}
                </div>
              )}
              {tableHeaders.length > 0 && (
                <div className="break-all rounded-md border bg-muted/20 px-3 py-2 font-mono text-xs">
                  <span className="text-muted-foreground">{tr("gui-table-header")}</span> {tableHeaders.join(" , ")}
                </div>
              )}

              <div className="max-h-[380px] min-w-0 max-w-full overflow-x-hidden overflow-y-auto rounded-lg border">
                  <Table>
                    <TableHeader className="sticky top-0 bg-card z-10">
                      <TableRow>
                        {headers.map((h, idx) => {
                          const th = tableHeaders[idx] ?? "";
                          return (
                            <TableHead key={idx} className="font-mono text-xs whitespace-nowrap">
                              {th ? <><span className="text-muted-foreground">{th}.</span>{h}</> : h}
                            </TableHead>
                          );
                        })}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((row, i) => (
                        <TableRow key={i}>
                          {headers.map((_, j) => (
                            <TableCell key={j} className="font-mono text-xs max-w-[180px] truncate" title={row[j] ?? ""}>
                              {row[j] ?? ""}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                      {rows.length === 0 && (
                        <TableRow><TableCell colSpan={headers.length || 1} className="text-center text-muted-foreground py-8">{tr("gui-no-data-rows-in-preview")}</TableCell></TableRow>
                      )}
                    </TableBody>
                  </Table>
              </div>

              {lines.length > 0 && (
                <Collapsible className="text-xs">
                  <CollapsibleTrigger asChild><Button type="button" variant="link" size="xs" className="h-auto p-0 text-muted-foreground">{tr("msg-raw-preview-lines")}{lines.length})</Button></CollapsibleTrigger>
                  <CollapsibleContent><ScrollArea className="mt-2 max-h-[200px] rounded border bg-muted p-2">
                    <pre className="font-mono text-[11px] whitespace-pre-wrap break-all">{lines.join("\n")}</pre>
                  </ScrollArea></CollapsibleContent>
                </Collapsible>
              )}
            </div>
          )}

          {!hasPreview && !busy && path && (
            <p className="text-xs text-muted-foreground flex gap-2"><AlertTriangle className="h-4 w-4 shrink-0" />{tr("gui-no-preview-yet-click-preview-to-validate-headers-and-se")}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
