import { useEffect, useState } from "react";
import { ArrowUpRight, ListTree } from "lucide-react";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError } from "@/i18n";
import type { ExactRecordTarget } from "@/records/lib/openExactRecord";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { exchangeRatesApi } from "../api";
import { appendUsagePage, refreshDraft, usageCursor, usageRecords, UsageState, type CustomRateUsage, type UsageRecord } from "../customRateUsage";
import { RefreshUsageReview } from "./RefreshUsageReview";

const stateLabels = {
  [UsageState.Editable]: "row-editable",
  [UsageState.Locked]: "row-locked",
  [UsageState.Sealed]: "row-sealed",
  [UsageState.ReadOnly]: "record-state-read-only",
} satisfies Record<UsageState, string>;

type UsageProps = { profile: string; rateId: string; onOpened: (target: ExactRecordTarget) => void; onSaved: () => void };

export function CustomRateUsageButton({ disabled, isPhone, ...props }: UsageProps & {
  disabled: boolean; isPhone: boolean;
}) {
  const permissions = useAuth(state => state.permissions);
  const session = useWorkspaceSession();
  const [openedWith, setOpenedWith] = useState<{ permissions: typeof permissions; session: typeof session }>();
  const open = !disabled && !!openedWith && openedWith.permissions === permissions && openedWith.session === session;
  const [reload, setReload] = useState(0);
  useEffect(() => { if (disabled) setOpenedWith(undefined); }, [disabled]);
  return <Dialog open={open} onOpenChange={value => setOpenedWith(value ? { permissions, session } : undefined)}>
    <DialogTrigger asChild>
      <Button type="button" variant="outline" size={isPhone ? "icon" : "sm"} disabled={disabled}
        title={tr("fx-usage-title")} aria-label={tr("fx-usage-title")}>
        <ListTree />{!isPhone && tr("fx-usage-title")}
      </Button>
    </DialogTrigger>
    {open && <UsageDialog key={reload} {...props}
      onClose={() => setOpenedWith(undefined)} onReload={() => setReload(value => value + 1)} />}
  </Dialog>;
}

