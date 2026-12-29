import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { translate as tr, translateError, translateSystemMessage } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { mappingApi, type InvoiceMapping, type MappedColumn, type MappingTarget, type SavedMapping } from "./api";
import { MappingBlock } from "./MappingBlock";
import { changes, rowsOf } from "./state";

export function MappingEditor({ initial, target, manage }: { initial: InvoiceMapping; target: MappingTarget; manage: boolean }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const [mapping, setMapping] = useState(initial);
  const [rows, setRows] = useState(() => initial.tables.map(rowsOf));
  const [saved, setSaved] = useState<SavedMapping>();
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState("");
  const editable = manage && mapping.can_save;
  const pending = changes(mapping.tables, rows);
  const dirty = pending.length > 0;
  const discard = tr("invoice-map-discard");
  const guard = useDraftAction([rows, editable]);
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (saved || error || conflict) feedback.current?.scrollIntoView({ block: "nearest" });
  }, [saved, error, conflict]);

  function show(next: InvoiceMapping) {
    setMapping(next);
    setRows(next.tables.map(rowsOf));
    setConflict(false);
    setError("");
  }
  useEffect(() => dirty ? registerUnsavedDiscardHandler(() => show(mapping)) : undefined, [dirty, mapping]);

  function edit(index: number, next: MappedColumn[]) {
    setRows(previous => previous.map((block, i) => i === index ? next : block));
    setSaved(undefined);
    setError("");
  }
  function save() {
    if (!editable || !dirty || busy || conflict) return;
    void guard(null, async () => {
      setBusy(true);
      setError("");
      try {
        const result = await mappingApi.save(target, pending);
        show(result.mapping);
        setSaved(result);
      } catch (cause) {
        if (grpcErrorCode(cause) === ConnectionErrorCode.Aborted) setConflict(true);
        else setError(translateError(cause));
      } finally { setBusy(false); }
    });
  }
  function reload() {
    return guard(() => confirmUnsavedChanges(dirty, discard), async () => {
      setBusy(true);
      try { show(await mappingApi.read(target)); }
      catch (cause) { setError(translateError(cause)); }
      finally { setBusy(false); }
    });
  }

  return <section className="grid min-w-0 gap-4 text-sm [overflow-wrap:anywhere]" data-dirty={dirty} data-unsaved-description={discard} aria-busy={busy}>
    {mapping.example_number && <p>{tr("invoice-map-example", { number: mapping.example_number })}</p>}
    {!mapping.tables.length ? <FeedbackAlert>{tr("received-page-no-links", { year: target.year })}</FeedbackAlert>
      : !editable && <p className="text-muted-foreground">{tr("gui-read-only")}</p>}
    <fieldset disabled={busy} className="grid min-w-0 gap-4">
      {mapping.tables.map((table, i) => <MappingBlock key={JSON.stringify([table.table, table.link_column, table.revision])}
        table={table} rows={rows[i]} showLink={mapping.tables.some(other => other !== table && other.table === table.table)}
        edit={editable ? next => edit(i, next) : undefined} />)}
    </fieldset>
    {editable && mapping.tables.length > 0 && <div className="flex flex-wrap items-center gap-3">
      <p>{tr("invoice-map-effect")}</p>
      <Button disabled={!dirty || busy || conflict} onClick={save}>{tr("common-save")}</Button>
    </div>}
    {(conflict || error || saved) && <div ref={feedback} className="space-y-2">
      {conflict && <FeedbackAlert tone="warning">
        {tr("invoice-map-conflict")}<RefreshButton loading={busy} onRefresh={reload} />
      </FeedbackAlert>}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {saved && <FeedbackAlert tone="success">
        <p>{tr("invoice-map-saved", { years: saved.years.join(", ") })}</p>
        {saved.left_out.map(({ year, reason }) => <p key={year}>{tr("invoice-map-left-out", { year })} {translateSystemMessage(reason)}</p>)}
      </FeedbackAlert>}
    </div>}
  </section>;
}
