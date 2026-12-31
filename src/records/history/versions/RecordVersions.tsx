import { useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from "react";
import { ArrowLeft, Camera } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { ProtectionHistory } from "../../protection/ProtectionHistory";
import { SnapshotGraph } from "./SnapshotGraph";
import { versionActions, versionTitle, type VersionInfo, type VersionList, type VersionMember, type VersionTarget } from "./versionGraph";

export type RecordVersionsHandle = { open: () => void };

type Props = VersionTarget & {
  ref?: Ref<RecordVersionsHandle>;
  ownerProfile: string;
  disabled: boolean; epoch: number; revision?: string; versionReviewToken?: string;
  onBusy: (busy: boolean) => void; onSaved: (id: string) => Promise<void>;
};

function stamp(info: VersionInfo) {
  return [formatLocalDateTime(info.createdAt), info.actor].filter(Boolean).join(" · ");
}

type Snapshot = { index: number; members: VersionMember[] };

function useVersion({ profile, table, id }: VersionTarget, snapshotId: string) {
  const [data, setData] = useState<{ snapshotId: string; graph?: Snapshot; error?: string }>();
  useEffect(() => {
    if (!snapshotId) return;
    let cancelled = false;
    void invoke<Snapshot>("read_named_version", { profile, table, id, snapshotId }).then(
      (graph) => { if (!cancelled) setData({ snapshotId, graph }); },
      (reason) => { if (!cancelled) setData({ snapshotId, error: translateError(reason) }); },
    );
    return () => { cancelled = true; };
  }, [profile, table, id, snapshotId]);
  return data?.snapshotId === snapshotId ? data : undefined;
}

function VersionView({ target, selected, versions, back }: {
  target: VersionTarget; selected: VersionInfo; versions: VersionInfo[]; back: () => void;
}) {
  const [compare, setCompare] = useState("");
  const other = versions.find(info => info.snapshotId === compare);
  const first = useVersion(target, selected.snapshotId);
  const second = useVersion(target, other?.snapshotId ?? "");
  const error = first?.error ?? second?.error;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <Button type="button" size="sm" variant="outline" onClick={back}><ArrowLeft />{tr("common-back")}</Button>
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <h3 className="font-semibold">{versionTitle(selected)}</h3>
          <div className="text-xs text-muted-foreground">{stamp(selected)}</div>
        </div>
        {versions.length > 1 && <label className="grid min-w-0 max-w-full gap-1 text-xs text-muted-foreground">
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
        : <SnapshotGraph key={compare} first={{ ...first.graph, title: versionTitle(selected) }}
            second={second?.graph && other ? { ...second.graph, title: versionTitle(other) } : undefined} />}
    </>
  );
}

/** The dialog, opened from the record commands, and the version buttons the table configures. */
export function RecordVersions({ ref, profile, ownerProfile, table, id, revision, versionReviewToken, disabled, epoch, onBusy, onSaved }: Props) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState<string>();
  const [selected, setSelected] = useState<VersionInfo>();
  const [list, setList] = useState<VersionList>();
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState<VersionInfo>();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(new Map<string, string>());
  const writing = useRef(false);
  const canCreate = !!revision && revision !== "0" && !!versionReviewToken;
  const actions = versionActions(list, revision, versionReviewToken);
  const review = JSON.stringify([revision, versionReviewToken]);
  const stale = creating !== undefined && creating !== review;

  useEffect(() => {
    if ((!canCreate && !open) || saving) return;
    let cancelled = false;
    setLoadError("");
    void invoke<VersionList>("list_record_versions", { profile, table, id }).then(
      (data) => { if (!cancelled) setList(data); },
      (reason) => { if (!cancelled) { setList(undefined); setLoadError(translateError(reason)); } },
    );
    return () => { cancelled = true; };
  }, [profile, table, id, epoch, canCreate, revision, open, saving]);

  function show(createNew: boolean) {
    setCreating(createNew ? review : undefined);
    setSelected(undefined);
    setSaved(undefined);
    setSaveError("");
    setOpen(true);
  }

  useImperativeHandle(ref, () => ({ open: () => show(false) }));

  async function create(label: string) {
    const title = label.trim();
    if (writing.current || disabled || stale || !title || (!actions.manual && !actions.buttons.includes(title))) return;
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
      {canCreate && <>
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
        if (!next) { setCreating(undefined); setSelected(undefined); setSaveError(""); setSaved(undefined); }
      }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl" showCloseButton={!saving}>
          <DialogHeader>
            <DialogTitle>{tr(creating || selected ? "version-history" : "nav-history")} · {table} #{id}</DialogTitle>
            <DialogDescription>{tr("version-readonly")}</DialogDescription>
          </DialogHeader>
          {selected ? <VersionView target={{ profile, table, id }} selected={selected} versions={list?.versions ?? []}
            back={() => setSelected(undefined)} /> : <>
            {stale && <ErrorAlert>{tr("row-status-stale")}</ErrorAlert>}
            {actions.manual && (!creating || stale) && <Button type="button" variant="outline" size="sm" className="justify-self-start"
              disabled={disabled || saving} onClick={() => show(true)}>
              <Camera />{tr("version-create")}
            </Button>}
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
            {!creating && <>
              <ProtectionHistory profile={profile} ownerProfile={ownerProfile} table={table} id={id} epoch={epoch} close={() => setOpen(false)} />
              <h3 className="text-sm font-semibold">{tr("version-history")}</h3>
            </>}
            {loadError ? <ErrorAlert>{loadError}</ErrorAlert> : !list ? <p>{tr("common-loading")}</p>
              : !list.versions.length ? <p className="text-sm text-muted-foreground">{tr("record-history-empty")}</p>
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
