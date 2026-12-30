import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, Camera, History } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { SnapshotGraph } from "./SnapshotGraph";
import { versionActions, type VersionInfo, type VersionList, type VersionMember, type VersionTarget } from "./versionGraph";

type Props = VersionTarget & {
  disabled: boolean; epoch: number; revision?: string; onBusy?: (busy: boolean) => void;
};

function stamp(info: VersionInfo) {
  return [formatLocalDateTime(info.createdAt), info.actor].filter(Boolean).join(" · ");
}

function useVersion({ profile, table, id }: VersionTarget, version: string) {
  const [data, setData] = useState<{ number: string; members?: VersionMember[]; error?: string }>();
  useEffect(() => {
    if (!version) return;
    let cancelled = false;
    void invoke<VersionMember[]>("read_named_version", { profile, table, id, version }).then(
      (members) => { if (!cancelled) setData({ number: version, members }); },
      (reason) => { if (!cancelled) setData({ number: version, error: translateError(reason) }); },
    );
    return () => { cancelled = true; };
  }, [profile, table, id, version]);
  return data?.number === version ? data : undefined;
}

function VersionView({ target, selected, versions, back }: {
  target: VersionTarget; selected: VersionInfo; versions: VersionInfo[]; back: () => void;
}) {
  const [compare, setCompare] = useState("");
  const first = useVersion(target, selected.number);
  const second = useVersion(target, compare);
  const error = first?.error ?? second?.error;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <Button type="button" size="sm" variant="outline" onClick={back}><ArrowLeft />{tr("common-back")}</Button>
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <h3 className="font-semibold">#{selected.number} · {selected.name}</h3>
          <div className="text-xs text-muted-foreground">{stamp(selected)}</div>
        </div>
        {versions.length > 1 && <label className="grid min-w-0 max-w-full gap-1 text-xs text-muted-foreground">
          {tr("row-history-compare-with")}
          <select className="h-9 min-w-0 max-w-full truncate rounded-md border bg-background px-2 text-sm text-foreground"
            value={compare} onChange={(event) => setCompare(event.target.value)}>
            <option value="">{tr("row-history-single")}</option>
            {versions.filter((info) => info.number !== selected.number).map((info) => (
              <option key={info.number} value={info.number}>#{info.number} · {info.name} · {stamp(info)}</option>
            ))}
          </select>
        </label>}
      </div>
      {error ? <ErrorAlert>{error}</ErrorAlert>
        : !first?.members || (compare && !second?.members) ? <p>{tr("common-loading")}</p>
        : <SnapshotGraph key={compare} first={{ number: selected.number, members: first.members }}
            second={second?.members ? { number: compare, members: second.members } : undefined} />}
    </>
  );
}

export function RecordVersions({ profile, table, id, revision, disabled, epoch, onBusy }: Props) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<VersionInfo>();
  const [list, setList] = useState<VersionList>();
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState<VersionInfo>();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(new Map<string, string>());
  const writing = useRef(false);
  const canCreate = !!revision && revision !== "0";
  const actions = versionActions(list, revision);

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
    setCreating(createNew);
    setSelected(undefined);
    setSaved(undefined);
    setSaveError("");
    setOpen(true);
  }

  async function create(label: string) {
    const title = label.trim();
    if (writing.current || disabled || !title || (!actions.manual && !actions.buttons.includes(title))) return;
    writing.current = true;
    setSaving(true);
    onBusy?.(true);
    setSaved(undefined);
    setSaveError("");
    try {
      // Retrying a write after a lost reply must not create another version.
      const key = JSON.stringify([revision, title]);
      const operationId = pending.current.get(key) ?? crypto.randomUUID();
      pending.current.set(key, operationId);
      const info = await invoke<VersionInfo>("create_record_version", {
        profile, table, id, revision, name: title, operationId,
      });
      pending.current.delete(key);
      setName("");
      setCreating(false);
      setSaved(info);
      setList((current) => ({
        manual: current?.manual ?? false, buttons: current?.buttons ?? [],
        versions: [info, ...(current?.versions ?? []).filter((item) => item.number !== info.number)],
      }));
    } catch (reason) {
      setSaveError(translateError(reason));
    } finally {
      writing.current = false;
      setSaving(false);
      onBusy?.(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => show(false)}>
        <History />{tr("version-history")}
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
        if (!next) { setSelected(undefined); setSaveError(""); setSaved(undefined); }
      }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl" showCloseButton={!saving}>
          <DialogHeader>
            <DialogTitle>{tr("version-history")} · {table} #{id}</DialogTitle>
            <DialogDescription>{tr("version-readonly")}</DialogDescription>
          </DialogHeader>
          {selected ? <VersionView target={{ profile, table, id }} selected={selected} versions={list?.versions ?? []}
            back={() => setSelected(undefined)} /> : <>
            {actions.manual && creating && <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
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
              : !list.versions.length ? <p className="text-sm text-muted-foreground">{tr("record-history-empty")}</p>
              : <div className="grid min-w-0 divide-y rounded-md border">
                {list.versions.map((info) => <button key={info.number} type="button" disabled={saving}
                  className="flex flex-wrap items-baseline justify-between gap-2 p-3 text-left text-sm hover:bg-muted [overflow-wrap:anywhere]"
                  onClick={() => setSelected(info)}>
                  <span className="font-medium">#{info.number} · {info.name}</span>
                  <span className="text-xs text-muted-foreground">{stamp(info)}</span>
                </button>)}
              </div>}
          </>}
        </DialogContent>
      </Dialog>
    </>
  );
}
