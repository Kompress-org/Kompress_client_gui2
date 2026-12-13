import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Code2, Copy, Plus, Save, Trash2 } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { SteelEditor } from "@/scripts/components/SteelEditor";
import { Button } from "@/shared/ui/button";
import { Badge } from "@/shared/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Checkbox } from "@/shared/ui/checkbox";
import { Hint } from "@/shared/ui/hint";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";
import { CatalogFeature, supportsCatalogFeature } from "@/shared/utils/protocolEnums";
import { tablesApi } from "@/tables/api";
import { editableTableColumns, tableParts } from "@/tables/lib/tableColumns";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { useWorkspace } from "@/workspace/store";
import { interactionsApi } from "./api";
import { ConditionGroupEditor, createDefaultClause } from "./ConditionGroupEditor";
import { DialogEditor } from "./DialogEditor";
import { createInteractionSteelCompletionSource } from "./interactionSteelCompletions";
import {
  INTERACTION_SAVE_SCOPES,
  INTERACTION_TRIGGER_EVENTS,
  ruleDialogs,
  type InteractionColumn,
  type InteractionDialog,
  type InteractionSaveScope,
  type InteractionTriggerEvent,
  type TableInteractionRule,
} from "./types";

const EVENT_LABEL_KEY: Record<InteractionTriggerEvent, string> = {
  before_save: "interactions-event-before-save",
  before_delete: "interactions-event-before-delete",
};

const SCOPE_LABEL_KEY: Record<InteractionSaveScope, string> = {
  both: "interactions-scope-both",
  create: "interactions-scope-create",
  update: "interactions-scope-update",
};

