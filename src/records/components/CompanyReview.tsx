import { Fragment, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { translate as tr, translateError } from "@/i18n";
import { recordsApi } from "@/records/api";
import { hasRecordDraft } from "@/records/lib/rowKey";
import { RecordEditor } from "@/records/RecordEditor";
import { RecordValueComparison } from "@/records/components/RecordModals";
import { OwnerMoveReview } from "@/records/components/OwnerMoveReview";
import { CompanyAttribution } from "@/records/companyPicker/CompanyAttribution";
import { CompanySource, CompanyStatus } from "@/records/lib/companies";
import {
  ApplyOutcome, CheckOutcome, canApprove, prepareCompanyApprovals,
  type CompanyChange, type CompanyGroup,
} from "@/records/lib/companyUpdates";
import type { CompanyUpdates } from "@/records/useCompanyUpdates";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { formatFieldValue } from "@/shared/temporal/temporal";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { requestInteractionDialog } from "@/shared/utils/confirmService";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { inActiveProfile } from "@/workspace/profile_switch/activeProfile";
import { canOpenRecord, openInProfile, switchRecordProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";

function sourceName(source: CompanySource) {
  switch (source) {
    case CompanySource.SlovakRpo: return "RPO";
    case CompanySource.CzechAres: return "ARES";
    case CompanySource.Gleif: return "GLEIF";
    case CompanySource.Manual: return tr("companies-manual");
  }
}

function display(company: Record<string, string>, field: string) {
  if (field === "status") {
    switch (Number(company.status)) {
      case CompanyStatus.Active: return tr("server-active");
      case CompanyStatus.Inactive: return tr("registry-inactive");
      case CompanyStatus.Terminated: return tr("registry-terminated");
      default: return tr("common-unknown");
    }
  }
  return field === "established_on" || field === "terminated_on"
    ? formatFieldValue(company[field], "date") : company[field];
}

function label(group: CompanyGroup, field: string) {
  return group.labels[field] ?? tr(`registry-field-${field.replaceAll("_", "-")}`);
}

function comparison(group: CompanyGroup, row: CompanyChange) {
  if (row.outcome === CheckOutcome.NotFound) return tr("registry-missing");
  if (row.outcome === CheckOutcome.Unavailable) return tr("ui-unavailable");
  const { effective, available_update: update } = row.link;
  if (!effective || !update || !canApprove(row)) return tr("registry-unsupported");
  return <>
    <div className="text-xs text-muted-foreground">{tr("record-inspector-revision")} {effective.source_revision} → {update.source_revision}</div>
    {row.outcome === CheckOutcome.Terminated && <p className="text-warning-text">{tr("registry-terminated")}</p>}
    {update.changed_fields?.length ? <RecordValueComparison values={update.changed_fields.map(field => ({
      column: label(group, field), saved: display(effective.data, field), latest: display(update.data, field),
    }))} /> : tr("ui-unchanged")}
  </>;
}

const PAGE = 25;

export function CompanyReview({ updates, close }: { updates: CompanyUpdates; close: () => void }) {
  useEffect(() => { updates.dismissNotice(); }, [updates.count]);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (updates.loading) setOffset(0); }, [updates.loading]);
  const pages = updates.groups.flatMap(group => Array.from({ length: Math.ceil(group.rows.length / PAGE) },
    (_, index) => ({ group, index })));
  const page = Math.min(offset, Math.max(0, pages.length - 1));
  const active = pages[page];
  return <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-auto p-4">
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" disabled={busy} onClick={close}>{tr("common-back")}</Button>
      <h1 className="mr-auto text-lg font-semibold">{tr("registry-review-count", { count: updates.count })}</h1>
      <RefreshButton loading={updates.loading} disabled={busy || updates.loading} onRefresh={updates.refresh} />
    </div>
    {updates.errors.map((error, index) => <ErrorAlert key={index}>{error}</ErrorAlert>)}
    {updates.loading && <LoadingStatus label={tr("common-loading")} />}
    {!active && !updates.loading && !updates.errors.length && <FeedbackAlert>{tr("registry-empty")}</FeedbackAlert>}
    {active && <CompanyPage key={JSON.stringify([active.group.target, active.index])} {...active}
      updates={updates} busy={busy} setBusy={setBusy} />}
    {pages.length > 1 && <div className="flex items-center justify-between gap-2">
      <Button variant="outline" disabled={busy || !page} onClick={() => setOffset(page - 1)}>{tr("admin-reindex-previous-page")}</Button>
      {tr("admin-reindex-page", { page: page + 1, pages: pages.length })}
      <Button variant="outline" disabled={busy || page + 1 >= pages.length} onClick={() => setOffset(page + 1)}>{tr("admin-reindex-next-page")}</Button>
    </div>}
  </section>;
}

