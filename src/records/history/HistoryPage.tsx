import { actionIn } from "@/shared/keybindings/keybindings";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { formatTemporal } from "@/shared/temporal/temporal";
import { translate as tr, translateError } from "@/i18n";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { historyApi } from "@/records/history/api";
import { recordsApi } from "@/records/api";
import { useWorkspace } from "@/workspace/store";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { Skeleton } from "@/shared/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { ScrollArea } from "@/shared/ui/scroll-area";
import { Separator } from "@/shared/ui/separator";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { History, Search, SearchX, Eye, Database, X, ChevronDown, LoaderCircle } from "lucide-react";
import { savedVersionTargetFromHit, savedVersionFromHit } from "@/records/history/historyVersionTarget";
import { historyPreviewValue, normalizeHistoryPreview, type HistoryPreviewPayload } from "@/records/history/historyPreview";
import { SavedChildren } from "@/records/history/SavedChildren";
import { RowTimeline } from "./RowTimeline";
import type { ExactRecordTarget } from "@/records/lib/openExactRecord";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { uiText } from "@/shared/utils/uiText";
import { PageHeader } from "@/shared/layout/PageHeader";
import { Hint } from "@/shared/ui/hint";

type PreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "data"; payload: HistoryPreviewPayload };

export default function HistoryPage() {
  const { selectedProfile, selectedProfileForTable, selectedTable } = useWorkspace();
  return <HistorySearch key={JSON.stringify([selectedProfile, selectedProfileForTable, selectedTable])}
    profile={selectedProfileForTable || selectedProfile} table={selectedTable} />;
}

