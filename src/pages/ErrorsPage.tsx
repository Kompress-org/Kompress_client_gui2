import { formatLocalDateTime } from "@/lib/temporal";
import { Fragment, useEffect, useState, type FormEvent } from "react";
import { CircleAlert, ChevronDown, ChevronRight, RefreshCw } from "lucide-react";
import { api, type InternalError, type ListInternalErrorsRequest } from "@/api/tauri";
import { useAuth } from "@/stores/app";
import { canListInternalErrors } from "@/lib/authz";
import { translateError, useTranslation } from "@/i18n";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { uiText } from "@/lib/uiText";

type Filters = {
  referenceId: string;
  userId: string;
  username: string;
  grpcMethod: string;
  occurredFrom: string;
  occurredTo: string;
  sort: string;
  descending: boolean;
};

const PAGE_SIZE = 50;
const EMPTY_FILTERS: Filters = {
  referenceId: "",
  userId: "",
  username: "",
  grpcMethod: "",
  occurredFrom: "",
  occurredTo: "",
  sort: "1",
  descending: true,
};

function unixSeconds(value: string): number {
  if (!value) return 0;
  const milliseconds = new Date(value).getTime();
  return Number.isFinite(milliseconds) ? Math.floor(milliseconds / 1000) : 0;
}

function requestFor(filters: Filters, page: number): ListInternalErrorsRequest {
  return {
    reference_id: filters.referenceId.trim(),
    user_id: filters.userId.trim(),
    username: filters.username.trim(),
    grpc_method: filters.grpcMethod.trim(),
    occurred_from_unix_seconds: unixSeconds(filters.occurredFrom),
    occurred_to_unix_seconds: unixSeconds(filters.occurredTo),
    sort: Number(filters.sort),
    descending: filters.descending,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  };
}

