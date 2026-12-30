import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, Camera, History } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { VersionTableBrowser } from "./VersionTableBrowser";
import { SnapshotGraph } from "./SnapshotGraph";
import { deferredRow, tableTitle, type VersionTable, type VersionRow, versionActions, versionTitle, type VersionInfo, type VersionList, type VersionMember, type VersionTarget } from "./versionGraph";

type Props = VersionTarget & {
  disabled: boolean; epoch: number; revision?: string; versionReviewToken?: string;
  onBusy: (busy: boolean) => void; onSaved: (id: string) => Promise<void>;
};

function stamp(info: VersionInfo) {
  return [formatLocalDateTime(info.createdAt), info.actor].filter(Boolean).join(" · ");
}

type Snapshot = { index: number; moreIncoming: boolean; overviewTooLarge: boolean; members: VersionMember[]; tables: VersionTable[] };

function useVersion({ profile, table, id }: VersionTarget, snapshotId: string, row?: VersionRow) {
  const [data, setData] = useState<{ snapshotId: string; row?: VersionRow; graph?: Snapshot; error?: string }>();
  useEffect(() => {
    if (!snapshotId) return;
    let cancelled = false;
    void invoke<Snapshot>("read_named_version", { profile, table, id, snapshotId, row }).then(
      (graph) => { if (!cancelled) setData({ snapshotId, row, graph }); },
      (reason) => { if (!cancelled) setData({ snapshotId, row, error: translateError(reason) }); },
    );
    return () => { cancelled = true; };
  }, [profile, table, id, snapshotId, row]);
  return data?.snapshotId === snapshotId && data.row === row ? data : undefined;
}

function VersionView({ target, selected, versions, back }: {
  target: VersionTarget; selected: VersionInfo; versions: VersionInfo[]; back: () => void;
}) {
  const [tableVersionId, setTableVersionId] = useState("");
  const [compare, setCompare] = useState("");
  const other = versions.find(info => info.snapshotId === compare);
  const first = useVersion(target, selected.snapshotId);
  const second = useVersion(target, other?.snapshotId ?? "");
  const frozen = first?.graph?.tables.find(item => item.tableVersionId === tableVersionId);
  const error = first?.error ?? second?.error;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <Button type="button" size="sm" variant="outline" onClick={back}><ArrowLeft />{tr("common-back")}</Button>
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <h3 className="font-semibold">{versionTitle(selected)}</h3>
          <div className="text-xs text-muted-foreground">{stamp(selected)}</div>
        </div>
        {!!first?.graph?.tables.length && <label className="grid min-w-0 max-w-full gap-1 text-xs text-muted-foreground">
          {tr("version-tables")}
          <select className="h-9 min-w-0 max-w-full truncate rounded-md border bg-background px-2 text-sm text-foreground"
            value={tableVersionId} onChange={(event) => { setTableVersionId(event.target.value); setCompare(""); }}>
            <option value="">{tr("version-overview")}</option>
            {first.graph.tables.map(item => <option key={item.tableVersionId} value={item.tableVersionId}>
              {tableTitle(item)} · {tr("tables-row-count")} {item.rowCount}
            </option>)}
          </select>
        </label>}
        {!frozen && versions.length > 1 && <label className="grid min-w-0 max-w-full gap-1 text-xs text-muted-foreground">
          {tr("row-history-compare-with")}
          <select className="h-9 min-w-0 max-w-full truncate rounded-md border bg-background px-2 text-sm text-foreground"
            value={compare} onChange={(event) => setCompare(event.target.value)}>
            <option value="">{tr("row-history-single")}</option>
            {versions.filter((info) => info.snapshotId !== selected.snapshotId).map((info) => (
              <option key={info.snapshotId} value={info.snapshotId}>{versionTitle(info)} · {stamp(info)}</option>
            ))}
          </select>
        </label>}
      </div>
      {error ? <ErrorAlert>{error}</ErrorAlert>
        : !first?.graph || (other && !second?.graph) ? <p>{tr("common-loading")}</p>
        : frozen ? <VersionTableBrowser key={frozen.tableVersionId} target={target} snapshotId={selected.snapshotId}
            frozen={frozen} renderRow={row => <FrozenRow key={row.rowId} target={target} selected={selected} row={row} />} />
        : !first.graph.members.length || (other && !second?.graph?.members.length)
          ? <p>{tr("version-oversized")}</p>
        : <NamedGraph key={compare} target={target} first={{ ...first.graph, info: selected }}
            second={second?.graph && other ? { ...second.graph, info: other } : undefined} />}
    </>
  );
}

