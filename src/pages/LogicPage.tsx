import { translateSystemMessage } from "@/i18n";
import { PageLayout, PageHeaderRow } from "@/components/layout/PageLayout";
import { CatalogFeature, supportsCatalogFeature, ScriptEnforcement, parseScriptEnforcement } from "@/lib/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import { api } from "@/api/tauri";
import { useWorkspaceResource, useWorkspaceSession } from "@/hooks/useModuleConfiguration";
import { SteelEditor } from "@/components/logic/SteelEditor";
import { ProfileScriptBrowser } from "@/components/logic/ProfileScriptBrowser";
import { ScriptDetails } from "@/components/logic/ScriptDetails";
import { useLogicDrafts, logicDraft, type LogicDraft } from "@/stores/logicDrafts";
import { useAuth, useWorkspace } from "@/stores/app";
import { formScriptsFromResponse, type FormTableScript } from "@/lib/forms/scripts";
import { diagnoseSteel, type SteelColumn } from "@/lib/forms/steelEditor";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Code2, FileCode, Plus, SearchX } from "lucide-react";
import { uiText } from "@/lib/uiText";
import { ConfirmDialog } from "@/components/layout/ConfirmDialog";
import { PageHeader } from "@/components/layout/PageHeader";
import { Hint } from "@/components/ui/hint";
import { RefreshButton } from "@/components/layout/RefreshButton";
import { LoadingStatus } from "@/components/layout/LoadingStatus";

type EditorColumn = SteelColumn;

const SYSTEM_COLUMNS = new Set(["id", "deleted", "created_at", "row_revision"]);

function tableParts(value: string): { profile: string; table: string } | null {
  const dot = value.indexOf(".");
  if (dot <= 0 || dot === value.length - 1) return null;
  return { profile: value.slice(0, dot), table: value.slice(dot + 1) };
}

function tableDefinition(details: any, table: string) {
  return (details?.tables ?? details?.profile?.tables ?? []).find(
    (candidate: any) => (candidate?.name ?? candidate?.table_name ?? candidate?.tableName) === table,
  );
}

function columnsFromResponses(structure: any, details: any, table: string): EditorColumn[] {
  const detail = tableDefinition(details, table);
  const sources: any[][] = [structure?.columns, structure?.table_structure?.columns, structure?.tableStructure?.columns, detail?.columns].filter(Array.isArray);
  const columns = new Map<string, EditorColumn>();
  for (const source of sources) {
    for (const raw of source) {
      const name = String(raw?.name ?? raw?.column_name ?? raw?.columnName ?? "").trim();
      if (raw?.child_reference ?? raw?.childReference) continue;
      if (!name || SYSTEM_COLUMNS.has(name) || raw?.system === true || raw?.is_system === true || raw?.isSystem === true) continue;
      // Only a field type: the structure's data_type is the storage type, not one.
      const fieldType = raw?.field_type ?? raw?.fieldType ?? raw?.logical_type ?? raw?.logicalType;
      const existing = columns.get(name);
      columns.set(name, { name, type: fieldType ? String(fieldType) : existing?.type });
    }
  }
  return Array.from(columns.values());
}

function obviousSteelIssue(source: string): string | null {
  const value = source.trim();
  if (!value) return tr("add-logic-err-script");
  const blocking = new Set([
    "empty-document",
    "expected-expression",
    "unexpected-close",
    "unclosed-list",
    "unterminated-string",
    "unterminated-comment",
  ]);
  const issue = diagnoseSteel(source).find((diagnostic) => blocking.has(diagnostic.code));
  return issue ? tr("logic-diagnostic-location", { message: issue.message, line: issue.startPosition.line, column: issue.startPosition.column }) : null;
}

