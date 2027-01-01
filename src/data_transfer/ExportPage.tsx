import { PageLayout } from "@/shared/layout/PageLayout";
import { translate as tr, translateError } from "@/i18n";
import { useState } from "react";
import { dataTransferApi } from "@/data_transfer/api";
import { profilesInScope } from "@/workspace/profile_switch/activeProfile";
import { useWorkspace } from "@/workspace/store";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Checkbox } from "@/shared/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { ScrollArea } from "@/shared/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { open } from "@tauri-apps/plugin-dialog";
import { FileOutput, Download, Eye, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/shared/layout/PageHeader";
import { Hint } from "@/shared/ui/hint";

/** Starts over with each profile, so nothing chosen in the old one is exported from the new one. */
export default function ExportPage() {
  const profile = useWorkspace((state) => state.selectedProfile);
  return <ExportForm key={profile} />;
}

function ExportForm() {
  const ws = useWorkspace();
  const profiles = profilesInScope(ws.selectedProfile);
  const defaultProfile = ws.selectedProfileForTable || profiles[0];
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
  const [csv, setCsv] = useState("");
  const [feedback, setFeedback] = useState<{ action: "preview" | "export"; tone: "error" | "success"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function pickDir() {
    const sel = await open({ directory: true });
    if (typeof sel === "string") setDirectory(sel);
  }

  async function preview() {
    if (!profileName.trim() || !tableName.trim()) {
      setFeedback({ action: "preview", tone: "error", message: tr("msg-profile-and-table-are-required-for-preview") });
      return;
    }
    setBusy(true);
    try {
      const res: any = await dataTransferApi.previewExport(profileName.trim(), tableName.trim(), includeSystem);
      setPreviewHeaders(res.headers ?? res.columns ?? []);
      setPreviewTableHeaders(res.table_headers ?? res.tableHeaders ?? []);
      setPreviewRows(res.rows ?? []);
      setPreviewTotalRows(res.total_rows ?? res.totalRows ?? null);
      setCsv(res.csv ?? "");
      setFeedback((res.rows ?? []).length === 0
        ? { action: "preview", tone: "success", message: tr("msg-preview-is-empty-table-has-no-rows") }
        : null);
    } catch (e: any) {
      setFeedback({ action: "preview", tone: "error", message: translateError(e) });
      setPreviewHeaders([]);
      setPreviewRows([]);
    } finally { setBusy(false); }
  }

  async function doExport() {
    const fail = (message: string) => setFeedback({ action: "export", tone: "error", message });
    if (!profileName.trim() || !tableName.trim()) { fail(tr("msg-profile-and-table-are-required-for-export")); return; }
    if (!directory.trim()) { fail(tr("msg-choose-a-directory")); return; }
    if (!filename.trim()) { fail(tr("msg-filename-is-required")); return; }
    setBusy(true);
    try {
      const res: any = await dataTransferApi.exportCsv(profileName.trim(), tableName.trim(), directory.trim(), filename.trim(), includeSystem);
      setFeedback({ action: "export", tone: "success", message: tr("ui-exported-to-path", { path: res.path }) });
    } catch (e: any) { fail(translateError(e)); } finally { setBusy(false); }
  }

  const alert = feedback && (
    <FeedbackAlert tone={feedback.tone} className={busy ? "invisible" : undefined}>{feedback.message}</FeedbackAlert>
  );
  const hasPreview = previewHeaders.length > 0 || previewRows.length > 0;

  return (
    <PageLayout>
      <PageHeader
        icon={<FileOutput className="h-6 w-6 text-primary-text" />}
        title={tr("export-title")}
        hint="gui-preview-and-safely-export-the-table-to-a-csv-file-non-o"
      />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">{tr("builder-preview-th-source")}<Hint id="gui-profile-and-table-comma-separated-for-multi-table-expor" /></CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="layout-fields grid gap-2">
            <div className="space-y-1">
              <Label>{tr("analytics-profile")}</Label>
              <Select value={profileName} onValueChange={setProfileName}>
                <SelectTrigger className="w-full min-w-0">
                  <SelectValue placeholder={tr("analytics-profile")} />
                </SelectTrigger>
                <SelectContent>
                  {profiles.map((p) => (
                    <SelectItem key={p} value={p}>{p === "global" ? tr("admin-global-label") : p}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="flex items-center gap-1.5">{tr("gui-table-s")}<Hint id="gui-comma-separated-for-multi-table-export-table-header-row" /></Label>
              <Input
                value={tableName}
                onChange={(e) => setTableName(e.target.value)}
                placeholder={tr("gui-e-g-invoices-or-a-b")}
                className="font-mono text-xs"
              />
            </div>
          </div>
          <Label className="flex items-center gap-2 text-sm">
            <Checkbox checked={includeSystem} onCheckedChange={(v) => setIncludeSystem(!!v)} />
            {" "}
            {tr("msg-include-system-columns-id-deleted-row-revision")}
          </Label>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={preview}>
              <Eye />
              {tr("gui-preview")}
            </Button>
            {hasPreview && previewTotalRows !== null && (
              <Badge variant="secondary" className="self-center">
                {previewTotalRows}
                {" "}
                {tr("msg-total-row-s")}
              </Badge>
            )}
          </div>

          {feedback?.action === "preview" && alert}
          {hasPreview && (
            <div className="space-y-2">
              {previewTableHeaders.length > 0 && (
                <div className="break-all rounded-md border bg-muted px-3 py-2 font-mono text-xs">
                  <span className="text-muted-foreground">{tr("gui-table-header")}</span>
                  {" "}
                  {previewTableHeaders.join(" , ")}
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
                            {th ? (
                              <>
                                <span className="text-muted-foreground">{th}.</span>
                                {h}
                              </>
                            ) : h}
                          </TableHead>
                        );
                      })}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {previewRows.map((row, i) => (
                      <TableRow key={i}>
                        {previewHeaders.map((_, j) => (
                          <TableCell
                            key={j}
                            className="font-mono text-xs max-w-[160px] truncate"
                            title={row[j] ?? ""}
                          >
                            {row[j] ?? ""}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                    {previewRows.length === 0 && (
                      <TableRow>
                        <TableCell
                          colSpan={previewHeaders.length || 1}
                          className="text-center text-muted-foreground py-8"
                        >
                          {tr("gui-no-rows-in-this-table")}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              {csv && (
                <Collapsible className="text-xs">
                  <CollapsibleTrigger asChild>
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      className="h-auto p-0 text-muted-foreground"
                    >
                      {tr("msg-raw-preview-lines")}
                      {previewRows.length + (previewTableHeaders.length ? 2 : 1)}
                      )
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <ScrollArea className="mt-2 max-h-[200px] rounded border bg-muted p-2">
                      <pre className="font-mono text-xs whitespace-pre-wrap break-all">
                        {csv}
                      </pre>
                    </ScrollArea>
                  </CollapsibleContent>
                </Collapsible>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" />
            {tr("gui-destination")}
            <Hint id="gui-non-overwriting-safe-export-create-new-guard-and-portab" />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <Label>{tr("gui-directory")}</Label>
            <div className="flex flex-wrap gap-2">
              <Input
                value={directory}
                onChange={(e) => setDirectory(e.target.value)}
                placeholder={tr("gui-export-directory-empty-downloads-kompress-exports")}
                className="min-w-0 flex-1 font-mono text-xs"
              />
              <Button variant="outline" onClick={pickDir} className="w-full sm:w-auto">
                {tr("gui-browse")}
              </Button>
            </div>
          </div>
          <div className="space-y-1">
            <Label className="flex items-center gap-1.5">{tr("gui-filename")}<Hint id="gui-portable-filename-only-no-path-separators-server-stream" /></Label>
            <div className="flex flex-wrap gap-2">
              <Input
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder={tr("gui-export-csv")}
                className="min-w-0 flex-1 font-mono text-xs"
              />
              <Button disabled={busy} onClick={doExport} className="w-full sm:w-auto">
                <Download />
                {tr("nav-export")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
      {feedback?.action === "export" && alert}
    </PageLayout>
  );
}
