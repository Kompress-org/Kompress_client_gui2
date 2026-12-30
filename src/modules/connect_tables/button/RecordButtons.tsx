import { useEffect, useState } from "react";
import { Check, LoaderCircle, Play } from "lucide-react";
import { translate as tr, translateError, translateRefusal } from "@/i18n";
import type { RowRevision } from "@/records/lib/rowRevision";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { requestConfirm } from "@/shared/utils/confirmService";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { ButtonOutcome, ButtonState, connectApi, type ButtonResult, type Connection } from "../api";
import { useYearConnections } from "../useYearConnections";

const runsFromButton = ({ button }: Connection) => !!button;

type SavedRecord = {
  source: string; revision: RowRevision;
  /** Changes with every saved row, such as goods that came in after a refusal. */
  epoch: number;
  beforeRun: (resume: () => void) => boolean;
  disabled: boolean; onBusy: (busy: boolean) => void; onDone: (current: boolean) => Promise<void>;
};

/** The connections of the open year available on this saved record. The server decides what each of them may do. */
export function RecordButtons({ profile, table, id, revision, ...record }: Omit<SavedRecord, "source" | "revision"> & {
  profile: string; table: string; id: string; revision: RowRevision;
}) {
  const connections = useYearConnections(true, runsFromButton);
  return connections.filter(item => item.profile === profile && item.source.name === table).map(connection =>
    <RunButton key={`${connection.name}/${id}`} connection={connection} source={id} revision={revision} {...record} />);
}

function RunButton({ connection, source, revision, epoch, disabled, beforeRun, onBusy, onDone }: SavedRecord & { connection: Connection }) {
  const { profile, name } = connection;
  const key = `${revision}/${epoch}`;
  const [shown, setShown] = useState<{ key: string; state: ButtonState }>();
  const [pending, setPending] = useState(false);
  const [refusal, setRefusal] = useState<ButtonResult>();
  const [error, setError] = useState("");
  const guardWrite = useActionGuard(profile, name, source);
  useEffect(() => {
    let active = true;
    setError("");
    void connectApi.button({ profile, connection: name, source, revision }).then(({ state }) => {
      if (active) setShown({ key, state });
    }, cause => {
      if (active) setError(translateError(cause));
    });
    return () => { active = false; };
  }, [profile, name, source, revision, key]);

  const ready = shown?.key === key && shown.state === ButtonState.Ready;
  // Starting the write disables the form. Only the approval depends on its eligibility.
  const guardApproval = useActionGuard(connection, source, key, ready, disabled);
  function press() {
    if (!ready || disabled || pending || beforeRun(press)) return;
    void guardApproval(async eligible => {
      if (connection.button?.stock) {
        const approved = await requestConfirm({
          title: tr("connect-button-confirm-title"),
          description: tr("connect-button-confirm-description"),
          confirmLabel: tr("connect-button-confirm-issue"),
          cancelLabel: tr("common-cancel"),
          destructive: true,
        });
        if (!approved) return;
        if (!eligible()) {
          setError(tr("connect-button-confirm-stale"));
          return;
        }
      }
      await write();
    });
  }

  function write() {
    return guardWrite(async isCurrent => {
      setPending(true);
      setError("");
      onBusy(true);
      try {
        const result = await connectApi.press({ profile, connection: name, source, revision });
        if (result.outcome === ButtonOutcome.Completed) {
          setShown({ key, state: ButtonState.Done });
          await onDone(isCurrent());
        } else setRefusal(result);
      } catch (cause) {
        setError(translateRefusal(cause));
      } finally {
        setPending(false);
        onBusy(false);
      }
    });
  }

  const visible = !!shown && shown.state !== ButtonState.Unspecified && shown.state !== ButtonState.Hidden;
  if (!connection.button || !visible && !error) return null;
  const done = shown?.state === ButtonState.Done;
  return <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
    {visible && <Button type="button" size="sm" variant={done ? "outline" : "default"} title={name}
      className="h-auto min-h-8 max-w-full whitespace-normal [overflow-wrap:anywhere]"
      disabled={disabled || pending || !ready} aria-busy={pending} onClick={press}>
      {pending ? <LoaderCircle aria-hidden className="animate-spin" /> : done ? <Check aria-hidden /> : <Play aria-hidden />}
      <bdi>{done ? connection.button.done_label : connection.button.label}</bdi>
    </Button>}
    {error && <ErrorAlert className="w-auto">{error}</ErrorAlert>}
    {refusal && <StockRefusal result={refusal} onClose={() => setRefusal(undefined)} />}
  </div>;
}

function StockRefusal({ result, onClose }: { result: ButtonResult; onClose: () => void }) {
  const shortage = result.outcome === ButtonOutcome.Shortage;
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{tr("connect-button-refused")}</DialogTitle>
        <DialogDescription>{tr("connect-button-nothing")}</DialogDescription>
      </DialogHeader>
      <Table>
        <TableHeader><TableRow>
          <TableHead>{tr("connect-button-item")}</TableHead>
          <TableHead className="text-right">{tr("connect-button-required")}</TableHead>
          <TableHead className="text-right">{tr(shortage ? "connect-button-available" : "connect-button-taken")}</TableHead>
          <TableHead className="text-right">{tr(shortage ? "connect-button-missing" : "connect-button-difference")}</TableHead>
        </TableRow></TableHeader>
        <TableBody>{result.differences.map(row => <TableRow key={row.item}>
          <TableCell className="whitespace-normal [overflow-wrap:anywhere]"><bdi>{row.display}</bdi></TableCell>
          <TableCell className="text-right tabular-nums">{row.required}</TableCell>
          <TableCell className="text-right tabular-nums">{row.available}</TableCell>
          <TableCell className="text-right font-semibold tabular-nums">{row.missing}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
      <p className="text-sm">{tr(shortage ? "connect-button-restock" : "connect-button-check")}</p>
      <DialogFooter showCloseButton />
    </DialogContent>
  </Dialog>;
}
