import { useRecordFormatting } from "@/hooks/useRecordFormatting";
import { formatTemporal } from "@/lib/temporal";
import { translate as tr, translateError } from "@/i18n";
import { useRef, useState } from "react";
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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { History, Search, SearchX, Clock, Eye, Database, RefreshCw, ChevronDown } from "lucide-react";
import { archivedTargetFromHit, archivedVersionFromHit } from "@/lib/forms/historyVersionTarget";
import { historyPreviewValue, normalizeHistoryPreview, type HistoryPreviewPayload } from "@/lib/forms/historyPreview";
import type { ExactRecordTarget } from "@/lib/forms/openExactRecord";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";

type PreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "data"; payload: HistoryPreviewPayload };

export default function HistoryPage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const profile = ws.selectedProfileForTable || ws.selectedProfile;
  const table = ws.selectedTable;
  const recordFormatting = useRecordFormatting(profile);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[]>([]);
  const [searchError, setSearchError] = useState("");
  const [searchBusy, setSearchBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewState, setPreviewState] = useState<PreviewState>({ status: "idle" });
  const [previewMeta, setPreviewMeta] = useState<any>(null);
  const [previewTarget, setPreviewTarget] = useState<ExactRecordTarget | null>(null);
  const previewRequestRef = useRef(0);

  async function search() {
    if (!profile || !table) { setSearchError(tr("msg-choose-a-workspace-and-table-first-home-tables-open")); return; }
    setSearchBusy(true); setSearchError("");
    try {
      const res: any = await api.searchHistory(profile, table, q.trim());
      const hits: any[] = res.hits ?? res.results ?? [];
      setRows(hits.map((h: any) => ({
        id: h.id,
        version: archivedVersionFromHit(h),
        label: h.label ?? ((h.row_display_values ?? h.rowDisplayValues ?? []).join(" · ") || tr("history-row-number", { id: h.id })),
        archived_at: h.archived_at ?? h.archivedAt ?? h.created_at ?? "",
        table_name: h.table_name ?? table,
        profile_name: h.profile_name ?? profile,
        raw: h,
      })));
      if (hits.length === 0) setSearchError("");
    } catch(e:any){ setSearchError(translateError(e)); } finally { setSearchBusy(false); }
  }

  async function openVersion(hit: any) {
    const target = archivedTargetFromHit(hit.raw ?? hit, profile, table);
    if (!target?.version) return;
    const version = target.version;
    const requestId = ++previewRequestRef.current;
    setPreviewTarget(target);
    setPreviewMeta({ ...hit, profile_name: target.profile, table_name: target.table });
    setPreviewState({ status: "loading" });
    setPreviewOpen(true);
    try {
      const data: any = await api.getRecordVersion(target.profile, target.table, target.id, version);
      if (requestId !== previewRequestRef.current) return;
      const payload = normalizeHistoryPreview(data);
      setPreviewState(payload
        ? { status: "data", payload }
        : { status: "error", message: tr("ui-this-archived-version-returned-no-readable-row-payload") });
    } catch(e:any){
      if (requestId !== previewRequestRef.current) return;
      setPreviewState({ status: "error", message: translateError(e) });
    }
  }

  if (!profile || !table) {
    return (
      <div className="space-y-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <History className="h-6 w-6 text-primary" />
            {tr("nav-history")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {tr("gui-archived-row-search-and-exact-archived-version-opening-")}
          </p>
        </div>
        <Card className="border-dashed">
          <CardContent className="py-10 text-center space-y-2">
            <Database className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium">{tr("gui-no-table-selected")}</p>
            <p className="text-xs text-muted-foreground">
              {tr("gui-choose-a-workspace-on-home-then-open-a-table-on-tables-")}
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (!confirmDiscardUnsavedChanges()) return;
                nav("/tables");
              }}
            >
              {tr("gui-go-to-tables")}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <History className="h-6 w-6 text-primary" />
            {tr("nav-history")}
          </h1>
          <p className="break-words text-sm text-muted-foreground">
            {tr("history-page-description", { scope: `${profile}/${table}` })}
          </p>
        </div>
        <Badge variant="secondary" className="ml-auto">{rows.length} {tr("msg-archived-row-s")}</Badge>
      </div>
      {searchError && (
        <Alert variant="destructive">
          <AlertDescription className="min-w-0 break-words whitespace-pre-wrap">
            {searchError}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Search className="h-4 w-4" />
            {tr("gui-search-archived-rows")}
          </CardTitle>
          <CardDescription>
            {tr("gui-same-search-engine-as-search-scoped-to-archived-version")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-0 basis-full sm:flex-1 sm:basis-auto">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e)=>setQ(e.target.value)}
                placeholder={tr("gui-search-archived-e-g-inv-001-or-status-archived")}
                className="pl-9"
                onKeyDown={(e)=>e.key==="Enter" && search()}
              />
            </div>
            <Button onClick={search} disabled={searchBusy}>
              {searchBusy?tr("msg-searching"):tr("msg-search")}
            </Button>
            <Button
              variant="outline"
              disabled={searchBusy || !q}
              onClick={() => {
                setQ("");
                setRows([]);
              }}
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {tr("gui-archived-rows-are-immutable-opening-a-version-shows-tha")}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
          <div>
            <CardTitle className="text-base">{tr("gui-results")}</CardTitle>
            <CardDescription>
              {searchBusy
                ? tr("msg-searching-archived-rows")
                : rows.length
                  ? tr("dynamic-length-archived-row-s", { length: rows.length })
                  : tr("msg-no-archived-rows-yet")}
            </CardDescription>
          </div>
          {searchBusy && (
            <Badge>{tr("gui-working")}</Badge>
          )}
        </CardHeader>
        <CardContent>
          {searchBusy ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : rows.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <SearchX className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">{tr("gui-no-archived-rows")}</p>
              <p className="text-xs text-muted-foreground">
                {q.trim() ? tr("msg-no-archived-rows-match-this-query") : tr("msg-archive-a-record-on-the-record-page-to-see-it-here-then")}
              </p>
            </div>
          ) : (
            <div className="rounded-md border overflow-hidden">
              <ScrollArea className="max-h-[480px] overscroll-contain [&_[data-slot=scroll-area-viewport]]:overscroll-contain">
                <Table>
                  <TableHeader className="sticky top-0 bg-card z-10">
                    <TableRow>
                      <TableHead>{tr("gui-label")}</TableHead>
                      <TableHead>{tr("gui-version")}</TableHead>
                      <TableHead>{tr("gui-archived")}</TableHead>
                      <TableHead className="w-[140px] text-right"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r:any,i:number)=>{
                      const target = archivedTargetFromHit(r.raw ?? r, profile, table);
                      return (
                        <TableRow key={`${r.id}:${r.version}:${i}`}>
                          <TableCell className="font-medium max-w-[320px] truncate" title={recordFormatting.label(r.raw, r.label, r.table_name)}>
                            {recordFormatting.label(r.raw, r.label, r.table_name)}
                          </TableCell>
                          <TableCell>
                            {target
                          ? (
                              <Badge variant="outline" className="font-mono text-xs">
                                {tr("msg-v")}
                                {target.version}
                              </Badge>
                            )
                          : (
                              <span className="text-xs font-medium text-destructive">
                                {tr("gui-unavailable-invalid-id-or-version")}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground truncate max-w-[180px]">
                            {formatTemporal(r.archived_at || "—")}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={!target}
                              onClick={()=>openVersion(r)}
                            >
                              <Eye className="mr-1 h-3 w-3" />
                              {tr("gui-open-version")}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </ScrollArea>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>{tr("gui-archived-version-preview")}</DialogTitle>
            <DialogDescription>
              {tr("gui-this-is-the-immutable-archived-revision-not-the-current")}
            </DialogDescription>
          </DialogHeader>
          <Separator />
          <div className="grid grid-cols-1 gap-x-6 gap-y-2 rounded-md border bg-muted/40 p-3 text-sm sm:grid-cols-2 md:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">{tr("analytics-profile")}</p>
              <p className="font-medium break-all">{previewMeta?.profile_name ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{tr("td-col-table")}</p>
              <p className="font-medium break-all">{previewMeta?.table_name ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{tr("gui-row-id")}</p>
              <p className="font-mono font-medium break-all">{previewTarget?.id ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{tr("gui-version")}</p>
              <p className="font-mono font-medium">
                {previewTarget?.version !== undefined ? tr("dynamic-v-version", { version: previewTarget.version }) : "—"}
              </p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-muted-foreground">{tr("gui-archived-at")}</p>
              <p className="font-medium break-words">{formatTemporal(previewMeta?.archived_at || "—")}</p>
            </div>
          </div>
          <ScrollArea className="flex-1 min-h-0 overscroll-contain pr-3 [&_[data-slot=scroll-area-viewport]]:overscroll-contain">
            {previewState.status === "loading" && (
              <div className="space-y-2 py-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            )}
            {previewState.status === "error" && (
              <Alert variant="destructive">
                <AlertDescription className="min-w-0 break-words whitespace-pre-wrap">
                  {tr("msg-preview-unavailable")}
                  {previewState.message}
                </AlertDescription>
              </Alert>
            )}
            {previewState.status === "data" && (
              <div className="space-y-4 py-2">
                {previewState.payload.fields.length ? (
                  <div className="rounded-md border">
                    {previewState.payload.fields.map((field, index) => (
                      <div
                        key={field.name}
                        className={`grid gap-1 p-3 sm:grid-cols-[minmax(140px,1fr)_2fr] ${index ? "border-t" : ""}`}
                      >
                        <div className="text-sm font-medium break-words">{field.name}</div>
                        <div className="text-sm whitespace-pre-wrap break-words">
                          {recordFormatting.field(previewTarget?.table ?? table, field.name, historyPreviewValue(field.value))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-md border p-4 text-sm text-muted-foreground">
                    {tr("gui-no-business-fields-are-present-in-this-archived-payload")}
                  </p>
                )}
                {previewState.payload.systemFields.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {tr("gui-system-fields")}
                    </p>
                    <div className="rounded-md border bg-muted/30">
                      {previewState.payload.systemFields.map((field, index) => (
                        <div
                          key={field.name}
                          className={`grid grid-cols-1 gap-1 px-3 py-2 text-xs sm:grid-cols-[minmax(120px,1fr)_2fr] sm:gap-2 ${index ? "border-t" : ""}`}
                        >
                          <span className="break-all font-mono font-medium">{field.name}</span>
                          <span className="whitespace-pre-wrap break-words">
                            {recordFormatting.field(previewTarget?.table ?? table, field.name, historyPreviewValue(field.value))}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <Collapsible>
                  <CollapsibleTrigger asChild>
                    <Button variant="ghost" size="sm">
                      <ChevronDown className="mr-1 h-4 w-4" />
                      {tr("gui-raw-json-diagnostics")}
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <pre className="mt-2 rounded-lg border bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-words">
                      {JSON.stringify(previewState.payload.raw, null, 2)}
                    </pre>
                  </CollapsibleContent>
                </Collapsible>
              </div>
            )}
          </ScrollArea>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setPreviewOpen(false)}>
              {tr("import-progress-done-close")}
            </Button>
            <Button
              disabled={!previewTarget || previewState.status !== "data"}
              onClick={() => {
                if (!previewTarget) return;
                if (!confirmDiscardUnsavedChanges()) return;
                if (!ws.openExactRecord(previewTarget.profile, previewTarget.table, previewTarget.id, previewTarget.version)) return;
                setPreviewOpen(false);
                nav("/record");
              }}
            >
              {tr("gui-go-to-record")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
