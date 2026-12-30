import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ChevronRight, History } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { useRecordFormatting } from "../useRecordFormatting";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { displayRecordCell } from "../lib/displayRecordCell";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { LedgerMovements, loadPosition, type LedgerPosition } from "./LedgerMovements";
import { ChildGroups, fetchSavedRecord } from "./SavedChildren";
import { RestoreVersion } from "./RestoreVersion";
import { compareFields, fieldsAtPosition, referencedRow, samePosition, type RecordPoint, type TimelineField, type TimelineRow } from "./timelineFields";

type Props = {
  profile: string; table: string; recordId: string; initialVersion?: string;
  disabled: boolean; canRestore: boolean; onRestored: (id: string) => void;
};

type Origin = RecordPoint & { path: string[] };
type Destination = { point: RecordPoint; origin?: Origin };
type View = { primary: Destination; compare?: Destination };
type Page = {
  row: TimelineRow; point: RecordPoint; origin: Origin; position: LedgerPosition | null; saved: boolean;
};

function versionLabel(version: string) {
  return version === "0" ? tr("row-history-current") : tr("dynamic-v-version", { version });
}

async function readPoint(profile: string, target: Destination): Promise<Page> {
  const origin = target.origin ?? { ...target.point, path: [] };
  const position = origin.path.length || origin.version !== "0"
    ? await loadPosition(profile, origin.table, origin.id, origin.version, origin.path) : null;
  if (origin.path.length) {
    if (position) {
      const expected = target.point.version === "0" ? { ...target.point, version: position.version } : target.point;
      if (!samePosition(expected, position)) throw new Error(tr("row-history-unavailable"));
      return { point: position, position, origin, saved: false, row: referencedRow(position.pinned) };
    }
    // Only the first live LOOKUP is allowed to start a new path.
    if (origin.path.length > 1 || origin.version !== "0" || target.point.version !== "0") throw new Error(tr("row-history-unavailable"));
  }
  const { table, id, version } = position ?? target.point;
  const point = { table, id, version };
  const row = await invoke<TimelineRow>("get_row_history", { profile, ...point });
  const saved = row.versions.some((item) => item.version === version);
  return {
    point, position, saved,
    // A live LOOKUP starts a new path. A frozen chain stays relative to its original source.
    origin: !position && version === "0" ? { ...point, path: [] } : origin,
    row: { ...row, fields: fieldsAtPosition(row.fields, position?.pinned) },
  };
}

function usePoint(profile: string, target?: Destination) {
  const [result, setResult] = useState<{ target: Destination; data?: Page; error?: string }>();
  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    void readPoint(profile, target).then(
      (data) => { if (!cancelled) setResult({ target, data }); },
      (reason) => { if (!cancelled) setResult({ target, error: translateError(reason) }); },
    );
    return () => { cancelled = true; };
  }, [profile, target]);
  return result;
}

function VersionSelect({ page, compare, onChoose }: {
  page: Page; compare?: string; onChoose: (version: string) => void;
}) {
  const { row, point } = page;
  const primary = compare === undefined;
  const showExact = primary && point.version !== "0" && !page.saved;
  return (
    <label className="grid min-w-0 gap-1 text-xs text-muted-foreground">
      {primary ? tr("row-history-version") : tr("row-history-compare-with")}
      <select className="h-9 min-w-0 truncate rounded-md border bg-background px-2 text-sm text-foreground"
        value={compare ?? point.version} onChange={(event) => onChoose(event.target.value)}>
        {!primary && <option value="">{tr("row-history-single")}</option>}
        {row.currentVersion !== "0" && (
          <option value="0" disabled={!primary && point.version === "0"}>
            {tr("row-history-current")} · {versionLabel(row.currentVersion)}
          </option>
        )}
        {showExact && <option value={point.version}>{versionLabel(point.version)}</option>}
        {row.versions.map(({ version, savedAt }) => (
          <option key={version} value={version} disabled={!primary && version === point.version && !page.origin.path.length}>
            {versionLabel(version)} · {formatLocalDateTime(savedAt, "minute")}
          </option>
        ))}
      </select>
    </label>
  );
}

