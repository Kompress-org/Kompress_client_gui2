import type { RowRevision } from "@/records/lib/rowRevision";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronDown, LockKeyhole, ArchiveRestore } from "lucide-react";
import { toast } from "sonner";
import { translate as tr, translateError } from "@/i18n";
import type { RetiredRecord } from "@/shared/api/generated/types/desktop/record_actions";
import { call } from "@/shared/api/transport";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { LedgerCorrectionDialog } from "./LedgerCorrectionDialog";
import { unlockWithReview } from "./OwnerMoveReview";
import { completed, previewed } from "@/records/lib/ownerMoves";
import { deliveryInfo, lockedColumns, protectedWithoutManualLock, RecordDelivery, restricted, type LockedColumns, type RecordAction, type RecordStatus } from "@/records/lib/lifecycle";

type Choice = { id: string; revision: string; action: RecordAction };

export function useRecordStatus(profile: string, table: string, id: string, revision: RowRevision, epoch: number) {
  const key = JSON.stringify([profile, table, id, revision, epoch]);
  const [result, setResult] = useState<{ key: string; row?: RecordStatus; error?: string }>();
  useEffect(() => {
    if (!profile || !table || !id) return;
    let active = true;
    void call("record_status", { profile, table, id }).then(row => {
      if (!active) return;
      const stale = row.supported && revision !== "0" && row.revision !== revision;
      // Settlement can advance the revision before the form reloads. Show the
      // delivery lock without changing the revision used to save a draft.
      const deliveryLock = restricted(row) && row.deliveryState !== RecordDelivery.None;
      setResult(stale && !deliveryLock ? { key, error: tr("row-status-stale") } : { key, row });
    }).catch(error => { if (active) setResult({ key, error: translateError(error) }); });
    return () => { active = false; };
  }, [profile, table, id, revision, key]);
  return result?.key === key ? result : undefined;
}

const NOTHING_LOCKED: LockedColumns = new Map();

/** What other records fill in on this one. Between two answers the last one stays, so a field does not open for a moment. */
export function useLockedColumns(record: string, status?: RecordStatus): LockedColumns {
  const last = useRef<{ record: string; status: RecordStatus; columns: LockedColumns } | null>(null);
  if (status && last.current?.status !== status) last.current = { record, status, columns: lockedColumns(status) };
  return last.current?.record === record ? last.current.columns : NOTHING_LOCKED;
}

/** The same for the row under the grid's cursor. Moving through the rows asks only about the one it stops on. */
export function useRowLocks(profile: string, table: string, id: string, revision: RowRevision, epoch: number): LockedColumns {
  const [rested, setRested] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setRested(id), 150);
    return () => window.clearTimeout(timer);
  }, [id]);
  const status = useRecordStatus(profile, table, rested === id ? id : "", revision, epoch);
  return useLockedColumns(JSON.stringify([profile, table, id]), status?.row);
}

function actionName(action: RecordAction) {
  switch (action) {
    case "add_manual_lock": return tr("row-lock");
    case "remove_manual_lock": return tr("row-unlock");
    case "retire": return tr("row-retire");
    case "restore": return tr("row-restore");
  }
}

export function DeliveryNotice({ status }: { status: RecordStatus }) {
  const info = deliveryInfo(status.deliveryState);
  const uncertain = status.deliveryState === RecordDelivery.SendAgain || status.deliveryState === RecordDelivery.Unknown;
  const reason = !uncertain && status.deliveryReason;
  if (!info || (!info.notice && !reason)) return null;
  return <FeedbackAlert tone={info.tone} className="max-h-[30dvh] shrink-0 overflow-auto">
    {reason && <bdi>{translateError(reason)}</bdi>}
    {info.notice && <p>{tr(info.notice)}</p>}
  </FeedbackAlert>;
}

export function statusLabel(row: RecordStatus) {
  if (row.inherited) return tr(row.ownerRetired ? "row-retired-by" : "row-locked-by", {
    owner: row.ownerTable && row.ownerId ? row.ownerTable + " #" + row.ownerId : tr("row-owner"),
  });
  if (row.lockState === "sealed") return tr("row-sealed");
  if (row.retired) return tr("row-retired");
  if (row.lockState === "locked") return tr(row.manual ? "row-locked" : "row-workflow-lock");
  return tr("row-editable");
}

