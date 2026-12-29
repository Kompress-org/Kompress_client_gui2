import { useEffect, useState } from "react";
import { Check, PackageOpen } from "lucide-react";
import { translate as tr, translateError, translateRefusal } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { warehouseDispatch, type DispatchState, type Order, type Refusal } from "./api";

// Only enum ledgers can hold the dispatch state. The server identifies the configured table.
export function dispatchCandidate(modules: readonly string[], columns?: { enum_options?: string[] }[]) {
  return modules.includes("warehouse_dispatch") && !!columns?.some(column => column.enum_options?.length);
}

export function DispatchControl({ state, disabled, pending, onIssue }: {
  state: DispatchState; disabled: boolean; pending: boolean; onIssue: () => void;
}) {
  if (state === "Unavailable") return null;
  const issued = state === "Issued";
  return <Button type="button" size="sm" variant={issued ? "outline" : "default"}
    disabled={disabled || pending || state !== "Ready"} aria-busy={pending} onClick={onIssue}>
    {issued ? <Check aria-hidden /> : <PackageOpen aria-hidden />}
    {issued ? tr("warehouse-issued") : pending ? tr("warehouse-issuing") : tr("warehouse-issue")}
  </Button>;
}

export function DispatchDifferences({ refusal }: { refusal: Refusal }) {
  const shortage = refusal.outcome === "Shortage";
  return <Table>
    <TableHeader><TableRow>
      <TableHead>{tr("warehouse-product")}</TableHead>
      <TableHead>{tr("warehouse-card")}</TableHead>
      <TableHead className="text-right">{tr("warehouse-required")}</TableHead>
      <TableHead className="text-right">{shortage ? tr("warehouse-on-hand") : tr("warehouse-already-issued")}</TableHead>
      <TableHead className="text-right">{shortage ? tr("warehouse-missing") : tr("warehouse-difference")}</TableHead>
    </TableRow></TableHeader>
    <TableBody>{refusal.discrepancies.map(row => <TableRow key={row.cardId}>
      <TableCell><bdi>{row.product}</bdi></TableCell>
      <TableCell><bdi>{row.card || "#" + row.cardId}</bdi></TableCell>
      <TableCell className="text-right tabular-nums">{row.required}</TableCell>
      <TableCell className="text-right tabular-nums">{row.available}</TableCell>
      <TableCell className="text-right font-semibold tabular-nums">{row.missing}</TableCell>
    </TableRow>)}</TableBody>
  </Table>;
}

type Lookup = { epoch: number; state: DispatchState } | { epoch: number; error: string };

export function DispatchButton({ order, epoch, disabled, onBusy, onIssued }: {
  order: Order; epoch: number; disabled: boolean;
  onBusy: (busy: boolean) => void; onIssued: (current: boolean) => Promise<void>;
}) {
  const { profile, table, id, revision } = order;
  const [lookup, setLookup] = useState<Lookup>();
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [confirmedAt, setConfirmedAt] = useState<number>();
  const [refusal, setRefusal] = useState<Refusal>();
  const [error, setError] = useState("");
  const guard = useActionGuard(profile, table, id, revision);
  useEffect(() => {
    let active = true;
    void warehouseDispatch.status({ profile, table, id, revision }).then(state => {
      if (active) setLookup({ epoch, state });
    }, cause => {
      if (active) setLookup({ epoch, error: translateError(cause) });
    });
    return () => { active = false; };
  }, [profile, table, id, revision, epoch, attempt]);

  const current = lookup?.epoch === epoch ? lookup : undefined;
  const issued = confirmedAt === epoch;
  const state = issued ? "Issued" : current && "state" in current ? current.state : undefined;
  function issue() {
    if (disabled || pending || state !== "Ready") return;
    void guard(async isCurrent => {
      setPending(true);
      onBusy(true);
      setError("");
      try {
        const result = await warehouseDispatch.issue(order);
        if (result.outcome === "Issued" || result.outcome === "AlreadyIssued") {
          if (isCurrent()) setConfirmedAt(epoch);
          await onIssued(isCurrent());
        } else if (isCurrent()) {
          setRefusal(result);
        }
      } catch (cause) {
        if (isCurrent()) setError(translateRefusal(cause));
      } finally {
        if (isCurrent()) setPending(false);
        onBusy(false);
      }
    });
  }

  if (state === "Unavailable" || (!current && !issued && !refusal && !pending)) return null;
  return <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
    {state && <DispatchControl state={state} pending={pending} disabled={disabled} onIssue={issue} />}
    {current && "error" in current && !issued && <>
      <ErrorAlert className="w-auto">{current.error}</ErrorAlert>
      <Button type="button" size="sm" variant="outline" onClick={() => {
        setLookup(undefined);
        setAttempt(count => count + 1);
      }}>{tr("common-retry")}</Button>
    </>}
    {error && <ErrorAlert className="w-auto">{error}</ErrorAlert>}
    {refusal && <Dialog open onOpenChange={open => { if (!open) setRefusal(undefined); }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{tr("warehouse-refused")}</DialogTitle>
          <DialogDescription>{tr("warehouse-no-issue")}</DialogDescription>
        </DialogHeader>
        <DispatchDifferences refusal={refusal} />
        <p className="text-sm">{refusal.outcome === "Shortage" ? tr("warehouse-restock") : tr("warehouse-review-issues")}</p>
        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>}
  </div>;
}