function FrozenRow({ target, selected, row }: { target: VersionTarget; selected: VersionInfo; row: VersionRow }) {
  const data = useVersion(target, selected.snapshotId, row);
  if (data?.error) return <ErrorAlert>{data.error}</ErrorAlert>;
  if (!data?.graph) return <p>{tr("common-loading")}</p>;
  if (!data.graph.members.length) return <p>{tr("version-oversized")}</p>;
  return <NamedGraph target={target} origin={row} first={{ ...data.graph, info: selected }} />;
}

type NamedPage = Snapshot & { info: VersionInfo };

function NamedGraph({ target, first, second, origin }: {
  target: VersionTarget; first: NamedPage; second?: NamedPage; origin?: VersionRow;
}) {
  const [trail, setTrail] = useState<{ info: VersionInfo; row: VersionRow }[]>([]);
  const current = trail.at(-1);
  const loaded = useVersion(target, current?.info.snapshotId ?? "", current?.row);
  function follow(side: number, member: VersionMember) {
    const page = current ? loaded?.graph : side ? second : first;
    const info = current?.info ?? (side ? second?.info : first.info);
    if (!page || !info) return;
    const row = deferredRow(member, page.members[page.index], current?.row ?? origin);
    if (row) setTrail([...trail, { info, row }]);
  }
  if (!current) return <SnapshotGraph onDeferred={follow} first={{ ...first, title: versionTitle(first.info) }}
    second={second && { ...second, title: versionTitle(second.info) }} />;
  return <>
    <Button type="button" className="justify-self-start" variant="outline" size="sm" onClick={() => setTrail(trail.slice(0, -1))}>
      <ArrowLeft />{tr("common-back")}
    </Button>
    {loaded?.error ? <ErrorAlert>{loaded.error}</ErrorAlert>
      : !loaded?.graph ? <p>{tr("common-loading")}</p>
      : !loaded.graph.members.length ? <p>{tr("version-oversized")}</p>
      : <SnapshotGraph key={trail.length} onDeferred={follow} first={{ ...loaded.graph, title: versionTitle(current.info) }} />}
  </>;
}