export default function LogicPage() {
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const appliedScriptLink = useRef("");
  const linkedProfile = searchParams.get("profile");
  const linkedTable = searchParams.get("table");
  const linkedColumn = searchParams.get("column");
  useEffect(() => {
    if (linkedProfile && linkedTable) ws.setSelectedTable(linkedTable, linkedProfile);
  }, [linkedProfile, linkedTable]);
  const [tables, setTables] = useState<string[]>([]);
  const auth = useAuth();
  const scope = JSON.stringify([auth.serverId, auth.userId]);
  const saved = useLogicDrafts((state) => state.scopes[scope]);
  const selectedTable = ws.selectedTable ? `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}` : "";
  const { targetColumn, script, description, enforcement, editingScriptId } = saved?.drafts[selectedTable] ?? logicDraft(scope, selectedTable);
  function setField<K extends keyof LogicDraft>(key: K, value: SetStateAction<LogicDraft[K]>) {
    useLogicDrafts.getState().updateDraft(scope, selectedTable, (draft) => ({
      ...draft, [key]: typeof value === "function" ? value(draft[key]) : value,
    }));
  }
  const setTargetColumn = (value: SetStateAction<string>) => setField("targetColumn", value);
  const setScript = (value: SetStateAction<string>) => setField("script", value);
  const setDescription = (value: SetStateAction<string>) => setField("description", value);
  const setEditingScriptId = (value: SetStateAction<number | null>) => setField("editingScriptId", value);
  const [columns, setColumns] = useState<EditorColumn[]>([]);
  const [columnsBusy, setColumnsBusy] = useState(false);
  const [columnsError, setColumnsError] = useState("");
  const [scripts, setScripts] = useState<FormTableScript[]>([]);
  const [scriptsBusy, setScriptsBusy] = useState(false);
  const [scriptsError, setScriptsError] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [steelEditorToolbar, setSteelEditorToolbar] = useState<HTMLElement | null>(null);
  const bindSteelEditorToolbar = useCallback((element: HTMLDivElement | null) => {
    setSteelEditorToolbar(element?.querySelector('label[for="steel-editor"]')?.parentElement ?? null);
  }, []);
  const [pendingDiscard, setPendingDiscard] = useState<"clear" | FormTableScript | null>(null);
  const metadataRequest = useRef(0);
  const scriptsRequest = useRef(0);
  const saveRequest = useRef(0);
  const selectedTableRef = useRef(selectedTable);
  selectedTableRef.current = selectedTable;

  const profileTree = useWorkspaceResource(session?.profileTree);
  const [referenceTables, setReferenceTables] = useState<Record<string, SteelColumn[]>>({});
  const parts = tableParts(selectedTable);
  const relationships = useMemo<Record<string, string[]>>(() => Object.fromEntries(
    (profileTree?.profiles?.find((profile: any) => profile.name === parts?.profile)?.tables ?? []).map((table: any) => [
      table.name, (table.depends_on ?? table.dependsOn ?? []).map((dependency: any) => dependency.column_name ?? dependency.columnName),
    ]),
  ), [profileTree, parts?.profile]);

  const referenceEpoch = useRef(0);
  const requestedReferences = useRef(new Set<string>());
  useEffect(() => {
    referenceEpoch.current += 1;
    requestedReferences.current.clear();
    setReferenceTables({});
    return () => { referenceEpoch.current += 1; };
  }, [session, selectedTable, relationships]);

  const loadReferenceTable = useCallback((table: string) => {
    const selected = tableParts(selectedTable);
    if (!session?.isCurrent() || !selected || requestedReferences.current.has(table)) return;
    requestedReferences.current.add(table);
    const epoch = referenceEpoch.current;
    void api.getTableStructure(selected.profile, table).then((structure) => {
      if (epoch !== referenceEpoch.current || !session.isCurrent()) return;
      const columns = columnsFromResponses(structure, session.profileDetails(selected.profile).get(), table);
      setReferenceTables((current) => ({ ...current, [table]: columns }));
    }).catch((cause) => {
      if (epoch !== referenceEpoch.current || !session.isCurrent()) return;
      requestedReferences.current.delete(table);
      setColumnsError(translateError(cause));
    });
  }, [session, selectedTable]);

  const localIssue = useMemo(() => script.trim() ? obviousSteelIssue(script) : null, [script]);
  const existingTarget = useMemo(() => scripts.find((item) => item.targetColumn === targetColumn), [scripts, targetColumn]);

  useEffect(() => {
    void session?.profileTree.fetch().catch(() => {});
  }, [session]);

  async function loadMetadata(selection: string, force = false) {
    const parts = tableParts(selection.trim());
    const request = ++metadataRequest.current;
    setTables([]);
    if (!session?.isCurrent() || !parts) { setColumns([]); setColumnsError(""); setColumnsBusy(false); return; }
    setColumnsBusy(true);
    setColumnsError("");
    const [structure, details] = await Promise.allSettled([api.getTableStructure(parts.profile, parts.table), session.profileDetails(parts.profile).fetch({ force })]);
    if (request !== metadataRequest.current || !session.isCurrent()) return;
    const profileDetails = details.status === "fulfilled" ? details.value : undefined;
    const definition = tableDefinition(profileDetails, parts.table);
    setTables(definition && supportsCatalogFeature(definition, CatalogFeature.Scripts) ? [selection] : []);
    const nextColumns = columnsFromResponses(structure.status === "fulfilled" ? structure.value : undefined, profileDetails, parts.table);
    setColumns(nextColumns);
    setTargetColumn((current) => current || (nextColumns[0]?.name ?? ""));
    const failures = [structure.status === "rejected" ? tr("table-physical-structure") : "", details.status === "rejected" ? tr("table-profile-metadata") : ""].filter(Boolean);
    setColumnsError(failures.length ? tr("ui-could-not-load-value1-you-can-still-enter-a-target-colu", { value1: failures.join(" · ") }) : "");
    setColumnsBusy(false);
  }

  async function loadScripts(selection = selectedTable) {
    const parts = tableParts(selection.trim());
    const request = ++scriptsRequest.current;
    if (!session?.isCurrent() || !parts) { setScripts([]); setScriptsError(""); setScriptsBusy(false); return; }
    setScriptsBusy(true);
    setScriptsError("");
    try {
      const response = await api.getTableScripts(parts.profile, parts.table);
      if (request !== scriptsRequest.current || !session.isCurrent()) return;
      const loaded = formScriptsFromResponse(response);
      setScripts(loaded);
      const scriptLink = JSON.stringify([linkedProfile, linkedTable, linkedColumn]);
      if (linkedProfile === parts.profile && linkedTable === parts.table && linkedColumn && appliedScriptLink.current !== scriptLink) {
        const item = loaded.find((candidate) => candidate.targetColumn === linkedColumn);
        if (item) {
          editScript(item);
          appliedScriptLink.current = scriptLink;
        }
      }
    } catch (cause: any) {
      if (request !== scriptsRequest.current || !session.isCurrent()) return;
      setScriptsError(translateError(cause));
      setScripts([]);
    } finally {
      if (request === scriptsRequest.current && session.isCurrent()) setScriptsBusy(false);
    }
  }

  useEffect(() => {
    saveRequest.current += 1;
    setBusy(false);
    setPendingDiscard(null);
    setError(""); setOk("");
    void loadMetadata(selectedTable);
    void loadScripts(selectedTable);
    return () => { metadataRequest.current += 1; scriptsRequest.current += 1; saveRequest.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, selectedTable, scope, linkedProfile, linkedTable, linkedColumn]);

  function editScript(item: FormTableScript) {
    if ((script.length || description.length) && (script !== item.script || description !== item.description || targetColumn !== item.targetColumn)) {
      setPendingDiscard(item);
      return;
    }
    loadScriptIntoEditor(item);
  }

  function loadScriptIntoEditor(item: FormTableScript) {
    setTargetColumn(item.targetColumn); setScript(item.script); setDescription(item.description); setField("enforcement", item.enforcement); setEditingScriptId(item.id || null); setError(""); setOk("");
    document.getElementById("steel-editor")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function clearEditor() {
    setScript(""); setDescription(""); setField("enforcement", ScriptEnforcement.Strict); setEditingScriptId(null); setError(""); setOk("");
    setTargetColumn((current) => columns.some((column) => column.name === current) ? current : (columns[0]?.name ?? ""));
  }

  async function save() {
    const selection = selectedTable.trim();
    if (!session?.isCurrent() || !tables.includes(selection)) return;
    const parts = tableParts(selection);
    if (!parts) { setError(tr("msg-choose-a-table")); return; }
    const column = targetColumn.trim();
    const source = script.trim();
    if (!column) { setError(tr("msg-choose-a-target-column")); return; }
    const structuralIssue = obviousSteelIssue(source);
    if (structuralIssue) { setError(tr("dynamic-structuralissue-fix-the-local-structural-error-before-a", { structuralIssue: structuralIssue })); return; }
    const request = ++saveRequest.current;
    const isCurrent = () => request === saveRequest.current && selectedTableRef.current === selection && session.isCurrent();
    setBusy(true); setError(""); setOk("");
    try {
      const metadataProfile = parts.profile === "global" ? ws.selectedProfile || parts.profile : parts.profile;
      const resource = session.profileDetails(metadataProfile);
      const cached = resource.get();
      const definition = tableDefinition(cached, parts.table) ?? tableDefinition(await resource.fetch({ force: cached !== undefined }), parts.table);
      if (!isCurrent()) return;
      if (!definition) throw new Error(tr("msg-the-selected-table-no-longer-exists"));
      if (definition.columns?.some((candidate: any) => candidate.name === column && candidate.child_reference)) {
        throw new Error(tr("msg-choose-a-target-column"));
      }
      const expanded = await api.expandLogicReferences(source, parts.table);
      if (!isCurrent()) return;
      const expandedIssue = obviousSteelIssue(expanded);
      if (expandedIssue) throw new Error(expandedIssue);
      const response: any = await api.postTableScript({
        table_definition_id: definition.id ?? definition.table_definition_id ?? definition.tableDefinitionId,
        target_column: column,
        script: expanded,
        description: description.trim(),
        enforcement,
      });
      if (!session.isCurrent()) return;
      session.invalidateProfile(parts.profile);
      useWorkspace.getState().bumpRecordDataRevision();
      useWorkspace.getState().bumpSchemaRevision();
      if (!isCurrent()) return;
      setOk(response?.warnings ? tr("ui-logic-saved-as-script-value1-warnings", { value1: response.id ?? response.script_id ?? "?", warnings: translateSystemMessage(response.warnings) }) : tr("ui-logic-saved-as-script-value1", { value1: response?.id ?? response?.script_id ?? "?" }));
      setEditingScriptId(response?.id ?? response?.script_id ?? editingScriptId);
      await loadScripts(selection);
    } catch (cause: any) {
      if (isCurrent()) setError(translateError(cause));
    } finally {
      if (isCurrent()) setBusy(false);
    }
  }

  const empty = scripts.length === 0 && !scriptsBusy && !scriptsError;

  return (
    <PageLayout>
      <ConfirmDialog
        open={pendingDiscard !== null}
        onOpenChange={(open) => { if (!open) setPendingDiscard(null); }}
        title={tr(pendingDiscard === "clear" ? "grants-clear" : "gui-edit")}
        description={tr(pendingDiscard === "clear" ? "logic-clear-confirm" : "logic-replace-draft-confirm")}
        confirmLabel={tr(pendingDiscard === "clear" ? "grants-clear" : "users-confirm")}
        destructive
        busy={busy}
        onConfirm={() => {
          if (pendingDiscard === "clear") clearEditor();
          else if (pendingDiscard) loadScriptIntoEditor(pendingDiscard);
          setPendingDiscard(null);
        }}
      />
      <PageHeaderRow>
        <PageHeader
          className="min-w-0"
          icon={<FileCode className="h-6 w-6 text-primary-text" />}
          title={tr("nav-table-logic")}
          hint="gui-create-or-replace-computed-column-steel-scripts-with-ed"
        />
        {selectedTable && <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => {
            if (!ws.selectedProfile && parts) ws.setSelectedProfile(parts.profile);
            setSearchParams({});
            ws.setSelectedTable("", "");
          }}>{tr("logic-all-profile-scripts")}</Button>
          <RefreshButton
            className="shrink-0"
            label={tr("gui-refresh-table")}
            loading={scriptsBusy || columnsBusy || busy}
            onRefresh={() => Promise.all([loadMetadata(selectedTable, true), loadScripts(selectedTable)])}
          />
        </div>}
      </PageHeaderRow>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {ok && <FeedbackAlert tone="success">{ok}</FeedbackAlert>}

      {selectedTable ? <>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Code2 className="h-4 w-4" />
            {" "}
            {tr("msg-existing-scripts")}
            <Hint id="gui-stored-scripts-and-the-dependency-allowlists-derived-by" />
            {scriptsBusy ? (
              <Badge variant="secondary">{tr("gui-loading")}</Badge>
            ) : (
              <Badge variant="secondary">{scripts.length} {tr("msg-script-s")}</Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {scriptsError && <ErrorAlert className="mb-3">{scriptsError}</ErrorAlert>}
          {scriptsBusy ? (
            <LoadingStatus label={tr("gui-loading-scripts")} />
          ) : empty ? (
            <div className="space-y-2 rounded-lg border border-dashed bg-muted p-6 text-center">
              <SearchX className="mx-auto h-6 w-6 text-muted-foreground" />
              <p className="flex items-center justify-center gap-1.5 text-sm font-medium">
                {tr("gui-no-scripts-for-this-table")}
                <Hint id="gui-add-one-below-a-script-targets-a-column-and-is-evaluate" />
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {scripts.map((item, index) => (
                <div
                  key={item.id || `${item.targetColumn}-${index}`}
                  className={`space-y-2 rounded-lg border bg-card p-3 ${editingScriptId === item.id && item.id ? "ring-2 ring-ring" : ""}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="font-mono text-xs">{item.targetColumn}</Badge>
                    {item.targetColumnType && (
                      <span className={uiText.hint}>{item.targetColumnType}</span>
                    )}
                    {item.description && (
                      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                        {"— "}
                        {item.description}
                      </span>
                    )}
                    {editingScriptId === item.id && item.id ? (
                      <Badge>{tr("gui-editing")}</Badge>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="ml-auto h-7 text-xs"
                      onClick={() => editScript(item)}
                      disabled={busy}
                    >
                      {tr("gui-edit")}
                    </Button>
                  </div>
                  <ScriptDetails item={item} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Plus className="h-4 w-4" />
            {" "}
            {editingScriptId
              ? tr("dynamic-edit-script-editingscriptid", { editingScriptId: editingScriptId })
              : existingTarget
                ? tr("dynamic-replace-targetcolumn-logic", { targetColumn: targetColumn })
                : tr("msg-create-logic")}
            <Hint id="gui-editor-diagnostics-and-completions-provide-fast-feedbac" />
          </CardTitle>
        </CardHeader>
        <CardContent className="min-w-0">
          <form
            className="min-w-0 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="logic-target">{tr("gui-target-column")}</Label>
              {columns.length > 0 ? (
                <Select
                  value={targetColumn}
                  onValueChange={(value) => {
                    setTargetColumn(value);
                    if (value !== scripts.find((item) => item.id === editingScriptId)?.targetColumn) setEditingScriptId(null);
                  }}
                  disabled={busy || columnsBusy}
                >
                  <SelectTrigger id="logic-target" className="w-full">
                    <SelectValue placeholder={columnsBusy ? tr("msg-loading-columns") : tr("msg-choose-a-target-column-2")} />
                  </SelectTrigger>
                  <SelectContent>
                    {targetColumn && !columns.some((column) => column.name === targetColumn) && <SelectItem value={targetColumn}>{targetColumn}</SelectItem>}
                    {columns.map((column) => (
                      <SelectItem key={column.name} value={column.name}>
                        <span className="font-mono">{column.name}</span>
                        {column.type ? (
                          <span className={uiText.hint}>{column.type}</span>
                        ) : null}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id="logic-target"
                  value={targetColumn}
                  onChange={(event) => {
                    setTargetColumn(event.target.value);
                    setEditingScriptId(null);
                  }}
                  placeholder={columnsBusy ? tr("msg-loading-columns") : tr("msg-target-column")}
                  disabled={busy || columnsBusy}
                  autoComplete="off"
                />
              )}
              {columnsBusy && (
                <p className={uiText.hint} role="status">
                  {tr("gui-loading-table-columns-and-types")}
                </p>
              )}
              {columnsError && (
                <p className="text-xs text-warning-text" role="status">{columnsError}</p>
              )}
              {existingTarget && !editingScriptId && (
                <p className={uiText.hint}>
                  {tr("gui-saving-will-replace-the-existing-script-for")}
                  <code>{targetColumn}</code>
                  .
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="script-enforcement">{tr("logic-script-enforcement")}</Label>
              <Select value={String(enforcement)} onValueChange={(value) => setField("enforcement", parseScriptEnforcement(Number(value)))}>
                <SelectTrigger id="script-enforcement"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={String(ScriptEnforcement.Strict)}>{tr("logic-script-strict")}</SelectItem>
                  <SelectItem value={String(ScriptEnforcement.Overridable)}>{tr("logic-script-overridable")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 [&>div>div:first-child>label+div]:order-2" ref={bindSteelEditorToolbar}>
              <SteelEditor
                id="steel-editor"
                value={script}
                onChange={setScript}
                columns={columns}
                referenceTables={referenceTables}
                relationships={relationships}
                onReferenceTableRequested={loadReferenceTable}
                currentTable={tableParts(selectedTable)?.table}
                targetColumn={targetColumn || undefined}
                disabled={busy}
              />
              {steelEditorToolbar && createPortal(<Hint id="gui-local-diagnostics-catch-editor-level-mistakes-and-can-b" className="order-1 me-auto" />, steelEditorToolbar)}
              <p className="text-xs text-muted-foreground font-mono">@column · @table.column · @sum(table.column via anchor) · @add(table.column @quantity)</p>
              {localIssue && script.trim() && (
                <p className="text-xs text-destructive-text" role="status">
                  {tr("msg-submit-blocked-locally")}
                  {localIssue}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="logic-description">{tr("td-col-description")}</Label>
              <Input
                id="logic-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder={tr("gui-optional-purpose-or-maintenance-note")}
                disabled={busy}
              />
            </div>
            <Separator />
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => { if (script.length || description.length) setPendingDiscard("clear"); else clearEditor(); }} disabled={busy}>
                {tr("grants-clear")}
              </Button>
              <Button
                type="submit"
                disabled={busy || columnsBusy || !tables.includes(selectedTable) || !targetColumn.trim() || !script.trim() || Boolean(localIssue)}
              >
                {busy ? tr("msg-saving") : existingTarget || editingScriptId ? tr("msg-save-replacement") : tr("msg-save-logic")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      </> : <ProfileScriptBrowser
        key={JSON.stringify([scope, ws.selectedProfile])}
        profile={ws.selectedProfile}
        onEdit={(table, item) => {
          appliedScriptLink.current = "";
          ws.setSelectedTable(table.table, table.profile);
          setSearchParams({ profile: table.profile, table: table.table, column: item.targetColumn });
        }}
        onCreate={(table) => {
          ws.setSelectedTable(table.table, table.profile);
          setSearchParams({ profile: table.profile, table: table.table });
        }}
      />}
    </PageLayout>
  );
}
