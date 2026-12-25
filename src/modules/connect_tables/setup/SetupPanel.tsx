import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { requestConfirm } from "@/shared/utils/confirmService";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { connectApi, type Connection } from "../api";
import { ConnectionEditor } from "./ConnectionEditor";
import { blankTable } from "./editing";
import { EditorTables } from "./tables";

export function SetupPanel({ profile }: { profile: string }) {
  useTranslation();
  const session = useWorkspaceSession();
  const editable = useAuth(state => canManage(state.permissions, STRUCT_TABLE));
  const [connections, setConnections] = useState<Connection[]>([]);
  const [presets, setPresets] = useState<Connection[]>([]);
  const [draft, setDraft] = useState<Connection>();
  const [focused, setFocused] = useState<string>();
  const row = draft?.groups.flatMap(group => group.targets).find(target => target.key === focused);
  const [original, setOriginal] = useState({ name: "", fingerprint: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const operation = useRef(0);
  const dirty = !!draft && original.fingerprint !== JSON.stringify(draft);

  const run = useCallback(async (action: (current: () => boolean) => Promise<void>) => {
    const id = ++operation.current;
    const current = () => operation.current === id && !!session?.isCurrent() && useWorkspace.getState().selectedProfile === profile;
    if (!current()) return;
    setBusy(true);
    setSaved(false);
    setError("");
    try {
      await action(current);
    } catch (cause) {
      if (current()) setError(translateError(cause));
    } finally {
      if (current()) setBusy(false);
    }
  }, [session, profile]);

  const load = useCallback(() => run(async current => {
    const [list, ready] = await Promise.allSettled([
      connectApi.list(profile), editable ? connectApi.presets(profile) : Promise.resolve({ connections: [] }),
    ]);
    if (!current()) return;
    if (list.status === "fulfilled") setConnections(list.value.connections);
    if (ready.status === "fulfilled") setPresets(ready.value.connections);
    if (list.status === "rejected") throw list.reason;
    if (ready.status === "rejected") throw ready.reason;
  }), [profile, run, editable]);

  useEffect(() => {
    void load();
    return () => { operation.current++; };
  }, [load]);

  function close() {
    setDraft(undefined);
    setFocused(undefined);
    setError("");
  }
  useEffect(() => dirty ? registerUnsavedDiscardHandler(close) : undefined, [dirty]);

  function open(connection: Connection, existing = false) {
    setOriginal({ name: existing ? connection.name : "", fingerprint: JSON.stringify(connection) });
    setSaved(false);
    setError("");
    setDraft(connection);
  }

  async function save() {
    if (!draft || busy || !editable) return;
    await run(async current => {
      const result = await connectApi.put(draft, original.name);
      if (!current()) return;
      session?.invalidateProfile(profile);
      useWorkspace.getState().bumpSchemaRevision();
      setConnections(items => [...items.filter(item => item.name !== original.name), result]);
      close();
      setSaved(true);
      const ready = await connectApi.presets(profile);
      if (current()) setPresets(ready.connections);
    });
  }

  async function remove(connection: Connection) {
    if (busy || !editable || !await requestConfirm({ title: tr("connect-setup-delete-title", { name: connection.name }),
      confirmLabel: tr("connect-setup-delete"), destructive: true })) return;
    if (!canManage(useAuth.getState().permissions, STRUCT_TABLE)) return;
    await run(async current => {
      await connectApi.delete(profile, connection.name, connection.revision);
      if (current()) setConnections(items => items.filter(item => item.name !== connection.name));
    });
  }

  return <section className="@container min-w-0 space-y-4 text-sm [overflow-wrap:anywhere]" data-dirty={dirty} aria-busy={busy}>
    {!editable && <FeedbackAlert>{tr("connect-setup-read-only")}</FeedbackAlert>}
    {draft ? <>
      <div className="sticky top-0 z-10 space-y-2 border-b bg-background py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={async () => {
            if (row) setFocused(undefined);
            else if (await confirmUnsavedChanges(dirty)) close();
          }}>
            <ArrowLeft />{tr("common-back")}
          </Button>
          <h2 className="min-w-0 flex-[1_1_10rem] text-base font-semibold">
            {row ? <>{row.label || row.table.name || tr("connect-setup-new-row")} · {tr("connect-setup-mapping")}</> : draft.name || tr("connect-setup-new")}</h2>
          {dirty && <span className="text-xs text-muted-foreground">{tr("connect-setup-unsaved")}</span>}
          {editable && <Button size="sm" disabled={busy || !draft.name.trim() || !draft.source.name || !draft.groups.length}
            onClick={save}>{tr(busy ? "msg-working" : "common-save")}</Button>}
        </div>
        {error && <ErrorAlert>{error}</ErrorAlert>}
      </div>
      <EditorTables profile={profile}>
        <fieldset className="min-w-0" disabled={busy}>
          <ConnectionEditor connection={draft} editable={editable} focused={row} onFocusTarget={setFocused} onChange={next => {
            if (editable && !busy) { setDraft(next); setError(""); }
          }} />
        </fieldset>
      </EditorTables>
    </> : <>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {saved && <FeedbackAlert tone="success">{tr("gui-saved")}</FeedbackAlert>}
      {editable && presets.length > 0 && <section className="space-y-2">
        <h2 className="text-lg font-semibold">{tr("connect-setup-ready")}</h2>
        <p className="text-sm text-muted-foreground">{tr("connect-setup-ready-help")}</p>
        <div className="grid gap-2 @3xl:grid-cols-2">
          {presets.map(preset => <Button key={preset.name} disabled={busy} variant="outline"
            className="h-auto min-w-0 justify-between whitespace-normal p-4 text-left"
            onClick={() => open({ ...preset, profile, revision: 0 })}>
            <span className="min-w-0 break-words">{preset.name}
              <span className="mt-1 block font-normal text-muted-foreground">
                {preset.source.name} → {preset.groups.flatMap(group => group.targets.map(t => t.label || t.table.name)).join(", ")}</span>
            </span>
            <ChevronRight />
          </Button>)}
        </div>
      </section>}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold">{tr("connect-setup-saved")}</h2>
        <RefreshButton label={tr("msg-refresh")} loading={busy} onRefresh={load} />
        {editable && <Button disabled={busy} onClick={() => open({ profile, name: "", revision: 0,
          source: blankTable(), conditions: [], groups: [], year_dates: [] })}><Plus />{tr("connect-setup-new")}</Button>}
      </div>
      {busy && <LoadingStatus label={tr("common-loading")} />}
      {!busy && !error && !connections.length && <p className="text-sm text-muted-foreground">{tr("connect-setup-empty")}</p>}
      {connections.map(item => <div key={item.name} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
        <div className="mr-auto min-w-0 flex-[1_1_10rem] break-words">
          <h3 className="font-medium">{item.name}</h3>
          <p className="text-sm text-muted-foreground">{item.source.name} → {item.groups.map(g => g.label).join(", ")}</p>
        </div>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => open(item, true)}>
          {tr(editable ? "gui-edit" : "gui-open")}
        </Button>
        {editable && <Button size="sm" variant="ghost" disabled={busy} onClick={() => remove(item)}>
          <Trash2 />{tr("connect-setup-delete")}
        </Button>}
      </div>)}
    </>}
  </section>;
}