function FieldValue({ page, field, onVisit, targetTable }: {
  page: Page; field?: TimelineField; onVisit: (next: Destination) => void; targetTable?: string | null;
}) {
  if (!field || field.unavailable) return <span className="text-muted-foreground">{tr("row-history-unavailable")}</span>;
  const linkId = field.value && "Link" in field.value ? field.value.Link.id : null;
  const link = page.origin.path.length && targetTable && linkId
    ? { table: targetTable, id: linkId, column: field.name, version: "0" }
    : page.row.links.find((item) => item.column === field.name && item.id === linkId);
  if (!link) return displayRecordCell(field.value, field.fieldType);
  return (
    <button type="button" className="inline-flex max-w-full items-center gap-1 text-left text-primary hover:underline"
      onClick={() => onVisit({
        point: { table: link.table, id: link.id, version: link.version },
        origin: { ...page.origin, path: [...page.origin.path, field.currentName ?? link.column] },
      })}>
      <span>{link.table} #{link.id} · {page.origin.path.length || link.version !== "0" ? tr("row-history-referenced") : versionLabel(link.version)}</span>
      <ChevronRight className="size-3.5 shrink-0" />
    </button>
  );
}

function Fields({ profile, primary, compare, onVisit }: {
  profile: string; primary: Page; compare?: Page; onVisit: (next: Destination) => void;
}) {
  const formatting = useRecordFormatting(profile);
  const pairs = compareFields(primary.row.fields, compare?.row.fields ?? []);
  if (!pairs.length) return <p className="text-sm">{tr("gui-saved-version-no-business-fields")}</p>;
  return (
    <table className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere]">
      <thead>
        <tr className="border-b text-xs text-muted-foreground">
          <th className="p-2">{tr("row-history-field")}</th>
          <th className="p-2">{primary.origin.path.length ? tr("row-history-referenced") : versionLabel(primary.point.version)}</th>
          {compare && <th className="p-2">{versionLabel(compare.point.version)}</th>}
        </tr>
      </thead>
      <tbody>
        {pairs.map(({ key, first, second, changed }) => {
          const field = first ?? second!;
          return (
            <tr key={key} className={compare && changed ? "border-b bg-accent/50 align-top" : "border-b align-top"}>
              <th scope="row" className="p-2 font-medium">
                {field.name}
                {!field.currentName && <span className="block text-xs text-muted-foreground">{tr("row-history-removed")}</span>}
                {field.currentName && field.currentName !== field.name && (
                  <span className="block text-xs text-muted-foreground">{tr("row-history-now")} {field.currentName}</span>
                )}
              </th>
              <td className="whitespace-pre-wrap p-2"><FieldValue page={primary} field={first} onVisit={onVisit}
                targetTable={primary.origin.path.length ? formatting.definition(primary.point.table, field.name)?.link_target : null} /></td>
              {compare && <td className="whitespace-pre-wrap p-2">
                {second && second.name !== field.name && <span className="block text-xs text-muted-foreground">{second.name}</span>}
                <FieldValue page={compare} field={second} onVisit={onVisit} />
              </td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Related({ profile, page, onVisit }: {
  profile: string; page: Page; onVisit: (next: Destination) => void;
}) {
  const [payload, setPayload] = useState<Awaited<ReturnType<typeof fetchSavedRecord>>>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!page.saved) return;
    let cancelled = false;
    void fetchSavedRecord(profile, page.point).then(
      (value) => { if (!cancelled) setPayload(value); },
      (reason) => { if (!cancelled) setError(translateError(reason)); },
    );
    return () => { cancelled = true; };
  }, [profile, page]);
  return (
    <div className="min-w-0">
      {page.position && <LedgerMovements position={page.position} />}
      {page.saved && error && <ErrorAlert>{error}</ErrorAlert>}
      {page.saved && payload && <ChildGroups groups={payload.ownedChildren} onOpen={(point) => onVisit({ point })} />}
    </div>
  );
}

function Navigator({ profile, table, recordId, initialVersion, canRestore, disabled, onRestored }: Props) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [stack, setStack] = useState<View[]>([{
    primary: { point: { table, id: recordId, version: initialVersion || "0" } },
  }]);
  const view = stack.at(-1)!;
  const latestPrimary = usePoint(profile, view.primary);
  const latestCompare = usePoint(profile, view.compare);
  const first = latestPrimary?.target === view.primary ? latestPrimary : undefined;
  const second = latestCompare?.target === view.compare ? latestCompare : undefined;
  const selectors = latestPrimary?.data;
  const primary = first?.data;
  const other = second?.data;
  const point = primary?.point ?? view.primary.point;
  const visit = (target: Destination) => setStack((previous) => [...previous, { primary: target }]);
  const compare = (version: string) => setStack((previous) => [
    ...previous.slice(0, -1), { ...view, compare: version ? { point: { ...point, version } } : undefined },
  ]);
  const root = point.id === recordId && point.table === table && !view.primary.origin;
  const allowRestore = canRestore && root && primary?.saved && primary.row.currentVersion !== "0";

  return (
    <>
      <DialogHeader>
        <DialogTitle>{tr("row-history-title")}</DialogTitle>
        <DialogDescription>{profile} / {point.table} #{point.id} · {primary?.origin.path.length ? tr("row-history-referenced") : versionLabel(point.version)}</DialogDescription>
      </DialogHeader>
      <div className="flex min-h-8 items-center gap-3">
        {stack.length > 1 && <Button type="button" variant="outline" size="sm"
          onClick={() => setStack((previous) => previous.slice(0, -1))}>
          <ArrowLeft />{tr("common-back")}
        </Button>}
        {(!first || (view.compare && !second)) && <p role="status">{tr("common-loading")}</p>}
      </div>
      {first?.error && <ErrorAlert>{first.error}</ErrorAlert>}
      {selectors && !selectors.origin.path.length && (
        <fieldset disabled={!primary} className="grid min-w-0 gap-3 sm:grid-cols-2"
          style={{ visibility: selectors.point.table === point.table && selectors.point.id === point.id ? "visible" : "hidden" }}>
          <VersionSelect page={selectors} onChoose={(version) => visit({ point: { ...point, version } })} />
          <VersionSelect page={selectors} compare={view.compare?.point.version ?? ""} onChoose={compare} />
        </fieldset>
      )}
      {primary && (
        <>
          {primary.origin.path.length > 0 && (
            <p className="text-xs text-muted-foreground">{tr("row-history-referenced")} · {primary.origin.table} #{primary.origin.id} / {primary.origin.path.join(" / ")}</p>
          )}
          {(!primary.row.schemaCaptured || other?.row.schemaCaptured === false) && (
            <p className="text-xs text-muted-foreground">{tr("row-history-legacy")}</p>
          )}
          {!!primary.origin.path.length && <Button size="sm" variant="outline"
            onClick={() => visit({ point: { table: point.table, id: point.id, version: "0" } })}>{tr("row-history-current")}</Button>}
          {!primary.origin.path.length && !primary.row.versions.length && <p className="text-sm text-muted-foreground">{tr("record-history-empty")}</p>}
          {second?.error && <ErrorAlert>{second.error}</ErrorAlert>}
          <Fields profile={profile} primary={primary} compare={other} onVisit={visit} />
          <div className={other ? "grid min-w-0 gap-3 md:grid-cols-2" : "min-w-0"}>
            <Related profile={profile} page={primary} onVisit={visit} />
            {other && <Related profile={profile} page={other} onVisit={visit} />}
          </div>
          {allowRestore && (
            <div className="flex justify-end">
              <RestoreVersion profile={profile} point={point} disabled={disabled} onRestored={onRestored} />
            </div>
          )}
        </>
      )}
    </>
  );
}

export function RowTimeline(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" variant="ghost" className="h-7 shrink-0 max-md:size-10 max-md:p-0"
        title={tr("row-history-title")} disabled={props.disabled} onClick={() => setOpen(true)}>
        <History /><span className="max-md:sr-only">{tr("row-history-title")}</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="h-[90dvh] content-start overflow-y-auto [scrollbar-gutter:stable] sm:max-w-3xl">
          {open && <Navigator key={JSON.stringify([props.profile, props.table, props.recordId, props.initialVersion])}
            {...props} onRestored={(id) => { setOpen(false); props.onRestored(id); }} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
