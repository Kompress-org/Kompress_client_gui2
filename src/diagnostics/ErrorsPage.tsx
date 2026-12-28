import { PageLayout } from "@/shared/layout/PageLayout";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Fragment, useEffect, useState, type FormEvent } from "react";
import { CircleAlert, ChevronDown, ChevronRight } from "lucide-react";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { diagnosticsApi, type InternalError, type ListInternalErrorsRequest } from "@/diagnostics/api";
import { useAuth } from "@/auth/store";
import { canListInternalErrors } from "@/auth/authz";
import { translateError, useTranslation } from "@/i18n";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { uiText } from "@/shared/utils/uiText";
import { PageHeader } from "@/shared/layout/PageHeader";
import { Placeholder } from "@/shared/layout/Placeholder";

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

function instant(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function requestFor(filters: Filters, page: number): ListInternalErrorsRequest {
  return {
    reference_id: filters.referenceId.trim(),
    user_id: filters.userId.trim(),
    username: filters.username.trim(),
    grpc_method: filters.grpcMethod.trim(),
    occurred_from: instant(filters.occurredFrom),
    occurred_to: instant(filters.occurredTo),
    sort: Number(filters.sort),
    descending: filters.descending,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  };
}

export default function ErrorsPage() {
  const scope = useAuth((state) => JSON.stringify([state.serverId, state.userId, state.role]));
  return <ErrorBrowser key={scope} />;
}

function ErrorBrowser() {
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
  const [result, setResult] = useState<{ page: number; errors: InternalError[]; totalCount: number } | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!canList) {
      setResult(null);
      setLoading(false);
      return;
    }
    let current = true;
    setLoading(true);
    setLoadError("");
    diagnosticsApi.listInternalErrors(requestFor(applied, page))
      .then((response) => {
        if (!current) return;
        const errors = response.errors ?? [];
        setResult({ page, errors, totalCount: Number(response.total_count ?? 0) });
        const visible = new Set(errors.map((entry) => entry.reference_id));
        setExpanded((previous) => new Set([...previous].filter((id) => visible.has(id))));
      })
      .catch((cause) => {
        if (current) {
          setResult(null);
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

  const shownPage = result?.page ?? page;
  const errors = result?.errors ?? [];
  const totalCount = result?.totalCount ?? 0;
  const first = totalCount === 0 ? 0 : shownPage * PAGE_SIZE + 1;
  const last = Math.min((shownPage + 1) * PAGE_SIZE, totalCount);

  return (
    <PageLayout>
      <PageHeader
        icon={<CircleAlert className="h-6 w-6 text-primary-text" />}
        title={t("errors-title")}
        hint="errors-description"
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">{t("diagnostics-lookup")}<Hint id="diagnostics-lookup-help" /></CardTitle>
        </CardHeader>
        <CardContent className="space-y-3" aria-busy={lookupBusy}>
          <form className="flex gap-2" onSubmit={async (event) => {
            event.preventDefault();
            if (lookupBusy || !referenceId.trim()) return;
            setLookupBusy(true);
            try {
              setLookup(await diagnosticsApi.getInternalError(referenceId.trim()));
              setLookupError("");
            } catch (cause) {
              setLookup(null);
              setLookupError(translateError(cause));
            } finally {
              setLookupBusy(false);
            }
          }}>
            <Input aria-label={t("errors-reference-id")} value={referenceId}
              onChange={(event) => setReferenceId(event.target.value)} disabled={lookupBusy} />
            <Button type="submit" disabled={lookupBusy || !referenceId.trim()}>{t("diagnostics-lookup")}</Button>
          </form>
          {lookupError && <ErrorAlert>{lookupError}</ErrorAlert>}
          {lookup && <div>
            <p className="mb-2 font-mono text-xs max-md:break-all">{lookup.reference_id}</p>
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-md border p-3 text-xs max-md:[overflow-wrap:anywhere]">{lookup.detail}</pre>
          </div>}
        </CardContent>
      </Card>

      {canList && <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">{t("errors-filters")}<Hint id="errors-filters-help" /></CardTitle>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={applyFilters}>
            <div className="layout-cards grid gap-3">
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
              <RefreshButton label={t("gui-refresh")} loading={loading} onRefresh={() => setReload((value) => value + 1)} />
            </div>
          </form>
        </CardContent>
      </Card>

      {loadError && (<ErrorAlert>{loadError}</ErrorAlert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t("errors-results")}</CardTitle>
          <CardDescription>
            {loading && !result ? t("msg-loading") : t("errors-result-range", { first, last, total: totalCount })}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4" aria-busy={loading}>
          {result && errors.length === 0 ? (
            <Placeholder className="py-8">{t("errors-empty")}</Placeholder>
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
                        className={loading ? "cursor-wait" : "cursor-pointer"}
                        aria-expanded={open}
                        onClick={() => { if (!loading) toggle(entry.reference_id); }}
                      >
                        <TableCell>
                          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </TableCell>
                        <TableCell>
                          {formatLocalDateTime(entry.occurred_at)}
                        </TableCell>
                        <TableCell className="font-mono text-xs max-md:break-all">{entry.reference_id}</TableCell>
                        <TableCell>{entry.username || "—"}</TableCell>
                        <TableCell className="font-mono text-xs max-md:break-all">{entry.grpc_method || "—"}</TableCell>
                      </TableRow>
                      {open && (
                        <TableRow>
                          <TableCell colSpan={5} className="whitespace-normal bg-muted p-4 max-sm:p-3">
                            <div className="layout-fields mb-2 grid gap-1 text-xs text-muted-foreground">
                              <div>
                                <span className="font-medium text-foreground">{t("errors-user-id")}:</span>
                                {" "}
                                <span className="font-mono max-md:break-all">{entry.user_id || "—"}</span>
                              </div>
                              <div>
                                <span className="font-medium text-foreground">
                                  {t("errors-reference-id")}
                                  :
                                </span>
                                {" "}
                                <span className="font-mono max-md:break-all">{entry.reference_id}</span>
                              </div>
                            </div>
                            <div className="mb-1 text-xs font-medium">{t("errors-detail")}</div>
                            <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-background p-3 text-xs max-md:[overflow-wrap:anywhere]">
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
            <span className={uiText.help}>{t("errors-page", { page: shownPage + 1 })}</span>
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
    </PageLayout>
  );
}