function UsageDialog({ profile, rateId, onClose, onReload, onOpened, onSaved }: UsageProps & {
  onClose: () => void; onReload: () => void;
}) {
  const buffers = useWorkspace(state => state.recordBuffers);
  const [previous, setPrevious] = useState<CustomRateUsage>();
  const [data, setData] = useState<CustomRateUsage>();
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(new Set<string>());
  const [review, setReview] = useState<UsageRecord[]>();
  const loading = data === previous && !error;
  useEffect(() => {
    let active = true;
    exchangeRatesApi.listCustomRateUsage(profile, rateId, usageCursor(previous))
      .then(page => { if (active) setData(appendUsagePage(previous, page)); })
      .catch(cause => {
        if (!active) return;
        setData(undefined);
        setError(translateError(cause));
      });
    return () => { active = false; };
  }, [profile, rateId, previous]);

  if (review && data) return <RefreshUsageReview rows={review} rateId={rateId} version={data.current_rate_version}
    onReload={onReload} onClose={onClose} onSaved={onSaved} />;

  const records = data ? usageRecords(profile, data) : [];
  const available = records.filter(row => row.refresh.length && !refreshDraft(buffers, row, rateId));
  const chosen = available.filter(row => selected.has(row.key));
  function openRecord(row: UsageRecord) {
    const { target } = row;
    const workspace = useWorkspace.getState();
    if (workspace.selectedProfile !== profile || refreshDraft(workspace.recordBuffers, row, rateId)) return;
    if (!workspace.openExactRecord(profile, target.table, target.id)) {
      setError(tr("msg-cannot-open-the-selected-record"));
      return;
    }
    onClose();
    onOpened(target);
  }

  return <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-3xl">
    <DialogHeader>
      <DialogTitle className="pr-5 [overflow-wrap:anywhere]">{tr("fx-usage-title")} · {profile} #{rateId}
        {data && <> · {tr("dynamic-v-version", { version: data.current_rate_version })}</>}
      </DialogTitle>
      <DialogDescription>{tr("fx-usage-help")}</DialogDescription>
    </DialogHeader>
    {data && <div className="space-y-1 text-sm" aria-live="polite">
      <p className="font-medium">{tr(data.has_more ? "fx-usage-loaded" : "fx-usage-counts", {
        records: records.length, amounts: records.reduce((sum, row) => sum + row.amounts.filter(amount => amount.amount_column).length, 0),
      })}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
        {Object.values(UsageState).map(state => <span key={state}>
          {tr(stateLabels[state])} <strong className="text-foreground">{records.filter(row => row.state === state).length}</strong>
        </span>)}
      </div>
    </div>}
    {!!available.length && !error && <label className="flex items-center gap-2 text-sm">
      <Checkbox checked={chosen.length === available.length ? true : chosen.length ? "indeterminate" : false}
        disabled={loading} onCheckedChange={value => setSelected(new Set(value === true ? available.map(row => row.key) : []))} />
      {tr("fx-usage-select", { count: available.length })}
    </label>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    <div className="min-h-0 overflow-y-auto text-sm [overflow-wrap:anywhere]">
      {data && !records.length && !data.has_more && <p className="text-muted-foreground">{tr("fx-usage-empty")}</p>}
      <ul className="divide-y">
        {records.map(row => {
          const draft = refreshDraft(buffers, row, rateId);
          return <li key={row.key} className="grid gap-2 py-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 self-start">
              {row.refresh.length && !error ? <Checkbox aria-label={`${row.table_name} #${row.record_id}`} className="self-center"
                disabled={loading || !!draft} checked={!draft && selected.has(row.key)}
                onCheckedChange={value => setSelected(keys => {
                  const next = new Set(keys);
                  if (value === true) next.add(row.key);
                  else next.delete(row.key);
                  return next;
                })} />
                : !!available.length && !error && <span className="size-4" />}
              <Button type="button" size="sm" variant="link" disabled={!!draft} onClick={() => openRecord(row)}
                className="h-auto min-w-0 max-w-full justify-start whitespace-normal p-0 text-left has-[>svg]:px-0">
                <span>{row.table_name} #{row.record_id}</span><ArrowUpRight />
              </Button>
              <Badge variant="secondary">{tr(stateLabels[row.state])}</Badge>
              {draft && <span className="text-warning-text">{tr("record-buffer-unsaved")}</span>}
            </div>
            <ul className="space-y-1">
              {row.amounts.map(amount => <li key={JSON.stringify([amount.rate_column, amount.amount_column])} className="flex flex-wrap justify-between gap-x-2">
                <span>{amount.amount_column || amount.rate_column}
                  {amount.amount_column && amount.rate_column && <span className="text-muted-foreground"> · {amount.rate_column}</span>}
                  {amount.inherit_owner_rate && <> · {tr("fx-usage-inherited")}</>}
                  {!amount.inherit_owner_rate && !amount.refreshable && row.state === UsageState.Editable
                    && <> · {tr("record-state-read-only")}</>}
                </span>
                <span className={amount.custom_rate_version === data?.current_rate_version ? "text-muted-foreground" : "font-medium text-warning-text"}>
                  {tr("dynamic-v-version", { version: amount.custom_rate_version })}
                </span>
              </li>)}
            </ul>
          </li>;
        })}
      </ul>
      {loading && <p role="status">{tr("common-loading")}</p>}
    </div>
    <DialogFooter>
      <RefreshButton className="sm:mr-auto" label={tr("fx-usage-reload")} loading={loading} onRefresh={onReload} />
      {data?.has_more && !error && <Button type="button" variant="outline" disabled={loading} onClick={() => setPrevious(data)}>
        {tr("gui-load-more")}
      </Button>}
      <Button type="button" variant="outline" onClick={onClose}>{tr("import-progress-done-close")}</Button>
      {!!available.length && !error && <Button type="button" disabled={loading || !chosen.length} onClick={() => setReview(chosen)}>
        {tr("fx-usage-review", { count: chosen.length })}
      </Button>}
    </DialogFooter>
  </DialogContent>;
}
