import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { canManage, STRUCT_PROFILE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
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
  const editable = useAuth(state => canManage(state.permissions, STRUCT_PROFILE));
  const [connections, setConnections] = useState<Connection[]>([]);
  const [presets, setPresets] = useState<Connection[]>([]);
  const [draft, setDraft] = useState<Connection>();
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
    if (!canManage(useAuth.getState().permissions, STRUCT_PROFILE)) return;
    await run(async current => {
      await connectApi.delete(profile, connection.name, connection.revision);
      if (current()) setConnections(items => items.filter(item => item.name !== connection.name));
    });
  }

  return <section className="mx-auto max-w-5xl space-y-4" data-dirty={dirty} aria-busy={busy}>
    {!editable && <FeedbackAlert>{tr("connect-setup-read-only")}</FeedbackAlert>}
    {draft ? <>
      <div className="sticky top-0 z-10 space-y-2 border-b bg-background py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={async () => { if (await confirmUnsavedChanges(dirty)) close(); }}>
            <ArrowLeft />{tr("common-back")}
          </Button>
          <h2 className="min-w-0 flex-1 truncate font-semibold">{draft.name || tr("connect-setup-new")}</h2>
          {dirty && <span className="text-xs text-muted-foreground">{tr("connect-setup-unsaved")}</span>}
          {editable && <Button size="sm" disabled={busy || !draft.name.trim() || !draft.source.name || !draft.groups.length}
            onClick={save}>{tr(busy ? "msg-working" : "common-save")}</Button>}
        </div>
        {error && <ErrorAlert>{error}</ErrorAlert>}
      </div>
      <EditorTables profile={profile}>
        <fieldset className="min-w-0" disabled={busy || !editable}>
          <ConnectionEditor connection={draft} onChange={next => {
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
        <div className="grid gap-2 sm:grid-cols-2">
          {presets.map(preset => <Button key={preset.name} disabled={busy} variant="outline"
            className="h-auto min-w-0 justify-between whitespace-normal py-3 text-left"
            onClick={() => open({ ...preset, profile, revision: 0 })}>
            <span className="min-w-0 break-words">{preset.name}
              <span className="block text-xs font-normal text-muted-foreground">{preset.source.name}</span>
            </span>
            <ChevronRight />
          </Button>)}
        </div>
      </section>}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold">{tr("connect-setup-saved")}</h2>
        <RefreshButton label={tr("msg-refresh")} loading={busy} onRefresh={load} />
        {editable && <Button disabled={busy} onClick={() => open({ profile, name: "", revision: 0,
          source: blankTable(), conditions: [], groups: [] })}><Plus />{tr("connect-setup-new")}</Button>}
      </div>
      {busy && <p role="status">{tr("msg-loading")}</p>}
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