function uniqueId(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

function columnsFromStructure(structure: any, details: any, tableName: string): InteractionColumn[] {
  return editableTableColumns(structure, details, tableName).map((column) => ({
    name: column.name,
    field_type: column.fieldType ?? column.storageType ?? "text",
    ...(column.currency ? { currency: column.currency } : {}),
  }));
}

function createNewRule(existing: readonly TableInteractionRule[], columns: readonly InteractionColumn[]): TableInteractionRule {
  const ruleNames = new Set(existing.map((rule) => rule.name));
  const dialogIds = new Set(existing.flatMap((rule) => ruleDialogs(rule).map((dialog) => dialog.id)));
  const name = uniqueId("rule", ruleNames);
  const dialogId = uniqueId("confirm-dialog", dialogIds);
  const firstColumn = columns[0]?.name ?? "";
  return {
    name,
    description: "",
    enabled: true,
    position: existing.length,
    event: "before_save",
    save_scope: "both",
    only_when_changed_columns: [],
    condition: {
      kind: "simple",
      combinator: "any",
      items: [createDefaultClause(columns)],
    },
    dialog: {
      id: dialogId,
      title: tr("interactions-default-dialog-title"),
      body: "",
      tone: "warning",
      buttons: [
        {
          id: "proceed",
          label: tr("interactions-default-proceed-label"),
          variant: "default",
          continuation: { kind: "proceed" },
        },
        {
          id: "cancel",
          label: tr("common-cancel"),
          variant: "outline",
          continuation: firstColumn ? { kind: "cancel", focus_column: firstColumn } : { kind: "cancel" },
        },
      ],
    },
    extra_dialogs: [],
  };
}

export default function InteractionsPage() {
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const selectedTable = ws.selectedTable ? `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}` : "";
  const [availableTables, setAvailableTables] = useState<string[]>([]);
  const [columns, setColumns] = useState<InteractionColumn[]>([]);
  const [rules, setRules] = useState<TableInteractionRule[]>([]);
  const [rowVersion, setRowVersion] = useState("1");
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [converting, setConverting] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const loadSeq = useRef(0);

  const loadTables = useCallback(async () => {
    if (!session?.isCurrent()) return;
    try {
      const tree = await session.profileTree.fetch();
      if (!session.isCurrent()) return;
      const lists = await Promise.all((tree.profiles ?? []).map(async (profile) => {
        const details = await session.profileDetails(profile.name).fetch();
        const tables: { name: string; profile_name?: string; catalog_features?: number[] }[] = details.tables ?? [];
        return tables
          .filter((table) => supportsCatalogFeature(table, CatalogFeature.WriteRows))
          .map((table) => `${table.profile_name || profile.name}.${table.name}`);
      }));
      if (session.isCurrent()) {
        setAvailableTables(Array.from(new Set(lists.flat())).sort());
      }
    } catch (err) {
      if (session.isCurrent()) setError(translateError(err));
    }
  }, [session]);

  useEffect(() => {
    setError("");
    setOk("");
    void loadTables();
  }, [loadTables]);

  const loadTableData = useCallback(async (force = false) => {
    const seq = ++loadSeq.current;
    setError("");
    setOk("");
    const parts = tableParts(selectedTable);
    if (!session?.isCurrent() || !parts) {
      setColumns([]);
      setRules([]);
      setSelectedIndex(0);
      return;
    }
    const { profile, table } = parts;
    const metadataProfile = profile === "global" ? ws.selectedProfile || profile : profile;
    setBusy(true);
    try {
      const [structure, details, loaded] = await Promise.all([
        tablesApi.getTableStructure(metadataProfile, table),
        session.profileDetails(metadataProfile).fetch({ force }),
        interactionsApi.getTableInteractions(profile, table),
      ]);
      if (seq !== loadSeq.current || !session.isCurrent()) return;
      setColumns(columnsFromStructure(structure, details, table));
      setRules(loaded.rules);
      setRowVersion(loaded.row_version);
      setSelectedIndex(loaded.rules.length > 0 ? 0 : -1);
    } catch (err) {
      if (seq === loadSeq.current && session.isCurrent()) setError(translateError(err));
    } finally {
      if (seq === loadSeq.current && session.isCurrent()) setBusy(false);
    }
  }, [selectedTable, session, ws.selectedProfile]);

  useEffect(() => {
    void loadTableData();
  }, [loadTableData]);

  const allDialogIds = useMemo(
    () => rules.flatMap((rule) => ruleDialogs(rule).map((dialog) => dialog.id)).filter(Boolean),
    [rules],
  );
  const steelColumns = useMemo(
    () => columns.map((column) => ({ name: column.name, type: column.field_type })),
    [columns],
  );
  const steelContextRef = useRef({ columns: columns.map((column) => column.name), dialogIds: allDialogIds });
  steelContextRef.current = { columns: columns.map((column) => column.name), dialogIds: allDialogIds };
  const interactionCompletions = useMemo(
    () => createInteractionSteelCompletionSource(() => steelContextRef.current),
    [],
  );

  const selectedRule = selectedIndex >= 0 && selectedIndex < rules.length ? rules[selectedIndex] : null;
  const tableShortName = tableParts(selectedTable)?.table ?? "";

  function handleSelectTable(value: string) {
    const parts = tableParts(value);
    if (!parts) return;
    ws.setSelectedTable(parts.table, parts.profile);
  }

  function updateSelectedRule(patch: Partial<TableInteractionRule>) {
    if (selectedIndex < 0) return;
    setRules((current) => current.map((rule, idx) => (idx === selectedIndex ? { ...rule, ...patch } : rule)));
    setOk("");
  }

  function addRule() {
    const created = createNewRule(rules, columns);
    setRules((current) => [...current, created]);
    setSelectedIndex(rules.length);
    setOk("");
    setError("");
  }

  function duplicateRule(index: number) {
    const source = rules[index];
    if (!source) return;
    const ruleNames = new Set(rules.map((rule) => rule.name));
    const dialogIds = new Set(allDialogIds);
    const idMap = new Map<string, string>();
    const cloneDialog = (dialog: InteractionDialog): InteractionDialog => {
      const id = uniqueId(dialog.id || "dialog", dialogIds);
      dialogIds.add(id);
      if (dialog.id) idMap.set(dialog.id, id);
      return { ...structuredClone(dialog), id };
    };
    const remapDialogTargets = (dialog: InteractionDialog): InteractionDialog => ({
      ...dialog,
      buttons: dialog.buttons.map((button) => (
        button.continuation.kind === "open_dialog" && idMap.has(button.continuation.dialog_id)
          ? { ...button, continuation: { kind: "open_dialog", dialog_id: idMap.get(button.continuation.dialog_id)! } }
          : button
      )),
    });
    const clonedPrimary = cloneDialog(source.dialog);
    const clonedExtras = (source.extra_dialogs ?? []).map(cloneDialog);
    const copy: TableInteractionRule = {
      ...structuredClone(source),
      name: uniqueId(`${source.name}-copy`, ruleNames),
      position: rules.length,
      dialog: remapDialogTargets(clonedPrimary),
      extra_dialogs: clonedExtras.map(remapDialogTargets),
    };
    setRules((current) => [...current, copy]);
    setSelectedIndex(rules.length);
    setOk("");
  }

  function removeRule(index: number) {
    setRules((current) => current.filter((_, idx) => idx !== index));
    setSelectedIndex((current) => {
      const remaining = rules.length - 1;
      if (remaining <= 0) return -1;
      return Math.min(current, remaining - 1);
    });
    setOk("");
  }

  function moveRule(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= rules.length) return;
    setRules((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next.map((rule, position) => ({ ...rule, position }));
    });
    if (selectedIndex === index) setSelectedIndex(target);
    else if (selectedIndex === target) setSelectedIndex(index);
    setOk("");
  }

  function toggleChangedColumn(column: string) {
    if (!selectedRule) return;
    const current = selectedRule.only_when_changed_columns ?? [];
    const next = current.includes(column) ? current.filter((item) => item !== column) : [...current, column];
    updateSelectedRule({ only_when_changed_columns: next });
  }

  function switchConditionMode(mode: "simple" | "steel") {
    if (!selectedRule || selectedRule.condition.kind === mode) return;
    if (mode === "simple") {
      updateSelectedRule({
        condition: { kind: "simple", combinator: "any", items: [createDefaultClause(columns)] },
      });
    } else {
      updateSelectedRule({
        condition: { kind: "steel", script: columns[0] ? `(blank? "${columns[0].name}")` : "#true" },
      });
    }
  }

  async function convertToSteel() {
    if (!selectedRule || selectedRule.condition.kind !== "simple" || !tableShortName) return;
    setConverting(true);
    setError("");
    try {
      const script = await interactionsApi.convertConditionToSteel(
        tableShortName,
        { combinator: selectedRule.condition.combinator, items: selectedRule.condition.items },
        columns,
      );
      updateSelectedRule({ condition: { kind: "steel", script } });
    } catch (err) {
      setError(translateError(err));
    } finally {
      setConverting(false);
    }
  }

  function addExtraDialog() {
    if (!selectedRule) return;
    const taken = new Set(allDialogIds);
    const id = uniqueId("follow-up", taken);
    const extra: InteractionDialog = {
      id,
      title: tr("interactions-default-dialog-title"),
      body: "",
      tone: "info",
      buttons: [
        { id: "ok", label: tr("interactions-default-proceed-label"), variant: "default", continuation: { kind: "proceed" } },
      ],
    };
    updateSelectedRule({ extra_dialogs: [...(selectedRule.extra_dialogs ?? []), extra] });
  }

  async function saveAll() {
    const dot = selectedTable.indexOf(".");
    if (dot === -1 || !session?.isCurrent()) {
      setError(tr("msg-choose-a-table"));
      return;
    }
    const profile = selectedTable.slice(0, dot);
    const table = selectedTable.slice(dot + 1);
    const normalized: TableInteractionRule[] = rules.map((rule, position) => ({
      ...rule,
      position,
      save_scope: rule.event === "before_delete" ? "both" : rule.save_scope,
      only_when_changed_columns: rule.event === "before_delete" ? [] : (rule.only_when_changed_columns ?? []),
      extra_dialogs: rule.extra_dialogs ?? [],
    }));
    setSaving(true);
    setError("");
    setOk("");
    try {
      await interactionsApi.validateTableInteractionRules(table, normalized, columns);
      const res = await interactionsApi.setTableInteractions(profile, table, normalized, rowVersion);
      setRowVersion(res.row_version);
      setRules(normalized);
      useWorkspace.getState().bumpSchemaRevision();
      setOk(tr("interactions-saved"));
    } catch (err) {
      setError(translateError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageLayout>
      <PageHeaderRow>
        <PageHeader title={tr("nav-interactions")} description={tr("interactions-subtitle")} />
        <div className="flex flex-wrap items-center gap-2">
          <Select value={selectedTable} onValueChange={handleSelectTable}>
            <SelectTrigger className="w-60">
              <SelectValue placeholder={tr("msg-choose-a-table")} />
            </SelectTrigger>
            <SelectContent>
              {availableTables.map((entry) => (
                <SelectItem key={entry} value={entry}>{entry}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <RefreshButton
            label={tr("gui-refresh-table")}
            loading={busy}
            disabled={!selectedTable || saving}
            onRefresh={() => loadTableData(true)}
          />
          <Button type="button" onClick={() => void saveAll()} disabled={!selectedTable || busy || saving}>
            <Save className="mr-1.5 h-4 w-4" />
            {saving ? tr("interactions-saving") : tr("interactions-save")}
          </Button>
        </div>
      </PageHeaderRow>

      {error && <ErrorAlert>{error}</ErrorAlert>}
      {ok && <FeedbackAlert tone="success">{ok}</FeedbackAlert>}

      {!selectedTable ? (
        <FeedbackAlert tone="info">{tr("interactions-choose-table-hint")}</FeedbackAlert>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="text-base">{tr("interactions-rules-list")}</CardTitle>
              <Button type="button" size="sm" variant="outline" onClick={addRule} disabled={busy}>
                <Plus className="mr-1 h-3.5 w-3.5" />
                {tr("interactions-add-rule")}
              </Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {rules.length === 0 ? (
                <p className="text-sm text-muted-foreground">{tr("interactions-no-rules")}</p>
              ) : (
                rules.map((rule, index) => (
                  <div
                    key={index}
                    className={`rounded-md border p-2.5 transition-colors ${selectedIndex === index ? "border-primary bg-accent/40" : "hover:bg-muted/40"}`}
                  >
                    <button
                      type="button"
                      className="w-full text-left"
                      onClick={() => setSelectedIndex(index)}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-sm">{rule.name || tr("interactions-unnamed-rule")}</span>
                        <Badge variant={rule.enabled ? "secondary" : "outline"}>
                          {tr(EVENT_LABEL_KEY[rule.event])}
                        </Badge>
                      </div>
                      {rule.description && (
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">{rule.description}</p>
                      )}
                    </button>
                    <div className="mt-2 flex items-center justify-between gap-1 border-t pt-1.5">
                      <Switch
                        checked={rule.enabled}
                        onCheckedChange={(enabled) => setRules((current) => current.map((item, idx) => (idx === index ? { ...item, enabled } : item)))}
                        aria-label={tr("interactions-rule-enabled")}
                      />
                      <div className="flex items-center gap-0.5">
                        <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={index === 0} onClick={() => moveRule(index, -1)} aria-label={tr("interactions-move-up")}>
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={index === rules.length - 1} onClick={() => moveRule(index, 1)} aria-label={tr("interactions-move-down")}>
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => duplicateRule(index)} aria-label={tr("interactions-duplicate-rule")}>
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                        <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => removeRule(index)} aria-label={tr("common-remove")}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {selectedRule ? (
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">{tr("interactions-trigger-section")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>{tr("interactions-rule-name")}</Label>
                      <Input
                        value={selectedRule.name}
                        onChange={(event) => updateSelectedRule({ name: event.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{tr("interactions-rule-description")}</Label>
                      <Input
                        value={selectedRule.description}
                        onChange={(event) => updateSelectedRule({ description: event.target.value })}
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>{tr("interactions-trigger-event")}</Label>
                      <Select
                        value={selectedRule.event}
                        onValueChange={(event) => {
                          const nextEvent = event as InteractionTriggerEvent;
                          updateSelectedRule({
                            event: nextEvent,
                            ...(nextEvent === "before_delete" ? { save_scope: "both", only_when_changed_columns: [] } : {}),
                          });
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {INTERACTION_TRIGGER_EVENTS.map((event) => (
                            <SelectItem key={event} value={event}>{tr(EVENT_LABEL_KEY[event])}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {selectedRule.event === "before_save" && (
                      <div className="space-y-1.5">
                        <Label>{tr("interactions-save-scope")}</Label>
                        <Select
                          value={selectedRule.save_scope}
                          onValueChange={(save_scope) => updateSelectedRule({ save_scope: save_scope as InteractionSaveScope })}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {INTERACTION_SAVE_SCOPES.map((scope) => (
                              <SelectItem key={scope} value={scope}>{tr(SCOPE_LABEL_KEY[scope])}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>

                  {selectedRule.event === "before_save" && columns.length > 0 && (
                    <div className="space-y-1.5">
                      <Label>{tr("interactions-only-when-changed")}</Label>
                      <p className="text-xs text-muted-foreground">{tr("interactions-only-when-changed-hint")}</p>
                      <div className="flex flex-wrap gap-3 pt-1">
                        {columns.map((column) => {
                          const checked = (selectedRule.only_when_changed_columns ?? []).includes(column.name);
                          return (
                            <label key={column.name} className="flex cursor-pointer items-center gap-1.5 text-sm">
                              <Checkbox checked={checked} onCheckedChange={() => toggleChangedColumn(column.name)} />
                              <span>{column.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
                  <CardTitle className="text-base">{tr("interactions-condition-section")}</CardTitle>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={selectedRule.condition.kind === "simple" ? "default" : "outline"}
                      onClick={() => switchConditionMode("simple")}
                    >
                      {tr("interactions-mode-no-code")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={selectedRule.condition.kind === "steel" ? "default" : "outline"}
                      onClick={() => switchConditionMode("steel")}
                    >
                      {tr("interactions-mode-steel")}
                    </Button>
                    {selectedRule.condition.kind === "simple" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={converting}
                        onClick={() => void convertToSteel()}
                      >
                        <Code2 className="mr-1.5 h-3.5 w-3.5" />
                        {tr("interactions-convert-to-steel")}
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  {selectedRule.condition.kind === "simple" ? (
                    <ConditionGroupEditor
                      group={{ combinator: selectedRule.condition.combinator, items: selectedRule.condition.items }}
                      columns={columns}
                      onChange={(nextGroup) => updateSelectedRule({ condition: { kind: "simple", ...nextGroup } })}
                    />
                  ) : (
                    <div className="space-y-2">
                      <SteelEditor
                        compact
                        label={null}
                        value={selectedRule.condition.script}
                        onChange={(script) => updateSelectedRule({ condition: { kind: "steel", script } })}
                        columns={steelColumns}
                        currentTable={tableShortName}
                        extraCompletions={interactionCompletions}
                      />
                      <p className="text-xs text-muted-foreground">{tr("interactions-steel-condition-hint")}</p>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">{tr("interactions-dialog-section")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <DialogEditor
                    dialog={selectedRule.dialog}
                    tableName={tableShortName}
                    columns={columns}
                    allDialogIds={allDialogIds}
                    onChange={(dialog) => updateSelectedRule({ dialog })}
                  />

                  <div className="space-y-3 border-t pt-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-sm font-medium">{tr("interactions-extra-dialogs")}</h4>
                        <Hint id="interactions-extra-dialogs-hint" />
                      </div>
                      <Button type="button" size="sm" variant="outline" onClick={addExtraDialog}>
                        <Plus className="mr-1 h-3.5 w-3.5" />
                        {tr("interactions-add-extra-dialog")}
                      </Button>
                    </div>
                    {(selectedRule.extra_dialogs ?? []).map((extraDialog, extraIndex) => (
                      <DialogEditor
                        key={extraIndex}
                        dialog={extraDialog}
                        tableName={tableShortName}
                        columns={columns}
                        allDialogIds={allDialogIds}
                        onChange={(nextDialog) => updateSelectedRule({
                          extra_dialogs: (selectedRule.extra_dialogs ?? []).map((item, idx) => (idx === extraIndex ? nextDialog : item)),
                        })}
                        onRemove={() => updateSelectedRule({
                          extra_dialogs: (selectedRule.extra_dialogs ?? []).filter((_, idx) => idx !== extraIndex),
                        })}
                      />
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                {tr("interactions-select-or-add")}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </PageLayout>
  );
}
