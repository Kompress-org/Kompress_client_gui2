import { useDeferredLoading } from "@/shared/utils/useDeferredLoading";
import { fetchTableMetadata, peekTableMetadata } from "@/records/lib/recordPrefetch";
import { translateSystemMessage } from "@/i18n";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { CatalogFeature, supportsCatalogFeature, ScriptEnforcement, parseScriptEnforcement } from "@/shared/utils/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import { tablesApi } from "@/tables/api";
import { editableTableColumns, tableDefinition, tableParts } from "@/tables/lib/tableColumns";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { reviewScriptReplacement } from "./lib/scriptReplacement";
import { scriptsApi } from "@/scripts/api";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { SteelEditor } from "@/scripts/components/SteelEditor";
import { ProfileScriptBrowser } from "@/scripts/components/ProfileScriptBrowser";
import { ScriptDetails } from "@/scripts/components/ScriptDetails";
import { useLogicDrafts, logicDraft, type LogicDraft } from "@/scripts/logicDrafts";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import { formScriptsFromResponse, type FormTableScript } from "@/records/lib/scripts";
import { diagnoseSteel, type SteelColumn } from "@/scripts/lib/steelEditor";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Badge } from "@/shared/ui/badge";
import { Separator } from "@/shared/ui/separator";
import { Code2, FileCode, Plus, SearchX } from "lucide-react";
import { uiText } from "@/shared/utils/uiText";
import { ConfirmDialog } from "@/shared/layout/ConfirmDialog";
import { PageHeader } from "@/shared/layout/PageHeader";
import { Hint } from "@/shared/ui/hint";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";

type EditorColumn = SteelColumn;