export default function ErrorsPage() {
  const { t } = useTranslation();
  const role = useAuth((state) => state.role);
  const canList = canListInternalErrors(role);
  const [referenceId, setReferenceId] = useState("");
  const [lookup, setLookup] = useState<InternalError | null>(null);
  const [lookupError, setLookupError] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(0);
  const [errors, setErrors] = useState<InternalError[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!canList) {
      setErrors([]);
      setTotalCount(0);
      setLoading(false);
      return;
    }
    let current = true;
    setLoading(true);
    setLoadError("");
    setErrors([]);
    setTotalCount(0);
    setExpanded(new Set());
    api.listInternalErrors(requestFor(applied, page))
      .then((response) => {
        if (!current) return;
        setErrors(response.errors ?? []);
        setTotalCount(Number(response.total_count ?? 0));
        setExpanded(new Set());
      })
      .catch((cause) => {
        if (current) {
          setErrors([]);
          setTotalCount(0);
          setExpanded(new Set());
          setLoadError(translateError(cause));
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => { current = false; };
  }, [applied, page, reload, canList]);

  function update<K extends keyof Filters>(key: K, value: Filters[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function applyFilters(event: FormEvent) {
    event.preventDefault();
    setPage(0);
    setApplied({ ...draft });
  }

  function resetFilters() {
    setDraft(EMPTY_FILTERS);
    setPage(0);
    setApplied(EMPTY_FILTERS);
  }

  function toggle(referenceId: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(referenceId)) next.delete(referenceId);
      else next.add(referenceId);
      return next;
    });
  }

  const first = totalCount === 0 ? 0 : page * PAGE_SIZE + 1;
  const last = Math.min((page + 1) * PAGE_SIZE, totalCount);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <CircleAlert className="h-6 w-6 text-primary" />
          {t("errors-title")}
        </h1>
        <p className={uiText.help}>{t("errors-description")}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("diagnostics-lookup")}</CardTitle>
          <CardDescription>{t("diagnostics-lookup-help")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form className="flex gap-2" onSubmit={async (event) => {
            event.preventDefault();
            setLookup(null);
            setLookupError("");
            setLookupBusy(true);
            try {
              setLookup(await api.getInternalError(referenceId.trim()));
            } catch (cause) {
              setLookupError(translateError(cause));
            } finally {
              setLookupBusy(false);
            }
          }}>
            <Input aria-label={t("errors-reference-id")} value={referenceId}
              onChange={(event) => setReferenceId(event.target.value)} disabled={lookupBusy} />
            <Button type="submit" disabled={lookupBusy || !referenceId.trim()}>{t("diagnostics-lookup")}</Button>
          </form>
          {lookupError && <Alert variant="destructive"><AlertDescription>{lookupError}</AlertDescription></Alert>}
          {lookup && <div>
            <p className="mb-2 font-mono text-xs">{lookup.reference_id}</p>
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-md border p-3 text-xs">{lookup.detail}</pre>
          </div>}
        </CardContent>
      </Card>

      {canList && <>
      <Card>
        <CardHeader>
          <CardTitle>{t("errors-filters")}</CardTitle>
          <CardDescription>{t("errors-filters-help")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={applyFilters}>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <Label className="flex-col items-stretch gap-1.5">
                {t("errors-reference-id")}
                <Input
                  value={draft.referenceId}
                  onChange={(event) => update("referenceId", event.target.value)}
                />
              </Label>
              <Label className="flex-col items-stretch gap-1.5">
                {t("errors-user-id")}
                <Input value={draft.userId} onChange={(event) => update("userId", event.target.value)} />
              </Label>
              <Label className="flex-col items-stretch gap-1.5">
                {t("errors-username")}
                <Input value={draft.username} onChange={(event) => update("username", event.target.value)} />
              </Label>
              <Label className="flex-col items-stretch gap-1.5">
                {t("errors-grpc-method")}
                <Input
                  value={draft.grpcMethod}
                  onChange={(event) => update("grpcMethod", event.target.value)}
                />
              </Label>
              <Label className="flex-col items-stretch gap-1.5">
                {t("errors-occurred-from")}
                <Input
                  type="datetime-local"
                  value={draft.occurredFrom}
                  onChange={(event) => update("occurredFrom", event.target.value)}
                />
              </Label>
              <Label className="flex-col items-stretch gap-1.5">
                {t("errors-occurred-to")}
                <Input
                  type="datetime-local"
                  value={draft.occurredTo}
                  onChange={(event) => update("occurredTo", event.target.value)}
                />
              </Label>
              <Label className="flex-col items-stretch gap-1.5">
                {t("errors-sort")}
                <Select value={draft.sort} onValueChange={(value) => update("sort", value)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">{t("errors-sort-occurred")}</SelectItem>
                    <SelectItem value="2">{t("errors-sort-reference")}</SelectItem>
                    <SelectItem value="3">{t("errors-sort-username")}</SelectItem>
                    <SelectItem value="4">{t("errors-sort-method")}</SelectItem>
                  </SelectContent>
                </Select>
              </Label>
              <Label className="flex-row items-end gap-2 pb-2">
                <Checkbox
                  checked={draft.descending}
                  onCheckedChange={(checked) => update("descending", checked === true)}
                />
                {t("errors-descending")}
              </Label>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={loading}>{t("errors-apply")}</Button>
              <Button type="button" variant="outline" disabled={loading} onClick={resetFilters}>
                {t("errors-reset")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={loading}
                onClick={() => setReload((value) => value + 1)}
              >
                <RefreshCw className="h-4 w-4" />
                {t("gui-refresh")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {loadError && (
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t("errors-results")}</CardTitle>
          <CardDescription>
            {loading ? t("msg-loading") : t("errors-result-range", { first, last, total: totalCount })}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!loading && !loadError && errors.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">{t("errors-empty")}</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>{t("errors-occurred-at")}</TableHead>
                  <TableHead>{t("errors-reference-id")}</TableHead>
                  <TableHead>{t("errors-username")}</TableHead>
                  <TableHead>{t("errors-grpc-method")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {errors.map((entry) => {
                  const open = expanded.has(entry.reference_id);
                  return (
                    <Fragment key={entry.reference_id}>
                      <TableRow
                        className="cursor-pointer"
                        aria-expanded={open}
                        onClick={() => toggle(entry.reference_id)}
                      >
                        <TableCell>
                          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </TableCell>
                        <TableCell>
                          {formatLocalDateTime(entry.occurred_at_unix_milliseconds)}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{entry.reference_id}</TableCell>
                        <TableCell>{entry.username || "—"}</TableCell>
                        <TableCell className="font-mono text-xs">{entry.grpc_method || "—"}</TableCell>
                      </TableRow>
                      {open && (
                        <TableRow>
                          <TableCell colSpan={5} className="whitespace-normal bg-muted/30 p-4">
                            <div className="mb-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                              <div>
                                <span className="font-medium text-foreground">{t("errors-user-id")}:</span>
                                {" "}
                                <span className="font-mono">{entry.user_id || "—"}</span>
                              </div>
                              <div>
                                <span className="font-medium text-foreground">
                                  {t("errors-reference-id")}
                                  :
                                </span>
                                {" "}
                                <span className="font-mono">{entry.reference_id}</span>
                              </div>
                            </div>
                            <div className="mb-1 text-xs font-medium">{t("errors-detail")}</div>
                            <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-background p-3 text-xs">
                              {entry.detail}
                            </pre>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          )}
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="outline"
              disabled={loading || page === 0}
              onClick={() => setPage((value) => Math.max(0, value - 1))}
            >
              {t("errors-previous")}
            </Button>
            <span className={uiText.help}>{t("errors-page", { page: page + 1 })}</span>
            <Button
              variant="outline"
              disabled={loading || last >= totalCount}
              onClick={() => setPage((value) => value + 1)}
            >
              {t("gui-next")}
            </Button>
          </div>
        </CardContent>
      </Card>
      </>}
    </div>
  );
}
