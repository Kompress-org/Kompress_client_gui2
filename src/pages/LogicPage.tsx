import { CatalogFeature, supportsCatalogFeature, aggregateOperationLabel, ledgerEffectOperationLabel } from "@/lib/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { api } from "@/api/tauri";
import { SteelEditor } from "@/components/logic/SteelEditor";
import { useLogicDrafts, logicDraft, type LogicDraft } from "@/stores/logicDrafts";
import { useAuth, useWorkspace } from "@/stores/app";
import { formScriptsFromResponse, type FormScriptDependency, type FormTableScript } from "@/lib/forms/scripts";
import { diagnoseSteel, type SteelColumn } from "@/lib/forms/steelEditor";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Code2, FileCode, Plus, RefreshCw, SearchX } from "lucide-react";

type EditorColumn = SteelColumn;

const SYSTEM_COLUMNS = new Set(["id", "deleted", "created_at", "row_revision"]);

function tableParts(value: string): { profile: string; table: string } | null {
  const dot = value.indexOf(".");
  if (dot <= 0 || dot === value.length - 1) return null;
  return { profile: value.slice(0, dot), table: value.slice(dot + 1) };
}

function columnsFromResponses(structure: any, details: any, table: string): EditorColumn[] {
  const detail = (details?.tables ?? details?.profile?.tables ?? []).find(
    (candidate: any) => (candidate?.name ?? candidate?.table_name ?? candidate?.tableName) === table,
  );
  const sources: any[][] = [structure?.columns, structure?.table_structure?.columns, structure?.tableStructure?.columns, detail?.columns].filter(Array.isArray);
  const columns = new Map<string, EditorColumn>();
  for (const source of sources) {
    for (const raw of source) {
      const name = String(raw?.name ?? raw?.column_name ?? raw?.columnName ?? "").trim();
      if (!name || SYSTEM_COLUMNS.has(name) || raw?.system === true || raw?.is_system === true || raw?.isSystem === true) continue;
      const fieldType = raw?.field_type ?? raw?.fieldType ?? raw?.logical_type ?? raw?.logicalType ?? raw?.data_type ?? raw?.dataType ?? raw?.type;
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

function dependencyLabel(dependency: FormScriptDependency): string {
  if (dependency.kind.kind === "columnAccess") return tr("ui-value1-column", { value1: dependency.targetTable ? `${dependency.targetTable}.` : "", column: dependency.kind.column });
  if (dependency.kind.kind === "relatedAggregate") return tr("ui-operation-value2-via-viatable", { operation: aggregateOperationLabel(dependency.kind.operation), value2: dependency.kind.column ? ` ${dependency.kind.column}` : "", viaTable: dependency.kind.viaTable });
  return tr("ui-operation-column", { operation: ledgerEffectOperationLabel(dependency.kind.operation), column: dependency.kind.column });
}

export default function LogicPage() {
  const ws = useWorkspace();
  const [tables, setTables] = useState<string[]>([]);
  const auth = useAuth();
  const scope = JSON.stringify([auth.serverId, auth.username]);
  const saved = useLogicDrafts((state) => state.scopes[scope]);
  const selectedTable = saved?.selectedTable ?? (ws.selectedTable ? `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}` : "");
  const setSelectedTable = (value: SetStateAction<string>) => {
    const current = useLogicDrafts.getState().scopes[scope]?.selectedTable ?? selectedTable;
    useLogicDrafts.getState().selectTable(scope, typeof value === "function" ? value(current) : value);
  };
  const { targetColumn, script, description, editingScriptId } = saved?.drafts[selectedTable] ?? logicDraft(scope, selectedTable);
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
  const [pendingDiscard, setPendingDiscard] = useState<"clear" | FormTableScript | null>(null);
  const metadataRequest = useRef(0);
  const scriptsRequest = useRef(0);
  const saveRequest = useRef(0);
  const selectedTableRef = useRef(selectedTable);
  selectedTableRef.current = selectedTable;

  const [profileTree, setProfileTree] = useState<any>(null);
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
  }, [selectedTable, relationships]);

  const loadReferenceTable = useCallback((table: string) => {
    const selected = tableParts(selectedTable);
    if (!selected || requestedReferences.current.has(table)) return;
    requestedReferences.current.add(table);
    const epoch = referenceEpoch.current;
    void api.getTableStructure(selected.profile, table).then((structure) => {
      if (epoch === referenceEpoch.current) setReferenceTables((current) => ({ ...current, [table]: columnsFromResponses(structure, undefined, table) }));
    }).catch((cause) => {
      if (epoch !== referenceEpoch.current) return;
      requestedReferences.current.delete(table);
      setColumnsError(translateError(cause));
    });
  }, [selectedTable]);

  const localIssue = useMemo(() => script.trim() ? obviousSteelIssue(script) : null, [script]);
  const existingTarget = useMemo(() => scripts.find((item) => item.targetColumn === targetColumn), [scripts, targetColumn]);

  useEffect(() => {
    let cancelled = false;
    api.getProfileTree().then(async (tree: any) => {
      if (cancelled) return;
      setProfileTree(tree);
      const list: string[] = [];
      const profiles = tree?.profiles ?? [];
      const details = await Promise.all(profiles.map((profile: any) => api.getProfileDetails(profile.name)));
      if (cancelled) return;
      for (const [index, profile] of profiles.entries()) {
        for (const table of (details[index] as any).tables ?? []) {
          if (supportsCatalogFeature(table, CatalogFeature.Scripts)) list.push(`${table.profile_name || profile.name}.${table.name}`);
        }
      }
      const sorted = Array.from(new Set(list)).sort();
      setTables(sorted);
      const workspaceTable = ws.selectedTable ? `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}` : "";
      setSelectedTable((current) => sorted.includes(current) ? current : (workspaceTable && sorted.includes(workspaceTable) ? workspaceTable : sorted[0] || ""));
    }).catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadMetadata(selection: string) {
    const parts = tableParts(selection.trim());
    const request = ++metadataRequest.current;
    if (!parts) { setColumns([]); setColumnsError(""); setColumnsBusy(false); return; }
    setColumnsBusy(true);
    setColumnsError("");
    const [structure, details] = await Promise.allSettled([api.getTableStructure(parts.profile, parts.table), api.getProfileDetails(parts.profile)]);
    if (request !== metadataRequest.current) return;
    const nextColumns = columnsFromResponses(structure.status === "fulfilled" ? structure.value : undefined, details.status === "fulfilled" ? details.value : undefined, parts.table);
    setColumns(nextColumns);
    setTargetColumn((current) => current || (nextColumns[0]?.name ?? ""));
    const failures = [structure.status === "rejected" ? tr("table-physical-structure") : "", details.status === "rejected" ? tr("table-profile-metadata") : ""].filter(Boolean);
    setColumnsError(failures.length ? tr("ui-could-not-load-value1-you-can-still-enter-a-target-colu", { value1: failures.join(" · ") }) : "");
    setColumnsBusy(false);
  }

  async function loadScripts(selection = selectedTable) {
    const parts = tableParts(selection.trim());
    const request = ++scriptsRequest.current;
    if (!parts) { setScripts([]); setScriptsError(""); setScriptsBusy(false); return; }
    setScriptsBusy(true);
    setScriptsError("");
    try {
      const response = await api.getTableScripts(parts.profile, parts.table);
      if (request !== scriptsRequest.current) return;
      setScripts(formScriptsFromResponse(response));
    } catch (cause: any) {
      if (request !== scriptsRequest.current) return;
      setScriptsError(translateError(cause));
      setScripts([]);
    } finally {
      if (request === scriptsRequest.current) setScriptsBusy(false);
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
  }, [selectedTable, scope]);

  function editScript(item: FormTableScript) {
    if ((script.length || description.length) && (script !== item.script || description !== item.description || targetColumn !== item.targetColumn)) {
      setPendingDiscard(item);
      return;
    }
    loadScriptIntoEditor(item);
  }

  function loadScriptIntoEditor(item: FormTableScript) {
    setTargetColumn(item.targetColumn); setScript(item.script); setDescription(item.description); setEditingScriptId(item.id || null); setError(""); setOk("");
    document.getElementById("steel-editor")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function clearEditor() {
    setScript(""); setDescription(""); setEditingScriptId(null); setError(""); setOk("");
    setTargetColumn((current) => columns.some((column) => column.name === current) ? current : (columns[0]?.name ?? ""));
  }

  async function save() {
    const selection = selectedTable.trim();
    if (!tables.includes(selection)) return;
    const parts = tableParts(selection);
    if (!parts) { setError(tr("msg-choose-a-table")); return; }
    const column = targetColumn.trim();
    const source = script.trim();
    if (!column) { setError(tr("msg-choose-a-target-column")); return; }
    const structuralIssue = obviousSteelIssue(source);
    if (structuralIssue) { setError(tr("dynamic-structuralissue-fix-the-local-structural-error-before-a", { structuralIssue: structuralIssue })); return; }
    const request = ++saveRequest.current;
    setBusy(true); setError(""); setOk("");
    try {
      const details: any = await api.getProfileDetails(parts.profile);
      const definition = (details?.tables ?? details?.profile?.tables ?? []).find((candidate: any) => (candidate?.name ?? candidate?.table_name ?? candidate?.tableName) === parts.table);
      if (!definition) throw new Error(tr("msg-the-selected-table-no-longer-exists"));
      const expanded = await api.expandLogicReferences(source, parts.table);
      if (request !== saveRequest.current || selectedTableRef.current !== selection) return;
      const expandedIssue = obviousSteelIssue(expanded);
      if (expandedIssue) throw new Error(expandedIssue);
      const response: any = await api.postTableScript({
        table_definition_id: definition.id ?? definition.table_definition_id ?? definition.tableDefinitionId,
        target_column: column,
        script: expanded,
        description: description.trim(),
      });
      if (request !== saveRequest.current || selectedTableRef.current !== selection) return;
      setOk(response?.warnings ? tr("ui-logic-saved-as-script-value1-warnings", { value1: response.id ?? response.script_id ?? "?", warnings: response.warnings }) : tr("ui-logic-saved-as-script-value1", { value1: response?.id ?? response?.script_id ?? "?" }));
      setEditingScriptId(response?.id ?? response?.script_id ?? editingScriptId);
      await loadScripts(selection);
    } catch (cause: any) {
      if (request === saveRequest.current && selectedTableRef.current === selection) setError(translateError(cause));
    } finally {
      if (request === saveRequest.current) setBusy(false);
    }
  }

  const empty = scripts.length === 0 && !scriptsBusy && !scriptsError;

  return (
    <div className="min-w-0 max-w-6xl space-y-4 overflow-x-hidden">
      <Dialog open={pendingDiscard !== null} onOpenChange={(open) => { if (!open) setPendingDiscard(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr(pendingDiscard === "clear" ? "grants-clear" : "gui-edit")}</DialogTitle>
            <DialogDescription>{tr(pendingDiscard === "clear" ? "logic-clear-confirm" : "logic-replace-draft-confirm")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingDiscard(null)}>{tr("common-cancel")}</Button>
            <Button type="button" variant="destructive" disabled={busy} onClick={() => {
              if (pendingDiscard === "clear") clearEditor();
              else if (pendingDiscard) loadScriptIntoEditor(pendingDiscard);
              setPendingDiscard(null);
            }}>{tr(pendingDiscard === "clear" ? "grants-clear" : "users-confirm")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <FileCode className="h-6 w-6 text-primary" />
          {tr("nav-table-logic")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {tr("gui-create-or-replace-computed-column-steel-scripts-with-ed")}
        </p>
      </div>
      {error && (
        <Alert variant="destructive" role="alert">
          <AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription>
        </Alert>
      )}
      {ok && (
        <Alert role="status">
          <AlertDescription className="whitespace-pre-wrap">{ok}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-base">{tr("gui-select-table")}</CardTitle>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto h-7"
              onClick={() => {
                void loadMetadata(selectedTable);
                void loadScripts(selectedTable);
              }}
              disabled={scriptsBusy || columnsBusy || busy}
            >
              <RefreshCw className={`mr-1 h-3 w-3 ${scriptsBusy || columnsBusy ? "animate-spin" : ""}`} />
              {tr("gui-refresh-table")}
            </Button>
          </div>
          <CardDescription>{tr("gui-table-logic-is-per-table-pick-a-non-system-table")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Label htmlFor="logic-table" className="sr-only">{tr("td-col-table")}</Label>
          <Select value={selectedTable} onValueChange={setSelectedTable} disabled={busy}>
            <SelectTrigger id="logic-table" className="w-full">
              <SelectValue placeholder={tr("gui-profile-table")} />
            </SelectTrigger>
            <SelectContent>
              {tables.map((table) => (
                <SelectItem key={table} value={table}>{table}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Code2 className="h-4 w-4" />
            {" "}
            {tr("msg-existing-scripts")}
            {scriptsBusy ? (
              <Badge variant="secondary">{tr("gui-loading")}</Badge>
            ) : (
              <Badge variant="secondary">{scripts.length} {tr("msg-script-s")}</Badge>
            )}
          </CardTitle>
          <CardDescription>
            {tr("gui-stored-scripts-and-the-dependency-allowlists-derived-by")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {scriptsError && (
            <Alert variant="destructive" className="mb-3">
              <AlertDescription className="whitespace-pre-wrap">{scriptsError}</AlertDescription>
            </Alert>
          )}
          {scriptsBusy ? (
            <p className="text-sm text-muted-foreground" role="status">{tr("gui-loading-scripts")}</p>
          ) : empty ? (
            <div className="space-y-2 rounded-lg border border-dashed bg-muted/20 p-6 text-center">
              <SearchX className="mx-auto h-6 w-6 text-muted-foreground" />
              <p className="text-sm font-medium">{tr("gui-no-scripts-for-this-table")}</p>
              <p className="text-xs text-muted-foreground">
                {tr("gui-add-one-below-a-script-targets-a-column-and-is-evaluate")}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {scripts.map((item, index) => (
                <div
                  key={item.id || `${item.targetColumn}-${index}`}
                  className={`space-y-2 rounded-lg border bg-card p-3 ${editingScriptId === item.id && item.id ? "ring-2 ring-primary/30" : ""}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="font-mono text-xs">{item.targetColumn}</Badge>
                    {item.targetColumnType && (
                      <span className="text-xs text-muted-foreground">{item.targetColumnType}</span>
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
                  {item.dependencies.length > 0 ? (
                    <div
                      className="flex flex-wrap gap-1"
                      aria-label={tr("logic-dependencies-for", { column: item.targetColumn })}
                    >
                      {item.dependencies.map((dependency, dependencyIndex) => (
                        <Badge
                          key={`${dependencyLabel(dependency)}-${dependencyIndex}`}
                          variant="secondary"
                          className="font-normal"
                        >
                          {dependencyLabel(dependency)}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">{tr("gui-no-stored-dependencies")}</p>
                  )}
                  <div className="max-w-full overflow-x-auto rounded border bg-muted/30">
                    <pre className="min-w-max p-2 font-mono text-xs whitespace-pre">{item.script}</pre>
                  </div>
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
          </CardTitle>
          <CardDescription>
            {tr("gui-editor-diagnostics-and-completions-provide-fast-feedbac")}
          </CardDescription>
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
                          <span className="text-xs text-muted-foreground">{column.type}</span>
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
                <p className="text-xs text-muted-foreground" role="status">
                  {tr("gui-loading-table-columns-and-types")}
                </p>
              )}
              {columnsError && (
                <p className="text-xs text-warning-text" role="status">{columnsError}</p>
              )}
              {existingTarget && !editingScriptId && (
                <p className="text-xs text-muted-foreground">
                  {tr("gui-saving-will-replace-the-existing-script-for")}
                  <code>{targetColumn}</code>
                  .
                </p>
              )}
            </div>

            <div className="space-y-2">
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
              <p className="text-xs text-muted-foreground font-mono">@column · @table.column · @sum(table.column via anchor) · @add(table.column @quantity)</p>
              <p className="text-xs text-muted-foreground">
                {tr("gui-local-diagnostics-catch-editor-level-mistakes-and-can-b")}
              </p>
              {localIssue && script.trim() && (
                <p className="text-xs text-destructive" role="status">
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
    </div>
  );
}
