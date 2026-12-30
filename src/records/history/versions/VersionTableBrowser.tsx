import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { displayRecordCell } from "../../lib/displayRecordCell";
import { tableTitle, type VersionMember, type VersionRow, type VersionTable, type VersionTarget } from "./versionGraph";

type Page = { rows: Pick<VersionMember, "id" | "label" | "fields" | "deferred">[]; nextRowId: string | null };

export function VersionTableBrowser({ target, frozen, snapshotId, renderRow }: {
  target: VersionTarget; frozen: VersionTable; snapshotId: string; renderRow: (row: VersionRow) => ReactNode;
}) {
  const { profile, table, id } = target;
  const { tableVersionId } = frozen;
  const [cursors, setCursors] = useState<string[]>([]);
  const startRowId = cursors.at(-1);
  const [result, setResult] = useState<{ cursor?: string; page?: Page; error?: string }>();
  const [row, setRow] = useState<VersionRow>();
  useEffect(() => {
    let cancelled = false;
    void invoke<Page>("read_version_rows", { profile, table, id, snapshotId, tableVersionId, startRowId }).then(
      page => { if (!cancelled) setResult({ cursor: startRowId, page }); },
      error => { if (!cancelled) setResult({ cursor: startRowId, error: translateError(error) }); },
    );
    return () => { cancelled = true; };
  }, [profile, table, id, snapshotId, tableVersionId, startRowId]);

  if (row) return <>
    <Button type="button" className="justify-self-start" size="sm" variant="outline" onClick={() => setRow(undefined)}>
      <ArrowLeft />{tableTitle(frozen)}
    </Button>
    {renderRow(row)}
  </>;
  const current = result?.cursor === startRowId ? result : undefined;
  const next = current?.page?.nextRowId;
  return (
    <section className="grid min-w-0 gap-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" size="sm" variant="outline" disabled={!cursors.length}
          onClick={() => setCursors(cursors.slice(0, -1))}>{tr("reports-previous-page")}</Button>
        <span>{tr("errors-page", { page: cursors.length + 1 })}</span>
        <Button type="button" size="sm" variant="outline" disabled={!next}
          onClick={() => next && setCursors([...cursors, next])}>{tr("reports-next-page")}</Button>
      </div>
      {current?.error ? <ErrorAlert>{current.error}</ErrorAlert>
        : !current?.page ? <p>{tr("common-loading")}</p>
        : !current.page.rows.length ? <p className="text-muted-foreground">{tr("msg-empty-table")}</p>
        : <div className="grid min-w-0 divide-y rounded-md border">
          {current.page.rows.map(item => (
            <button type="button" key={item.id} className="grid min-w-0 gap-1 p-3 text-left hover:bg-muted"
              onClick={() => setRow({ tableVersionId, rowId: item.id, relationPath: [] })}>
              <span className="truncate font-medium">{["#" + item.id, ...item.label].join(" · ")}</span>
              <span className="truncate text-xs text-muted-foreground">
                {item.deferred ? tr("version-large-row") : item.fields.slice(0, 3).map(field =>
                  field.name + ": " + (field.label ?? displayRecordCell(field.value, field.fieldType))).join(" · ")}
              </span>
            </button>
          ))}
        </div>}
    </section>
  );
}