export function RecordLifecycle({ profile, table, id, status, statusError, disabled, canUpdate, canCorrect, onCopiedFields, onBusy, onChange, onOpen }: {
  profile: string; table: string; id: string; status?: RecordStatus; statusError?: string;
  disabled: boolean; canUpdate: boolean; canCorrect: boolean; onBusy: (busy: boolean) => void;
  onCopiedFields?: () => void;
  onChange: (id?: string) => Promise<void>; onOpen: (id: string) => void;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [choice, setChoice] = useState<Choice>();
  const [reason, setReason] = useState("");
  const [correcting, setCorrecting] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [rows, setRows] = useState<RetiredRecord[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);

  async function list(after?: string) {
    setLoading(true);
    setError("");
    try {
      const page = await call("list_retired_records", { profile, table, after: after ?? null });
      setRows(old => after ? [...old, ...page.rows] : page.rows);
      setMore(page.more);
    } catch (cause) {
      setError(translateError(cause));
    } finally { setLoading(false); }
  }

  function review(next: Choice) {
    setChoice(next);
    setReason("");
    setError("");
  }

  async function apply() {
    if (!choice || running.current || disabled || !canUpdate) return;
    running.current = true;
    onBusy(true);
    setError("");
    try {
      const args = { profile, table, ...choice, reason };
      const save = async (reviewToken: string | null) => completed(await call("change_record_status", { ...args, reviewToken }));
      if (choice.action === "remove_manual_lock" || choice.action === "restore") {
        setChoice(undefined);
        setBrowsing(false);
        const after = await unlockWithReview(table, choice.id, save,
          async () => previewed(await call("change_record_status", { ...args, reviewToken: "" })));
        if (!after) return;
        if (protectedWithoutManualLock(choice.action, after)) toast.info(tr("row-still-protected", { state: statusLabel(after) }));
      } else {
        await save(null);
      }
      setChoice(undefined);
      setBrowsing(false);
      await onChange(choice.action === "retire" ? undefined : choice.id);
    } catch (cause) {
      setChoice(choice);
      setError(translateError(cause));
    } finally {
      running.current = false;
      onBusy(false);
    }
  }

  if (status && !status.supported) return null;
  const actions = status && canUpdate ? status.availableActions : [];
  const delivery = status && deliveryInfo(status.deliveryState);
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" className="h-7 max-w-64" variant={restricted(status) ? "secondary" : "ghost"} size="sm" disabled={disabled}>
          {restricted(status) && <LockKeyhole className="size-3.5" />}
          <span className="truncate">{status ? statusLabel(status) : tr("row-options")}</span><ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {statusError && <p className="max-w-64 p-2 text-sm text-destructive">{statusError}</p>}
        {status && actions.map(action => <DropdownMenuItem key={action} onSelect={() => review({ id, revision: status.revision, action })}>
          {actionName(action)}
        </DropdownMenuItem>)}
        {onCopiedFields && <DropdownMenuItem onSelect={onCopiedFields}>{tr("copied-fields-title")}</DropdownMenuItem>}
        {canCorrect && canUpdate && status?.dynamic && !restricted(status) && id &&
          <DropdownMenuItem onSelect={() => setCorrecting(true)}>{tr("correction-move")}</DropdownMenuItem>}
        {actions.length > 0 && <DropdownMenuSeparator />}
        <DropdownMenuItem onSelect={() => { setRows([]); setMore(false); setBrowsing(true); void list(); }}>
          <ArchiveRestore />{tr("row-browse-retired")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {delivery && <Badge variant="outline" className={delivery.tone === "warning" ? "border-warning-text text-warning-text" : ""}>
      {(status?.deliveryState === RecordDelivery.Refused || status?.deliveryState === RecordDelivery.NotSent) && tr("einvoicing-last-attempt") + " · "}
      {tr(delivery.label)}
    </Badge>}
    {correcting && <LedgerCorrectionDialog profile={profile} table={table} id={id} onBusy={onBusy}
      onClose={() => setCorrecting(false)} onChange={onChange} />}
    <Dialog open={browsing || !!choice} onOpenChange={open => {
      if (!open && !running.current) { setBrowsing(false); setChoice(undefined); }
    }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{choice ? actionName(choice.action) : tr("row-browse-retired")}</DialogTitle>
          <DialogDescription>{table}{choice && " #" + choice.id}</DialogDescription>
        </DialogHeader>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {choice ? <>
          <p className="text-sm">{choice.action === "remove_manual_lock" ? tr("row-unlock-detail") : choice.action === "restore" ? tr("row-restore-detail")
            : choice.action === "retire" ? tr("row-retire-detail") : tr("row-lock-detail")}</p>
          <label className="space-y-1 text-sm">{tr("row-reason")}
            <Input value={reason} onChange={event => setReason(event.target.value)} />
          </label>
          <DialogFooter>
            <Button variant="outline" type="button" disabled={disabled} onClick={() => { setChoice(undefined); setError(""); }}>
              {tr("common-cancel")}
            </Button>
            <Button type="button" disabled={disabled} onClick={() => void apply()}>
              {actionName(choice.action)}
            </Button>
          </DialogFooter>
        </> : <>
          {!loading && !error && !rows.length && <p className="text-sm text-muted-foreground">{tr("row-no-retired")}</p>}
          {rows.map(row => <div key={row.id} className="flex items-center justify-between gap-3 border-b pb-2">
            <button type="button" disabled={disabled} className="min-w-0 text-left text-sm hover:underline"
              onClick={() => { setBrowsing(false); onOpen(row.id); }}>
              <span className="block truncate">#{row.id} {row.label.join(" · ")}</span>
              <span className="text-xs text-muted-foreground">{formatLocalDateTime(row.at, "minute")}</span>
            </button>
            {row.ownerRetired ? <span className="text-sm">{tr("row-retired-by", { owner: tr("row-owner") })}</span>
              : row.sealed ? <span>{tr("row-sealed")}</span> : canUpdate &&
              <Button size="sm" variant="outline" disabled={disabled} onClick={() => review({ id: row.id, revision: row.revision, action: "restore" })}>
                {tr("row-restore")}
              </Button>}
          </div>)}
          {loading && <span role="status">{tr("gui-working")}</span>}
          {more && <Button variant="outline" disabled={loading} onClick={() => void list(rows[rows.length - 1]?.id)}>{tr("gui-more")}</Button>}
        </>}
      </DialogContent>
    </Dialog>
  </>;
}
