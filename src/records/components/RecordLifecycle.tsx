import type { RowRevision } from "@/records/lib/rowRevision";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronDown, LockKeyhole, ArchiveRestore } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { LedgerCorrectionDialog } from "./LedgerCorrectionDialog";
import { unlockWithReview } from "./OwnerMoveReview";
import { availableActions, deliveryLabels, RecordDelivery, restricted, type RecordAction, type RecordStatus } from "@/records/lib/lifecycle";

type Retired = { id: string; revision: string; at: string; label: string[]; sealed: boolean; ownerRetired: boolean };
type Choice = { id: string; revision: string; action: RecordAction };

export function useRecordStatus(profile: string, table: string, id: string, revision: RowRevision, epoch: number) {
  const key = JSON.stringify([profile, table, id, revision, epoch]);
  const [result, setResult] = useState<{ key: string; row?: RecordStatus; error?: string }>();
  useEffect(() => {
    if (!profile || !table || !id) return;
    let active = true;
    let timer: number | undefined;
    // Settlement can advance the row revision. Refresh only the lock and
    // delivery metadata, leaving the form and its edit revision untouched.
    async function read(polling: boolean) {
      if (polling && document.hidden) {
        timer = window.setTimeout(() => void read(true), 5000);
        return;
      }
      try {
        const row = await invoke<RecordStatus>("record_status", { profile, table, id });
        if (!active) return;
        const stale = row.supported && revision !== "0" && row.revision !== revision;
        const settling = row.state === "locked" && (row.deliveryState === RecordDelivery.Accepted
          || row.deliveryState === RecordDelivery.Delivered || row.deliveryState === RecordDelivery.Undelivered
          || row.deliveryState === RecordDelivery.ReceiverRefused);
        const waiting = row.deliveryState === RecordDelivery.Waiting || settling;
        const showLock = restricted(row) && (polling || waiting);
        setResult(stale && !showLock ? { key, error: tr("row-status-stale") } : { key, row });
        if (!waiting) return;
      } catch (error) {
        if (!active) return;
        if (!polling) { setResult({ key, error: translateError(error) }); return; }
      }
      timer = window.setTimeout(() => void read(true), 5000);
    }
    void read(false);
    return () => { active = false; window.clearTimeout(timer); };
  }, [profile, table, id, revision, key]);
  return result?.key === key ? result : undefined;
}

function actionName(action: RecordAction) {
  switch (action) {
    case "lock": return tr("row-lock");
    case "unlock": return tr("row-unlock");
    case "retire": return tr("row-retire");
    case "restore": return tr("row-restore");
  }
}

function lastAttempt(state: RecordDelivery) {
  return state === RecordDelivery.Refused || state === RecordDelivery.Tested;
}

export function statusLabel(row: RecordStatus) {
  if (row.inherited) return tr(row.ownerRetired ? "row-retired-by" : "row-locked-by", {
    owner: row.ownerTable && row.ownerId ? row.ownerTable + " #" + row.ownerId : tr("row-owner"),
  });
  if (row.deliveryState !== RecordDelivery.None && !lastAttempt(row.deliveryState) && !row.retired) return tr(deliveryLabels[row.deliveryState]);
  if (row.state === "sealed") return tr("row-sealed");
  if (row.retired) return tr("row-retired");
  if (row.state === "locked") return tr(row.manual ? "row-locked" : "row-workflow-lock");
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
  const [rows, setRows] = useState<Retired[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);

  async function list(after?: string) {
    setLoading(true);
    setError("");
    try {
      const page = await invoke<{ rows: Retired[]; more: boolean }>("list_retired_records", { profile, table, after: after ?? null });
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
      const save = (reviewToken: string | null) => invoke<boolean>("change_record_status", { ...args, reviewToken });
      if (choice.action === "unlock" || choice.action === "restore") {
        setChoice(undefined);
        setBrowsing(false);
        if (!await unlockWithReview(table, choice.id, save,
          () => invoke("change_record_status", { ...args, reviewToken: "" }))) return;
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
  const actions = status && canUpdate ? availableActions(status) : [];
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" className="h-7 max-w-64" variant={restricted(status) ? "secondary" : "ghost"} size="sm" disabled={disabled}>
          {restricted(status) && <LockKeyhole className="size-3.5" />}
          <span className={status?.deliveryState === RecordDelivery.ReceiverRefused
            || status?.deliveryState === RecordDelivery.Undelivered ? "truncate text-warning-text" : "truncate"}>{status ? statusLabel(status) : tr("row-options")}</span><ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {statusError && <p className="max-w-64 p-2 text-sm text-destructive">{statusError}</p>}
        {status && status.deliveryState !== RecordDelivery.None && <div className="max-w-72 space-y-1 break-words p-2 text-sm">
          {lastAttempt(status.deliveryState) && <p className="font-medium">{tr("einvoicing-last-attempt")}</p>}
          <p>{tr(deliveryLabels[status.deliveryState])}</p>
          {status.deliveryReason && <p><bdi>{translateError(status.deliveryReason)}</bdi></p>}
          {status.deliveryState === RecordDelivery.Undelivered && <p>{tr("einvoicing-give-xml")}</p>}
          {status.deliveryState === RecordDelivery.Tested && <p>{tr("einvoicing-sandbox-detail")}</p>}
          {status.state === "sealed" && <p>{tr("row-sealed")}</p>}
        </div>}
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
          <p className="text-sm">{choice.action === "restore" || choice.action === "unlock" ? tr("row-keep-frozen")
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