function HistorySearch({ profile, table }: { profile: string; table: string }) {
  const openExactRecord = useWorkspace((ws) => ws.openExactRecord);
  const nav = useNavigate();
  const recordFormatting = useRecordFormatting(profile);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[]>([]);
  const [completedQuery, setCompletedQuery] = useState<string | null>(null);
  const searchRequestRef = useRef(0);
  const [searchError, setSearchError] = useState("");
  const [searchBusy, setSearchBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewState, setPreviewState] = useState<PreviewState>({ status: "idle" });
  const [previewMeta, setPreviewMeta] = useState<any>(null);
  const [previewTarget, setPreviewTarget] = useState<ExactRecordTarget | null>(null);
  const previewRequestRef = useRef(0);

  async function search() {
    if (!profile || !table) { setSearchError(tr("msg-choose-a-workspace-and-table-first-home-tables-open")); return; }
    const requestId = ++searchRequestRef.current;
    const query = q.trim();
    setSearchBusy(true); setSearchError("");
    try {
      const res: any = await historyApi.searchHistory(profile, table, query);
      if (requestId !== searchRequestRef.current) return;
      const hits: any[] = res.hits ?? res.results ?? [];
      setRows(hits.map((h: any) => ({
        id: h.id,
        version: savedVersionFromHit(h),
        label: h.label ?? ((h.row_display_values ?? h.rowDisplayValues ?? []).join(" · ") || tr("history-row-number", { id: h.id })),
        saved_at: h.saved_at ?? h.savedAt ?? h.created_at ?? "",
        table_name: h.table_name ?? table,
        profile_name: h.profile_name ?? profile,
        raw: h,
      })));
      setCompletedQuery(query);
    } catch (e) {
      if (requestId === searchRequestRef.current) setSearchError(translateError(e));
    } finally {
      if (requestId === searchRequestRef.current) setSearchBusy(false);
    }
  }

  async function openVersion(hit: any) {
    const target = savedVersionTargetFromHit(hit.raw ?? hit, profile, table);
    if (!target?.version) return;
    const version = target.version;
    const requestId = ++previewRequestRef.current;
    setPreviewTarget(target);
    setPreviewMeta({ ...hit, profile_name: target.profile, table_name: target.table });
    setPreviewState({ status: "loading" });
    setPreviewOpen(true);
    try {
      const data: any = await recordsApi.getRecordVersion(target.profile, target.table, target.id, version);
      if (requestId !== previewRequestRef.current) return;
      const payload = normalizeHistoryPreview(data);
      setPreviewState(payload
        ? { status: "data", payload }
        : { status: "error", message: tr("ui-saved-version-no-readable-payload") });
    } catch(e:any){
      if (requestId !== previewRequestRef.current) return;
      setPreviewState({ status: "error", message: translateError(e) });
    }
  }

  if (!profile || !table) {
    return (
      <PageLayout>
        <PageHeader
          className="min-w-0"
          icon={<History className="h-6 w-6 text-primary-text" />}
          title={tr("nav-history")}
          hint="history-saved-version-search"
        />
        <Card className="border-dashed">
          <CardContent className="py-10 text-center space-y-2">
            <Database className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="flex items-center justify-center gap-1.5 text-sm font-medium">
              {tr("gui-no-table-selected")}
              <Hint id="gui-choose-a-workspace-on-home-then-open-a-table-on-tables-" />
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                if (!await confirmDiscardUnsavedChanges()) return;
                nav("/tables");
              }}
            >
              {tr("gui-go-to-tables")}
            </Button>
          </CardContent>
        </Card>
      </PageLayout>
    );
  }

  return (
    <PageLayout>
      <PageHeaderRow>
        <PageHeader
          className="min-w-0"
          icon={<History className="h-6 w-6 text-primary-text" />}
          title={tr("nav-history")}
          descriptionClassName="break-words text-sm text-muted-foreground"
          hint="history-page-description"
          hintArgs={{ scope: `${profile}/${table}` }}
          description={`${profile}/${table}`}
        />
        <Badge variant="secondary" className="ml-auto">{rows.length} {tr("msg-saved-versions")}</Badge>
      </PageHeaderRow>
      {searchError && (
        <ErrorAlert descriptionClassName="min-w-0 break-words whitespace-pre-wrap">
            {searchError}
          </ErrorAlert>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Search className="h-4 w-4" />
            {tr("gui-search-saved-versions")}
            <Hint id={["history-saved-version-search-filters", "history-saved-versions-are-read-only"]} />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-0 basis-full sm:flex-1 sm:basis-auto">
              {searchBusy
                ? <LoaderCircle aria-hidden="true" className="absolute left-2.5 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />
                : <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />}
              <span className="sr-only" role="status">{searchBusy ? tr("msg-searching-saved-versions") : ""}</span>
              <Input
                value={q}
                onChange={(e)=>setQ(e.target.value)}
                placeholder={tr("gui-search-saved-versions-placeholder")}
                className="pl-9"
                onKeyDown={(e)=>actionIn(e.nativeEvent, "picker")==="select" && search()}
              />
            </div>
            <Button onClick={search} disabled={searchBusy}>
              {tr("msg-search")}
            </Button>
            <Button
              variant="outline"
              disabled={searchBusy || !q}
              aria-label={tr("gui-clear-filter")}
              onClick={() => {
                setQ("");
                setRows([]);
                setCompletedQuery(null);
                setSearchError("");
              }}
            >
              <X />
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-2">
          <div>
            <CardTitle className="text-base">{tr("gui-results")}</CardTitle>
            <CardDescription>
              {searchBusy && completedQuery === null
                ? tr("msg-searching-saved-versions")
                : rows.length
                  ? tr("dynamic-length-saved-versions", { length: rows.length })
                  : tr("msg-no-saved-versions-yet")}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent aria-busy={searchBusy}>
          {searchBusy && completedQuery === null ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : rows.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <SearchX className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">{tr("gui-no-saved-versions")}</p>
              <p className={uiText.hint}>
                {completedQuery ? tr("msg-no-saved-versions-match-this-query") : tr("record-history-automatic")}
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
                      <TableHead>{tr("gui-saved-at")}</TableHead>
                      <TableHead className="w-[140px] text-right max-sm:w-12"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r:any,i:number)=>{
                      const target = savedVersionTargetFromHit(r.raw ?? r, profile, table);
                      return (
                        <TableRow key={`${r.id}:${r.version}:${i}`}>
                          <TableCell className="font-medium max-w-[320px] truncate max-sm:max-w-[160px]" title={recordFormatting.label(r.raw, r.label, r.table_name)}>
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
                              <span className="text-xs font-medium text-destructive-text">
                                {tr("gui-unavailable-invalid-id-or-version")}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground truncate max-w-[180px]">
                            {formatTemporal(r.saved_at || "—")}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={!target || searchBusy}
                              onClick={()=>openVersion(r)}
                            >
                              <Eye />
                              <span className="max-sm:sr-only">{tr("gui-open-version")}</span>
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
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-hidden flex flex-col max-sm:max-w-[calc(100%-2rem)] max-sm:p-4">
          <DialogHeader>
            <DialogTitle>{tr("gui-saved-version-preview")}</DialogTitle>
            <DialogDescription>
              {tr("gui-saved-version-is-immutable")}
            </DialogDescription>
          </DialogHeader>
          <Separator />
          <div className="layout-cards grid gap-x-6 gap-y-2 rounded-md border bg-muted p-3 text-sm">
            <div>
              <p className={uiText.hint}>{tr("analytics-profile")}</p>
              <p className="font-medium break-all">{previewMeta?.profile_name ?? "—"}</p>
            </div>
            <div>
              <p className={uiText.hint}>{tr("td-col-table")}</p>
              <p className="font-medium break-all">{previewMeta?.table_name ?? "—"}</p>
            </div>
            <div>
              <p className={uiText.hint}>{tr("gui-row-id")}</p>
              <p className="font-mono font-medium break-all">{previewTarget?.id ?? "—"}</p>
            </div>
            <div>
              <p className={uiText.hint}>{tr("gui-version")}</p>
              <p className="font-mono font-medium">
                {previewTarget?.version !== undefined ? tr("dynamic-v-version", { version: previewTarget.version }) : "—"}
              </p>
            </div>
            <div className="col-span-full">
              <p className={uiText.hint}>{tr("gui-saved-at")}</p>
              <p className="font-medium break-words">{formatTemporal(previewMeta?.saved_at || "—")}</p>
            </div>
          </div>
          <ScrollArea className="flex-1 min-h-0 overscroll-contain pr-3 max-sm:pr-2 [&_[data-slot=scroll-area-viewport]]:overscroll-contain">
            {previewState.status === "loading" && (
              <div className="space-y-2 py-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            )}
            {previewState.status === "error" && (
              <ErrorAlert descriptionClassName="min-w-0 break-words whitespace-pre-wrap">
                  {tr("msg-preview-unavailable")}
                  {previewState.message}
                </ErrorAlert>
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
                    {tr("gui-saved-version-no-business-fields")}
                  </p>
                )}
                {previewTarget && <SavedChildren profile={previewTarget.profile} groups={previewState.payload.ownedChildren} />}
                {previewTarget?.version && <RowTimeline profile={previewTarget.profile} table={previewTarget.table}
                  recordId={previewTarget.id} initialVersion={String(previewTarget.version)}
                  disabled={false} canRestore={false} onRestored={() => {}} />}
                {previewState.payload.systemFields.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {tr("gui-system-fields")}
                    </p>
                    <div className="rounded-md border bg-muted">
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
                      <ChevronDown />
                      {tr("gui-raw-json-diagnostics")}
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <pre className="mt-2 rounded-lg border bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-words max-md:[overflow-wrap:anywhere]">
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
              onClick={async () => {
                if (!previewTarget) return;
                if (!await confirmDiscardUnsavedChanges()) return;
                if (!openExactRecord(previewTarget.profile, previewTarget.table, previewTarget.id, previewTarget.version)) return;
                setPreviewOpen(false);
                nav("/record");
              }}
            >
              {tr("gui-go-to-record")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
