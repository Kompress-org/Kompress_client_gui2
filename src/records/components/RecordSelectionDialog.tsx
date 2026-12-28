import { useRecordFormatting } from "@/records/useRecordFormatting";
import { useEffect, useRef, useState } from "react";
import { recordsApi } from "@/records/api";
import { translate as tr, translateError } from "@/i18n";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { uiText } from "@/shared/utils/uiText";

type RecordRow = { id: string; data: Record<string, unknown> };
const PAGE_SIZE = 20;
const valueText = (value: unknown): string => value == null ? "—" : typeof value === "object" ? JSON.stringify(value) : String(value);

export function RecordSelectionDialog({ open, onOpenChange, profile, table, selected, onApply, title, description, limit, required = false }: {
  open: boolean; onOpenChange: (open: boolean) => void; profile: string; table: string;
  selected: Record<string, string>; onApply: (selection: Record<string, string>) => void;
  title: string; description: string; limit: number; required?: boolean;
}) {
  const recordFormatting = useRecordFormatting(profile);
  const [selection, setSelection] = useState(selected);
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [page, setPage] = useState(0);
  const [displayedPage, setDisplayedPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);

  useEffect(() => {
    if (open) { setSelection(selected); setPage(0); }
  }, [open, selected]);

  useEffect(() => {
    setRows([]);
    setTotal(0);
    setDisplayedPage(0);
  }, [open, profile, table]);

  useEffect(() => {
    const request = ++generation.current;
    if (!open || !table) return;
    setBusy(true);
    setError("");
    void (async () => {
      try {
        const count = await recordsApi.getRecordCount(profile, table);
        if (generation.current !== request) return;
        const results = await Promise.allSettled(Array.from({ length: Math.max(0, Math.min(PAGE_SIZE, count - page * PAGE_SIZE)) },
          (_, index) => recordsApi.getRecordAtPosition(profile, table, page * PAGE_SIZE + index + 1)));
        if (generation.current !== request) return;
        const loaded: RecordRow[] = [];
        for (const result of results) {
          if (result.status === "rejected") throw result.reason;
          const row = result.value?.row ?? result.value;
          const data = row?.data ?? {};
          const id = normalizeRecordId(data.id ?? row?.id);
          if (!id) throw new Error(tr("admin-reindex-page-changed"));
          if (!loaded.some((candidate) => candidate.id === id)) loaded.push({ id, data });
        }
        setTotal(count);
        setDisplayedPage(page);
        setRows(loaded);
      } catch (cause) {
        if (generation.current === request) {
          setRows([]);
          setDisplayedPage(page);
          setError(translateError(cause));
        }
      } finally {
        if (generation.current === request) setBusy(false);
      }
    })();
    return () => { generation.current += 1; };
  }, [open, profile, table, page]);

  const columns = [...new Set(rows.flatMap((row) => Object.keys(row.data)))].filter((key) => !["id", "row_revision"].includes(key));
  const label = (row: RecordRow) => columns.slice(0, 3).map((key) => valueText(row.data[key])).join(" · ");
  const allSelected = rows.length > 0 && rows.every((row) => row.id in selection);
  const selectionCount = Object.keys(selection).length;
  function toggle(row: RecordRow, checked: boolean) {
    setSelection((current) => {
      const next = { ...current };
      if (checked) next[row.id] = label(row); else delete next[row.id];
      return next;
    });
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex h-[85dvh] flex-col sm:max-w-5xl">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{profile} / {table} · {description}</DialogDescription>
      </DialogHeader>
      <div className="flex items-center justify-between gap-2 max-md:flex-wrap">
        <span className="text-sm">{tr("admin-reindex-selection-count", { count: selectionCount })}</span>
        <Button variant="ghost" disabled={!selectionCount} onClick={() => setSelection({})}>{tr("admin-reindex-clear-selection")}</Button>
      </div>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <div key={displayedPage} className="min-h-48 flex-1 overflow-auto rounded-md border" aria-busy={busy} inert={busy && rows.length > 0}>
        {busy && !rows.length ? <LoadingStatus className="min-h-48 justify-center" label={tr("msg-working")} /> : <Table>
          <TableHeader><TableRow>
            <TableHead className="w-10"><Checkbox aria-label={tr("admin-reindex-select-page")} checked={allSelected ? true : rows.some((row) => row.id in selection) ? "indeterminate" : false} disabled={!rows.length} onCheckedChange={(checked) => setSelection((current) => {
              const next = { ...current };
              for (const row of rows) { if (checked === true) next[row.id] = label(row); else delete next[row.id]; }
              return next;
            })} /></TableHead>
            <TableHead>{tr("record-go-to-id")}</TableHead>
            {columns.map((column) => <TableHead key={column} className="whitespace-nowrap">{column}</TableHead>)}
          </TableRow></TableHeader>
          <TableBody>
            {rows.map((row) => <TableRow key={row.id} data-state={row.id in selection ? "selected" : undefined} className="cursor-pointer" onClick={() => toggle(row, !(row.id in selection))}>
              <TableCell onClick={(event) => event.stopPropagation()}><Checkbox checked={row.id in selection} aria-label={label(row) || tr("admin-reindex-select-record")} onCheckedChange={(checked) => toggle(row, checked === true)} /></TableCell>
              <TableCell className="tabular-nums">{row.id}</TableCell>
              {columns.map((column) => <TableCell key={column} className="max-w-xs truncate" title={recordFormatting.field(table, column, valueText(row.data[column]))}>{recordFormatting.field(table, column, valueText(row.data[column]))}</TableCell>)}
            </TableRow>)}
            {!rows.length && !error && <TableRow><TableCell colSpan={columns.length + 2} className="h-48 text-center text-muted-foreground">{tr("admin-reindex-no-records")}</TableCell></TableRow>}
          </TableBody>
        </Table>}
      </div>
      <div className="flex items-center justify-between gap-2 max-md:flex-wrap">
        <Button variant="outline" disabled={busy || page === 0} onClick={() => setPage((current) => current - 1)}>{tr("admin-reindex-previous-page")}</Button>
        <span className={uiText.help} role="status">
          {busy && <span className="sr-only">{tr("msg-working")}</span>}
          <span aria-hidden={busy}>{tr("admin-reindex-page", { page: displayedPage + 1, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) })}</span>
        </span>
        <Button variant="outline" disabled={busy || (page + 1) * PAGE_SIZE >= total} onClick={() => setPage((current) => current + 1)}>{tr("admin-reindex-next-page")}</Button>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{tr("common-cancel")}</Button>
        <Button disabled={selectionCount > limit || (required && !selectionCount)} onClick={() => { onApply(selection); onOpenChange(false); }}>{tr("admin-reindex-use-selection", { count: selectionCount })}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
