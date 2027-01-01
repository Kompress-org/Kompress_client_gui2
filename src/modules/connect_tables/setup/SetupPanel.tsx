import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Plus, Trash2, Upload } from "lucide-react";
import { open as openFile } from "@tauri-apps/plugin-dialog";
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
import { ChooseConnection, type ImportFile } from "./blueprint_import/ChooseConnection";
import { sameConnection } from "./blueprint_import/differences";
import { ImportReview } from "./blueprint_import/ImportReview";
import { keepKeys } from "./blueprint_import/keys";
import { ConnectionEditor } from "./ConnectionEditor";
import { blankTable, connectionForSave } from "./editing";
import { EditorTables } from "./tables";

// An import being reviewed. `previous` is the draft it replaced, `proposed` the one it started with.
type Proposal = { id: number; file: string; leftOut: string[]; previous: Connection; proposed: Connection };

export function SetupPanel({ profile }: { profile: string }) {
  useTranslation();
  const session = useWorkspaceSession();
  const editable = useAuth(state => canManage(state.permissions, STRUCT_TABLE));
  const [connections, setConnections] = useState<Connection[]>([]);
  const [draft, setDraft] = useState<Connection>();
  const [focused, setFocused] = useState<string>();
  const row = draft?.groups.flatMap(group => group.targets).find(target => target.key === focused);
  const [original, setOriginal] = useState<{ name: string; fingerprint: string; connection?: Connection }>({ name: "", fingerprint: "" });
  const [file, setFile] = useState<ImportFile>();
  const [proposal, setProposal] = useState<Proposal>();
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
    const list = await connectApi.list(profile);
    if (current()) setConnections(list.connections);
  }), [profile, run]);

  useEffect(() => {
    void load();
    return () => { operation.current++; };
  }, [load]);

  function close() {
    setDraft(undefined);
    setFocused(undefined);
    setFile(undefined);
    setProposal(undefined);
    setError("");
  }
  useEffect(() => dirty ? registerUnsavedDiscardHandler(close) : undefined, [dirty]);

  function open(connection: Connection, existing = false) {
    setOriginal({ name: existing ? connection.name : "", fingerprint: JSON.stringify(connection), connection });
    setSaved(false);
    setError("");
    setDraft(connection);
  }

  async function pickBlueprint() {
    if (!draft || busy || !editable) return;
    await run(async current => {
      const path = await openFile({ multiple: false, filters: [{ name: tr("blueprint-file-filter"), extensions: ["json"] }] });
      if (!path || !current()) return;
      const [connections, list] = await Promise.all([connectApi.readBlueprint(path), connectApi.list(profile)]);
      if (!current()) return;
      // Reviewing against an outdated connection would be wasted, the server refuses to save it.
      if (list.connections.find(item => item.name === original.name)?.revision !== draft.revision) setError(tr("server-connect-stale"));
      else setFile({ name: path.split(/[\\/]/).pop() || path, connections });
    });
  }

  // Replaces the draft and leaves a row that it no longer has.
  function show(connection: Connection) {
    setDraft(connection);
    setError("");
    if (!connection.groups.some(group => group.targets.some(target => target.key === focused))) setFocused(undefined);
  }

  function propose(imported: Connection, leftOut: string[]) {
    const { connection } = original;
    if (!draft || !connection || !file || busy || !editable) return;
    const next = keepKeys(connection, { ...imported, profile, name: draft.name, revision: draft.revision });
    const proposed = sameConnection(connection, next) ? connection : next;
    setProposal({ id: (proposal?.id ?? 0) + 1, file: file.name, leftOut, previous: proposal?.previous ?? draft, proposed });
    setFile(undefined);
    show(proposed);
  }

  async function cancelImport() {
    if (!proposal || busy || !await confirmUnsavedChanges(draft !== proposal.proposed, tr("connect-import-cancel-edits"))) return;
    setProposal(undefined);
    show(proposal.previous);
  }

  async function save() {
    if (!draft || busy || !editable) return;
    await run(async current => {
      const result = await connectApi.put(connectionForSave(draft), original.name);
      if (!current()) return;
      session?.invalidateProfile(profile);
      useWorkspace.getState().bumpSchemaRevision();
      setConnections(items => [...items.filter(item => item.name !== original.name), result]);
      close();
      setSaved(true);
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
          {editable && original.name && <Button size="sm" variant="outline" disabled={busy} onClick={pickBlueprint}>
            <Upload />{tr("connect-import")}
          </Button>}
          {editable && <Button size="sm" disabled={busy || !draft.name.trim() || !draft.source.name || !draft.groups.length}
            onClick={save}>{tr(busy ? "msg-working" : "common-save")}</Button>}
        </div>
        {error && <ErrorAlert>{error}</ErrorAlert>}
      </div>
      {proposal && original.connection && <ImportReview file={proposal.file} saved={original.connection} draft={draft} leftOut={proposal.leftOut}
        busy={busy} focused={row?.key} onFocusTarget={setFocused} onCancel={cancelImport} />}
      <EditorTables profile={profile}>
        {file && <ChooseConnection file={file} name={original.name} dirty={dirty} onChoose={propose} onClose={() => setFile(undefined)} />}
        <fieldset className="min-w-0" disabled={busy}>
          <ConnectionEditor key={proposal?.id} connection={draft} editable={editable} focused={row} onFocusTarget={setFocused} onChange={next => {
            if (editable && !busy) { setDraft(next); setError(""); }
          }} />
        </fieldset>
      </EditorTables>
    </> : <>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {saved && <FeedbackAlert tone="success">{tr("gui-saved")}</FeedbackAlert>}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold">{tr("connect-setup-saved")}</h2>
        <RefreshButton loading={busy} onRefresh={load} />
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