function CompanyPage({ group, index, updates, busy, setBusy }: {
  group: CompanyGroup; index: number; updates: CompanyUpdates; busy: boolean; setBusy: (busy: boolean) => void;
}) {
  const { target } = group;
  const { profile_name: profile, table_name: table, link_column: link } = target;
  const rows = group.rows.slice(index * PAGE, (index + 1) * PAGE);
  const navigate = useNavigate();
  const buffers = useWorkspace(s => s.recordBuffers);
  const inScope = useWorkspace(s => inActiveProfile(profile, s.selectedProfile));
  const [selected, setSelected] = useState<string[]>([]);
  const [opened, open] = useState("");
  const [error, setError] = useState("");
  const [failed, setFailed] = useState<Record<string, string>>({});
  const available = rows.filter(row => canApprove(row) && !hasRecordDraft(buffers, profile, table, row.rowId) && !failed[row.rowId]);
  const chosen = available.filter(row => selected.includes(row.rowId));
  const detail = rows.find(row => row.rowId === opened);
  const guardReview = useGuardedAction(group, index, selected, opened, failed);

  async function openRecord(rowId: string) {
    if (busy) return;
    if (!canOpenRecord(profile, table, rowId)) {
      setError(tr("msg-cannot-open-the-selected-record"));
      return;
    }
    const opened = await openInProfile(profile, () => useWorkspace.getState().openExactRecord(profile, table, rowId),
      async () => await confirmDiscardUnsavedChanges() && updates.current());
    if (opened && updates.current()) navigate("/record");
  }

  /** The full record of another year is only shown after a switch to that year. */
  async function toggle(rowId: string) {
    if (opened === rowId && inScope) open("");
    else if (await switchRecordProfile(profile) && updates.current()) open(rowId);
  }

  const apply = (approved: CompanyChange[], keepCurrent = false) => guardReview(null, async isCurrent => {
    const current = () => isCurrent() && updates.current();
    if (busy || !approved.length || !current()) return;
    // The updates of every year are listed here, but a year is only changed while the person works in it.
    if (!await switchRecordProfile(profile) || !current()) return;
    setError("");
    setBusy(true);
    try {
      const approvals = await prepareCompanyApprovals(approved, keepCurrent, {
        current,
        preview: proposal => recordsApi.previewCompanyUpdate(target, proposal),
        confirm: async (previews, { blocked, overlap }) => {
          const action = tr(keepCurrent ? "registry-keep" : "registry-accept");
          const choice = await requestInteractionDialog({
            title: `${action} · ${profile} / ${table} · ${link}`,
            description: tr(keepCurrent ? "impact-report-registry-keep" : "impact-report-registry-accept", { count: approved.length }),
            tone: "warning",
            children: <div className="space-y-2 break-words text-sm">
              <p className="max-h-32 overflow-y-auto">{approved.map(row => `${row.link.effective?.data.name ?? ""} #${row.rowId}`).join(", ")}</p>
              {!!previews.length && <>
                <p>{tr(overlap ? "owner-move-overlap" : blocked ? "impact-report-registry-blocked"
                  : previews.some(move => move.owner) ? "owner-move-help" : "link-change-help")}</p>
                <OwnerMoveReview table={table} moves={previews} />
              </>}
            </div>,
            buttons: blocked ? [{ id: "back", label: tr("common-back") }] : [
              { id: "cancel", label: tr("common-cancel"), variant: "outline" },
              { id: "apply", label: action },
            ],
          });
          return choice === "apply";
        },
      });
      if (!approvals || !current()) return;
      if (approved.some(row => hasRecordDraft(useWorkspace.getState().recordBuffers, profile, table, row.rowId))) {
        setError(tr("record-link-snapshot-hint"));
        return;
      }
      const results = await recordsApi.applyCompanyUpdates(target, approvals);
      const applied = results.filter(r => r.outcome === ApplyOutcome.Applied).map(r => r.rowId);
      // The server can publish a replacement summary before the approval response arrives.
      if (applied.length && updates.sameSession()) useWorkspace.getState().bumpRecordDataRevision();
      if (!updates.current()) return;
      const kept = results.filter(r => r.outcome === ApplyOutcome.Kept).map(r => r.rowId);
      if (kept.length) updates.resolve(group, kept);
      if (applied.length) {
        updates.resolve(group, applied);
        toast.success(tr("registry-applied", { count: applied.length }));
      }
      const failures: Record<string, string> = {};
      for (const result of results) {
        if (result.outcome === ApplyOutcome.Applied || result.outcome === ApplyOutcome.Kept) continue;
        failures[result.rowId] = result.outcome === ApplyOutcome.Stale ? tr("record-changed-after-load")
          : result.outcome === ApplyOutcome.NotFound ? tr("registry-missing")
          : result.outcome === ApplyOutcome.Unavailable && !result.error ? tr("ui-unavailable")
          : result.error ? translateError(result.error) : tr("error-unknown");
      }
      setFailed(current => ({ ...current, ...failures }));
      setSelected([]);
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setBusy(false);
    }
  });

  return <>
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto font-medium">{profile} / {table} · {link}</h2>
      <Button variant="outline" disabled={busy || !chosen.length} onClick={() => void apply(chosen, true)}>
        {tr("registry-keep")}
      </Button>
      <Button disabled={busy || !chosen.length} onClick={() => void apply(chosen)}>
        {tr("registry-accept-selected", { count: chosen.length })}
      </Button>
    </div>
    <p className="text-sm text-muted-foreground">{tr("registry-help")}</p>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {busy && <LoadingStatus label={tr("msg-working")} />}
    <div className="shrink-0 rounded-md border">
      <Table>
        <TableHeader><TableRow>
          <TableHead className="w-10"><Checkbox aria-label={tr("admin-reindex-select-page")}
            disabled={busy || !available.length}
            checked={chosen.length ? chosen.length === available.length ? true : "indeterminate" : false}
            onCheckedChange={checked => setSelected(checked === true ? available.map(row => row.rowId) : [])} /></TableHead>
          <TableHead>{link}</TableHead><TableHead>{tr("registry-changes")}</TableHead>
        </TableRow></TableHeader>
        <TableBody>{rows.map(row => {
          const company = row.link.effective?.data;
          const checked = chosen.includes(row);
          const draft = hasRecordDraft(buffers, profile, table, row.rowId);
          return <Fragment key={row.rowId}><TableRow data-state={checked ? "selected" : undefined}>
            <TableCell><Checkbox disabled={busy || !available.includes(row)} checked={checked}
              aria-label={(company?.name ?? "") + " #" + row.rowId}
              onCheckedChange={value => setSelected(ids => value === true ? [...ids, row.rowId] : ids.filter(id => id !== row.rowId))} /></TableCell>
            <TableCell className="whitespace-normal">
              <button type="button" className="text-left font-medium text-primary-text hover:underline"
                aria-expanded={inScope && opened === row.rowId} onClick={() => void toggle(row.rowId)}>
                {company?.name} · #{row.rowId}
              </button>
              <div className="text-xs text-muted-foreground">{sourceName(row.source)} · {company?.registration_number}</div>
              <Button type="button" size="sm" variant="outline" className="mt-2" disabled={busy} onClick={() => void openRecord(row.rowId)}>
                {tr("accounting-edit-records")}
              </Button>
            </TableCell>
            <TableCell className="whitespace-normal">
              {comparison(group, row)}
              {draft && <p className="text-warning-text">{tr("record-buffer-unsaved")}</p>}
              {failed[row.rowId] && <p className="text-destructive-text">{failed[row.rowId]} {tr("common-refresh")}</p>}
            </TableCell>
          </TableRow>
          {inScope && detail === row && <TableRow><TableCell colSpan={3} className="space-y-3 whitespace-normal p-4">
            <h3 className="font-medium">{company?.name} · #{detail.rowId}</h3>
            <RecordEditor key={detail.rowId} comparison={{ profile, table, rowId: detail.rowId }} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" disabled={busy || !available.includes(detail)} onClick={() => void apply([detail], true)}>{tr("registry-keep")}</Button>
              <Button disabled={busy || !available.includes(detail)} onClick={() => void apply([detail])}>{tr("registry-accept")}</Button>
            </div>
          </TableCell></TableRow>}
          </Fragment>;
        })}</TableBody>
      </Table>
    </div>
    <div className="text-xs text-muted-foreground"><CompanyAttribution sources={[...new Set(rows.map(row => row.source))]} /></div>
  </>;
}