function columnsFromResponses(structure: any, details: any, table: string): EditorColumn[] {
  return editableTableColumns(structure, details, table).map((column) => ({
    name: column.name,
    // Only a field type: the structure's data_type is the storage type, not one.
    type: column.fieldType,
  }));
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
  const auth = useAuth();
  const scope = JSON.stringify([auth.serverId, auth.userId]);
  const saved = useLogicDrafts((state) => state.scopes[scope]);
  const selectedTable = ws.selectedTable ? `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}` : "";
  const { targetColumn, script, description, displayEquation, enforcement, editingScriptId } = saved?.drafts[selectedTable] ?? logicDraft(scope, selectedTable);
  function setField<K extends keyof LogicDraft>(key: K, value: SetStateAction<LogicDraft[K]>) {
    useLogicDrafts.getState().updateDraft(scope, selectedTable, (draft) => ({
      ...draft, [key]: typeof value === "function" ? value(draft[key]) : value,
    }));
  }
  const setTargetColumn = (value: SetStateAction<string>) => setField("targetColumn", value);
  const setScript = (value: SetStateAction<string>) => setField("script", value);
  const setDescription = (value: SetStateAction<string>) => setField("description", value);
  const setDisplayEquation = (value: SetStateAction<string>) => setField("displayEquation", value);
  const setEditingScriptId = (value: SetStateAction<number | null>) => setField("editingScriptId", value);
  const [columns, setColumns] = useState<EditorColumn[]>([]);
  const [columnsError, setColumnsError] = useState("");
  const [scripts, setScripts] = useState<FormTableScript[]>([]);
  const [scriptsBusy, setScriptsBusy] = useState(false);
  const showScriptsLoading = useDeferredLoading(scriptsBusy);
  const [loadedTable, setLoadedTable] = useState<{ session: typeof session; selection: string; metadataProfile: string; supportsScripts: boolean }>();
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
  const saveRequest = useRef(0);
  const selectedTableRef = useRef(selectedTable);
  selectedTableRef.current = selectedTable;

  const profileTree = useWorkspaceResource(session?.profileTree);
  const [referenceTables, setReferenceTables] = useState<Record<string, SteelColumn[]>>({});
  const parts = tableParts(selectedTable);
  const metadataProfile = parts?.profile === "global" ? ws.selectedProfile || parts.profile : parts?.profile;
  const tableLoaded = !!loadedTable && loadedTable.session === session && loadedTable.selection === selectedTable
    && loadedTable.metadataProfile === metadataProfile;
  const canSaveScripts = tableLoaded && loadedTable?.supportsScripts === true;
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
    void tablesApi.getTableStructure(selected.profile, table).then((structure) => {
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
  const existingTarget = useMemo(() => tableLoaded ? scripts.find((item) => item.targetColumn === targetColumn) : undefined, [tableLoaded, scripts, targetColumn]);

  useEffect(() => {
    void session?.profileTree.fetch().catch(() => {});
  }, [session]);

  async function loadTable(selection: string, force = false) {
    const parts = tableParts(selection.trim());
    const request = ++metadataRequest.current;
    if (!session?.isCurrent() || !parts) {
      setLoadedTable(undefined);
      setColumns([]);
      setScripts([]);
      setColumnsError("");
      setScriptsError("");
      setScriptsBusy(false);
      return;
    }
    const metadataProfile = parts.profile === "global" ? ws.selectedProfile || parts.profile : parts.profile;
    const schemaRevision = useWorkspace.getState().schemaRevision;
    const isCurrent = () => request === metadataRequest.current && session.isCurrent();
    setScriptsBusy(true);
    setScriptsError("");
    setColumnsError("");
    const metadata = (!force && peekTableMetadata(session, schemaRevision, parts.profile, metadataProfile, parts.table))
      || await fetchTableMetadata(session, schemaRevision, parts.profile, metadataProfile, parts.table, { force }).catch(() => undefined);
    if (!isCurrent()) return;

    let structure = metadata?.structure;
    let details = metadata?.details;
    let loaded = metadata?.scripts ?? [];
    if (!metadata?.complete) {
      const [structureResult, detailsResult, scriptsResult] = await Promise.allSettled([
        tablesApi.getTableStructure(metadataProfile, parts.table),
        session.profileDetails(metadataProfile).fetch({ force }),
        scriptsApi.getTableScripts(parts.profile, parts.table).then(formScriptsFromResponse),
      ]);
      if (!isCurrent()) return;
      structure = structureResult.status === "fulfilled" ? structureResult.value : undefined;
      details = detailsResult.status === "fulfilled" ? detailsResult.value : undefined;
      const failures = [structureResult.status === "rejected" ? tr("table-physical-structure") : "",
        detailsResult.status === "rejected" ? tr("table-profile-metadata") : ""].filter(Boolean);
      if (failures.length) setColumnsError(tr("ui-could-not-load-value1-you-can-still-enter-a-target-colu", { value1: failures.join(" · ") }));
      loaded = scriptsResult.status === "fulfilled" ? scriptsResult.value : [];
      if (scriptsResult.status === "rejected") setScriptsError(translateError(scriptsResult.reason));
    }

    const definition = tableDefinition(details, parts.table);
    const supportsScripts = !!definition && supportsCatalogFeature(definition, CatalogFeature.Scripts);
    const nextColumns = columnsFromResponses(structure, details, parts.table);
    setColumns(nextColumns);
    setTargetColumn((current) => current || (nextColumns[0]?.name ?? ""));
    setScripts(loaded);
    setLoadedTable({ session, selection, metadataProfile, supportsScripts });
    setScriptsBusy(false);
    const scriptLink = JSON.stringify([linkedProfile, linkedTable, linkedColumn]);
    if (linkedProfile === parts.profile && linkedTable === parts.table && linkedColumn && appliedScriptLink.current !== scriptLink) {
      const item = loaded.find((candidate) => candidate.targetColumn === linkedColumn);
      if (item) {
        editScript(item);
        appliedScriptLink.current = scriptLink;
      }
    }
  }

  useEffect(() => {
    saveRequest.current += 1;
    setBusy(false);
    setPendingDiscard(null);
    setError(""); setOk("");
    void loadTable(selectedTable);
    return () => { metadataRequest.current += 1; saveRequest.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, selectedTable, metadataProfile, scope, linkedProfile, linkedTable, linkedColumn]);

  function editScript(item: FormTableScript) {
    if ((script.length || description.length || displayEquation.length)
      && (script !== item.script || description !== item.description || displayEquation !== item.displayEquation || targetColumn !== item.targetColumn)) {
      setPendingDiscard(item);
      return;
    }
    loadScriptIntoEditor(item);
  }

  function loadScriptIntoEditor(item: FormTableScript) {
    setTargetColumn(item.targetColumn); setScript(item.script); setDescription(item.description); setDisplayEquation(item.displayEquation); setField("enforcement", item.enforcement); setEditingScriptId(item.id || null); setError(""); setOk("");
    document.getElementById("steel-editor")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function clearEditor() {
    setScript(""); setDescription(""); setDisplayEquation(""); setField("enforcement", ScriptEnforcement.Strict); setEditingScriptId(null); setError(""); setOk("");
    setTargetColumn((current) => columns.some((column) => column.name === current) ? current : (columns[0]?.name ?? ""));
  }

  const guardScript = useGuardedAction(session, selectedTable, metadataProfile, scripts, canSaveScripts,
    script, targetColumn, description, displayEquation, enforcement, editingScriptId, ws.schemaRevision);

  async function save() {
    const selection = selectedTable.trim();
    if (busy || !session?.isCurrent() || scriptsBusy || !canSaveScripts) return;
    const parts = tableParts(selection);
    if (!parts) { setError(tr("msg-choose-a-table")); return; }
    const column = targetColumn.trim();
    const source = script.trim();
    if (!column) { setError(tr("msg-choose-a-target-column")); return; }
    const structuralIssue = obviousSteelIssue(source);
    if (structuralIssue) { setError(tr("dynamic-structuralissue-fix-the-local-structural-error-before-a", { structuralIssue: structuralIssue })); return; }
    await guardScript(null, async (currentDraft) => {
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
        const expanded = await scriptsApi.expandLogicReferences(source);
        if (!isCurrent()) return;
        const expandedIssue = obviousSteelIssue(expanded);
        if (expandedIssue) throw new Error(expandedIssue);
        if (!currentDraft()) return;
        const decision = await reviewScriptReplacement(
          scripts.find((item) => item.targetColumn === column),
          async () => formScriptsFromResponse(await scriptsApi.getTableScripts(parts.profile, parts.table))
            .find((item) => item.targetColumn === column),
          {
            title: tr("msg-save-replacement"),
            description: tr("impact-script", { table: selection, column }),
            confirmLabel: tr("msg-save-replacement"),
            destructive: true,
          },
          () => isCurrent() && currentDraft(),
        );
        if (!isCurrent() || !currentDraft() || decision === "cancel") return;
        if (decision === "stale") { setError(tr("impact-script-stale")); return; }
        const response: any = await scriptsApi.postTableScript({
          table_definition_id: definition.id ?? definition.table_definition_id ?? definition.tableDefinitionId,
          target_column: column,
          script: expanded,
          description: description.trim(),
          display_equation: displayEquation.trim(),
          enforcement,
        });
        if (!session.isCurrent()) return;
        session.invalidateProfile(parts.profile);
        useWorkspace.getState().bumpRecordDataRevision();
        useWorkspace.getState().bumpSchemaRevision();
        if (!isCurrent()) return;
        setOk(response?.warnings ? tr("ui-logic-saved-as-script-value1-warnings", { value1: response.id ?? response.script_id ?? "?", warnings: translateSystemMessage(response.warnings) }) : tr("ui-logic-saved-as-script-value1", { value1: response?.id ?? response?.script_id ?? "?" }));
        setEditingScriptId(response?.id ?? response?.script_id ?? editingScriptId);
        await loadTable(selection);
      } catch (cause: any) {
        if (isCurrent()) setError(translateError(cause));
      } finally {
        if (isCurrent()) setBusy(false);
      }
    });
  }

  const waitingForColumns = columns.length === 0 && showScriptsLoading;
  const empty = scripts.length === 0 && tableLoaded && !scriptsBusy && !scriptsError;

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
            loading={scriptsBusy || busy}
            onRefresh={() => loadTable(selectedTable, true)}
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
            {scripts.length === 0 && showScriptsLoading ? (
              <Badge variant="secondary">{tr("gui-loading")}</Badge>
            ) : (
              <Badge variant="secondary">{scripts.length} {tr("msg-script-s")}</Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {scriptsError && <ErrorAlert className="mb-3">{scriptsError}</ErrorAlert>}
          {scripts.length === 0 && showScriptsLoading ? (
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
                    {item.displayEquation && (
                      <code className="min-w-0 max-w-full truncate rounded bg-muted px-1.5 py-0.5 font-mono text-xs" title={item.displayEquation}>
                        {item.displayEquation}
                      </code>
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
                      disabled={busy || !tableLoaded || scriptsBusy}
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
                  disabled={busy || !tableLoaded || scriptsBusy}
                >
                  <SelectTrigger id="logic-target" className="w-full">
                    <SelectValue placeholder={waitingForColumns ? tr("msg-loading-columns") : tr("msg-choose-a-target-column-2")} />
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
                  placeholder={waitingForColumns ? tr("msg-loading-columns") : tr("msg-target-column")}
                  disabled={busy || !tableLoaded || scriptsBusy}
                  autoComplete="off"
                />
              )}
              {waitingForColumns && (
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
                placeholder={tr("logic-description-placeholder")}
                disabled={busy}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="logic-display-equation">{tr("logic-display-equation")}</Label>
              <Input
                id="logic-display-equation"
                className="font-mono"
                value={displayEquation}
                onChange={(event) => setDisplayEquation(event.target.value)}
                placeholder={tr("logic-display-equation-placeholder")}
                disabled={busy}
              />
            </div>
            <Separator />
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => { if (script.length || description.length || displayEquation.length) setPendingDiscard("clear"); else clearEditor(); }} disabled={busy}>
                {tr("grants-clear")}
              </Button>
              <Button
                type="submit"
                disabled={busy || scriptsBusy || !canSaveScripts || !targetColumn.trim() || !script.trim() || Boolean(localIssue)}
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