export function RecordVersions({ profile, table, id, revision, versionReviewToken, disabled, epoch, onBusy, onSaved }: Props) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState<string>();
  const [selected, setSelected] = useState<VersionInfo>();
  const [wholeTable, setWholeTable] = useState(false);
  const historyId = wholeTable ? undefined : id;
  const [list, setList] = useState<VersionList>();
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState<VersionInfo>();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(new Map<string, string>());
  const writing = useRef(false);
  const canCreate = !!id && id !== "0" && !!revision && revision !== "0" && !!versionReviewToken;
  const actions = versionActions(list, revision, versionReviewToken);
  const review = JSON.stringify([revision, versionReviewToken]);
  const stale = creating !== undefined && creating !== review;

  useEffect(() => {
    if ((!canCreate && !open) || saving) return;
    let cancelled = false;
    setLoadError("");
    void invoke<VersionList>("list_record_versions", { profile, table, id: historyId }).then(
      (data) => { if (!cancelled) setList(data); },
      (reason) => { if (!cancelled) { setList(undefined); setLoadError(translateError(reason)); } },
    );
    return () => { cancelled = true; };
  }, [profile, table, historyId, epoch, canCreate, revision, open, saving]);

  function show(createNew: boolean) {
    setCreating(createNew ? review : undefined);
    setSelected(undefined);
    setSaved(undefined);
    setSaveError("");
    setOpen(true);
  }

  async function create(label: string) {
    const title = label.trim();
    if (!id || !canCreate || wholeTable || writing.current || disabled || stale || !title || (!actions.manual && !actions.buttons.includes(title))) return;
    writing.current = true;
    setSaving(true);
    onBusy(true);
    setSaved(undefined);
    setSaveError("");
    try {
      // Retrying a write after a lost reply must not create another version.
      const key = JSON.stringify([review, title]);
      const operationId = pending.current.get(key) ?? crypto.randomUUID();
      pending.current.set(key, operationId);
      const info = await invoke<VersionInfo>("create_record_version", {
        profile, table, id, revision, versionReviewToken, name: title, operationId,
      });
      pending.current.delete(key);
      setName("");
      setCreating(undefined);
      setSaved(info);
      setList((current) => ({
        manual: current?.manual ?? false, buttons: current?.buttons ?? [],
        versions: [info, ...(current?.versions ?? []).filter((item) => item.snapshotId !== info.snapshotId)],
      }));
      await onSaved(id);
    } catch (reason) {
      setSaveError(translateError(reason));
    } finally {
      writing.current = false;
      setSaving(false);
      onBusy(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => show(false)}>
        <History /><span className={id ? undefined : "max-sm:sr-only"}>{tr("version-history")}</span>
      </Button>
      {canCreate && <>
        {actions.manual && <Button type="button" variant="outline" size="sm" disabled={disabled || saving} onClick={() => show(true)}>
          <Camera />{tr("version-create")}
        </Button>}
        {actions.buttons.map((label) => <Button key={label} type="button" variant="outline" size="sm"
          className="max-w-full" title={label} disabled={disabled || saving} onClick={() => void create(label)}>
          <Camera /><span className="truncate">{label}</span>
        </Button>)}
        {!open && saveError && <ErrorAlert>{saveError}</ErrorAlert>}
        {!open && saved && <span role="status" className="text-xs">{tr("version-created", { number: saved.number })}</span>}
      </>}
      <Dialog open={open} onOpenChange={(next) => {
        if (saving) return;
        setOpen(next);
        if (!next && wholeTable) { setWholeTable(false); setList(undefined); }
        if (!next) { setCreating(undefined); setSelected(undefined); setSaveError(""); setSaved(undefined); }
      }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl" showCloseButton={!saving}>
          <DialogHeader>
            <DialogTitle>{tr("version-history")} · {table}{historyId && " #" + historyId}</DialogTitle>
            <DialogDescription>{tr("version-readonly")}</DialogDescription>
          </DialogHeader>
          {selected ? <VersionView key={JSON.stringify([profile, table, historyId, selected.snapshotId])} target={{ profile, table, id: historyId }} selected={selected} versions={list?.versions ?? []}
            back={() => setSelected(undefined)} /> : <>
            {id && creating === undefined && <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={wholeTable} onChange={event => {
                setList(undefined);
                setWholeTable(event.target.checked);
              }} />
              {tr("version-whole-table")}
            </label>}
            {stale && <ErrorAlert>{tr("row-status-stale")}</ErrorAlert>}
            {!stale && actions.manual && creating && <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
              event.preventDefault();
              void create(name);
            }}>
              <label className="grid min-w-0 flex-1 gap-1 text-sm">
                {tr("version-name")}
                <Input autoFocus value={name} disabled={disabled || saving} required onChange={(event) => setName(event.target.value)} />
              </label>
              <Button type="submit" disabled={disabled || saving || !name.trim()}>
                <Camera />{tr("version-create")}
              </Button>
            </form>}
            {saveError && <ErrorAlert>{saveError}</ErrorAlert>}
            {saved && <FeedbackAlert tone="success">{tr("version-created", { number: saved.number })}</FeedbackAlert>}
            {loadError ? <ErrorAlert>{loadError}</ErrorAlert> : !list ? <p>{tr("common-loading")}</p>
              : !list.versions.length ? <p className="text-sm text-muted-foreground">{tr(historyId ? "record-history-empty" : "version-table-empty")}</p>
              : <div className="grid min-w-0 divide-y rounded-md border">
                {list.versions.map((info) => <button key={info.snapshotId} type="button" disabled={saving}
                  className="flex flex-wrap items-baseline justify-between gap-2 p-3 text-left text-sm hover:bg-muted [overflow-wrap:anywhere]"
                  onClick={() => setSelected(info)}>
                  <span className="font-medium">{versionTitle(info)}</span>
                  <span className="text-xs text-muted-foreground">{stamp(info)}</span>
                </button>)}
              </div>}
          </>}
        </DialogContent>
      </Dialog>
    </>
  );
}
