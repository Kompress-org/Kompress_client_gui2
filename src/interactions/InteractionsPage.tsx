import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Eye, Plus, Save, Trash2 } from "lucide-react";
import type { CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import { translate as tr, translateError } from "@/i18n";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { recordSearchProfile } from "@/records/lib/searchProfile";
import { VersionActionsEditor } from "@/records/history/versions/VersionActionsEditor";
import { SteelEditor } from "@/scripts/components/SteelEditor";
import { requestInteractionDialog } from "@/shared/utils/confirmService";
import { Button } from "@/shared/ui/button";
import { Badge } from "@/shared/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Checkbox } from "@/shared/ui/checkbox";
import { Hint } from "@/shared/ui/hint";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";
import { Textarea } from "@/shared/ui/textarea";
import { CatalogFeature, supportsCatalogFeature, type ManagedTableKind } from "@/shared/utils/protocolEnums";
import { tablesApi } from "@/tables/api";
import { TableKindFilter } from "@/tables/table_kind_filter/TableKindFilter";
import { isTableKindVisible, tableKindOf, useTableKindFilter } from "@/tables/table_kind_filter/hiddenTableKinds";
import { editableTableColumns, tableParts } from "@/tables/lib/tableColumns";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { useWorkspace } from "@/workspace/store";
import { interactionsApi } from "./api";
import { changedRules, configuredRule } from "./ruleDraft";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import {
  DIALOG_TONES,
  type DialogTone,
  type InteractionColumn,
  type TableInteractionRule,
} from "./types";

const TONE_LABEL_KEY: Record<DialogTone, string> = {
  info: "interactions-tone-info",
  warning: "interactions-tone-warning",
  danger: "interactions-tone-danger",
};

const NO_FOCUS = "__none__";

function uniqueName(base: string, taken: ReadonlySet<string>): string {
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

function steelString(text: string): string {
  return JSON.stringify(text);
}

function defaultConditionFor(columns: readonly InteractionColumn[]): string {
  const first = columns[0];
  if (!first) return "#true";
  if (first.field_type === "money" && first.currency) {
    return `(or (blank? ${steelString(first.name)}) (money-eq @${first.name} (money-new ${steelString(first.currency)} 0)))`;
  }
  if (first.field_type === "numeric" || first.field_type === "int" || first.field_type === "bigint") {
    return `(or (blank? ${steelString(first.name)}) (decimal-eq @${first.name} (decimal "0")))`;
  }
  return `(blank? ${steelString(first.name)})`;
}

function createNewRule(existing: readonly TableInteractionRule[], columns: readonly InteractionColumn[]): TableInteractionRule {
  const names = new Set(existing.map((rule) => rule.name));
  const firstColumn = columns[0]?.name;
  return {
    name: uniqueName("rule", names),
    description: "",
    enabled: true,
    position: existing.length,
    only_when_changed_columns: [],
    condition_script: defaultConditionFor(columns),
    title: tr("interactions-default-dialog-title"),
    body: "",
    tone: "warning",
    ...(firstColumn ? { focus_column: firstColumn } : {}),
  };
}

function blankCompletionSource(context: CompletionContext): CompletionResult | null {
  const word = context.matchBefore(/[A-Za-z_][A-Za-z0-9_?!-]*/);
  if (!word || (word.from === word.to && !context.explicit)) return null;
  if (!"blank?".startsWith(word.text.toLowerCase())) return null;
  return {
    from: word.from,
    options: [{ label: "blank?", type: "function", detail: '(blank? "Column") -> bool' }],
  };
}

export default function InteractionsPage() {
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const selectedTable = ws.selectedTable ? `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}` : "";
  const [availableTables, setAvailableTables] = useState<{ name: string; kind: ManagedTableKind; global: boolean }[]>([]);
  const hiddenKinds = useTableKindFilter((state) => state.hidden);
  const listedTables = availableTables.filter((item) => item.name === selectedTable || isTableKindVisible(item.kind, item.global, hiddenKinds));
  const [columns, setColumns] = useState<InteractionColumn[]>([]);
  const [rules, setRules] = useState<TableInteractionRule[]>([]);
  const [baseline, setBaseline] = useState({ table: "", rules: [] as TableInteractionRule[] });
  const [tableRevision, setTableRevision] = useState("1");
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const loadSeq = useRef(0);
  const dirty = baseline.table === selectedTable && changedRules(rules, baseline.rules);
  const guard = useDraftAction([selectedTable, rules, baseline, busy, saving, session]);
  function discardFor(action: string) {
    return dirty ? {
      title: tr("gui-discard-unsaved-changes"),
      description: tr("interaction-discard-detail", { table: selectedTable }),
      confirmLabel: action, destructive: true,
    } : null;
  }

  const loadTables = useCallback(async () => {
    if (!session?.isCurrent()) return;
    try {
      const shown = ws.selectedProfile || "global";
      const isCurrent = () => session.isCurrent() && (useWorkspace.getState().selectedProfile || "global") === shown;
      const details = await session.profileDetails(shown).fetch();
      if (isCurrent()) {
        const tables: { name: string; profile_name?: string; table_kind?: number; global?: boolean; catalog_features?: number[] }[] = details.tables ?? [];
        const byName = new Map(tables
          .filter((table) => supportsCatalogFeature(table, CatalogFeature.WriteRows))
          .map((table) => ({ name: `${table.profile_name || shown}.${table.name}`, kind: tableKindOf(table), global: !!table.global }))
          .map((table) => [table.name, table]));
        setAvailableTables([...byName.keys()].sort().map((name) => byName.get(name)!));
      }
    } catch (err) {
      if (session.isCurrent()) setError(translateError(err));
    }
  }, [session, ws.selectedProfile]);

  useEffect(() => {
    setError("");
    setOk("");
    void loadTables();
  }, [loadTables]);

  const loadTableData = useCallback(async (force = false, selectedName?: string) => {
    const seq = ++loadSeq.current;
    setError("");
    setOk("");
    const parts = tableParts(selectedTable);
    if (!session?.isCurrent() || !parts) {
      setColumns([]);
      setRules([]);
      setBaseline({ table: "", rules: [] });
      setSelectedIndex(0);
      return;
    }
    const { profile, table } = parts;
    const metadataProfile = recordSearchProfile(profile, ws.selectedProfile);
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
      setBaseline({ table: selectedTable, rules: loaded.rules });
      setTableRevision(loaded.table_revision);
      const match = loaded.rules.findIndex((rule) => rule.name === selectedName);
      setSelectedIndex(loaded.rules.length ? Math.max(0, match) : -1);
    } catch (err) {
      if (seq === loadSeq.current && session.isCurrent()) setError(translateError(err));
    } finally {
      if (seq === loadSeq.current && session.isCurrent()) setBusy(false);
    }
  }, [selectedTable, session, ws.selectedProfile]);

  useEffect(() => {
    void loadTableData();
    return () => { loadSeq.current++; };
  }, [loadTableData]);

  const steelColumns = useMemo(
    () => columns.map((column) => ({ name: column.name, type: column.field_type })),
    [columns],
  );
  const selectedRule = selectedIndex >= 0 && selectedIndex < rules.length ? rules[selectedIndex] : null;
  const target = tableParts(selectedTable);
  const versionProfile = target ? recordSearchProfile(target.profile, ws.selectedProfile) : "";
  const tableShortName = target?.table ?? "";

  function handleSelectTable(value: string) {
    const parts = tableParts(value);
    if (!parts || value === selectedTable || saving || busy) return;
    void guard(discardFor(tr("interaction-switch-table")), () => ws.setSelectedTable(parts.table, parts.profile));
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
    const names = new Set(rules.map((rule) => rule.name));
    const clone: TableInteractionRule = {
      ...structuredClone(source),
      name: uniqueName(`${source.name || "rule"}-copy`, names),
      position: rules.length,
    };
    setRules((current) => [...current, clone]);
    setSelectedIndex(rules.length);
    setOk("");
  }

  function removeRule(index: number) {
    const rule = rules[index];
    if (!rule || busy || saving) return;
    const remaining = rules.filter((_, idx) => idx !== index);
    void guard(configuredRule(rule, createNewRule(remaining, columns), baseline.rules) ? {
      title: tr("interaction-remove-rule"),
      description: tr("interaction-remove-detail", { name: rule.name || tr("interactions-unnamed-rule"), table: selectedTable }),
      confirmLabel: tr("interaction-remove-rule"), destructive: true,
    } : null, () => {
      setRules(remaining.map((rule, idx) => ({ ...rule, position: idx })));
      setSelectedIndex(remaining.length === 0 ? -1 : Math.min(index, remaining.length - 1));
      setOk("");
    });
  }

  function moveRule(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= rules.length) return;
    const next = [...rules];
    [next[index], next[target]] = [next[target], next[index]];
    setRules(next.map((rule, idx) => ({ ...rule, position: idx })));
    setSelectedIndex(target);
    setOk("");
  }

  function toggleChangedColumn(column: string) {
    if (!selectedRule) return;
    const current = selectedRule.only_when_changed_columns ?? [];
    const next = current.includes(column) ? current.filter((item) => item !== column) : [...current, column];
    updateSelectedRule({ only_when_changed_columns: next });
  }

  function insertPlaceholder(column: string) {
    if (!selectedRule) return;
    const token = `{${column}}`;
    updateSelectedRule({ body: selectedRule.body ? `${selectedRule.body} ${token}` : token });
  }

  async function previewSelectedRule() {
    if (!selectedRule) return;
    await requestInteractionDialog({
      title: selectedRule.title || tr("interactions-preview-untitled"),
      body: selectedRule.body,
      tone: selectedRule.tone,
      buttons: [
        { id: "cancel", label: tr("common-cancel"), variant: "outline" },
        {
          id: "proceed",
          label: tr("interactions-default-proceed-label"),
          variant: selectedRule.tone === "danger" ? "destructive" : "default",
        },
      ],
    });
  }

  async function saveRules() {
    const parts = tableParts(selectedTable);
    if (!parts || saving || busy || baseline.table !== selectedTable) return;
    const seq = loadSeq.current;
    setError("");
    setOk("");
    const normalized = rules.map((rule, index) => ({
      ...rule,
      position: index,
      only_when_changed_columns: (rule.only_when_changed_columns ?? []).filter(Boolean),
      focus_column: rule.focus_column || undefined,
    }));
    setSaving(true);
    try {
      await interactionsApi.validateTableInteractionRules(parts.table, normalized, columns);
      if (seq !== loadSeq.current || !session?.isCurrent()) return;
      const saved = await interactionsApi.setTableInteractions(parts.profile, parts.table, normalized, tableRevision);
      if (seq !== loadSeq.current || !session.isCurrent()) return;
      setRules(normalized);
      setBaseline({ table: selectedTable, rules: normalized });
      setTableRevision(saved.table_revision);
      setOk(tr("interactions-saved"));
    } catch (err) {
      setError(translateError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageLayout data-dirty={dirty || undefined}>
      <PageHeaderRow>
        <PageHeader title={tr("nav-interactions")} description={tr("interactions-subtitle")} />
        <div className="flex flex-wrap items-center gap-2">
          <TableKindFilter />
          <Select value={selectedTable} disabled={saving || busy} onValueChange={handleSelectTable}>
            <SelectTrigger className="w-[260px]">
              <SelectValue placeholder={tr("logic-choose-table")} />
            </SelectTrigger>
            <SelectContent>
              {listedTables.map(({ name }) => (
                <SelectItem key={name} value={name}>{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {target && <VersionActionsEditor key={JSON.stringify([versionProfile, selectedTable])} profile={versionProfile} table={target.table}
            columns={steelColumns} disabled={saving || busy || baseline.table !== selectedTable} />}
          <RefreshButton loading={busy} disabled={saving}
            onRefresh={() => guard(discardFor(tr("interaction-reload")), () => loadTableData(true, selectedRule?.name))} />
          <Button type="button" onClick={() => void saveRules()} disabled={!selectedTable || baseline.table !== selectedTable || busy || saving}>
            <Save className="mr-1.5 size-4" />
            {saving ? tr("interactions-saving") : tr("interactions-save")}
          </Button>
        </div>
      </PageHeaderRow>

      {error && <ErrorAlert>{error}</ErrorAlert>}
      {ok && <FeedbackAlert tone="success">{ok}</FeedbackAlert>}

      {!selectedTable ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            {tr("interactions-choose-table-hint")}
          </CardContent>
        </Card>
      ) : (
        <fieldset disabled={busy || saving || baseline.table !== selectedTable} className="grid min-w-0 gap-4 lg:grid-cols-[280px_1fr]">
          <Card className="h-fit">
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="text-base">{tr("interactions-rules-list")}</CardTitle>
              <Button type="button" size="sm" variant="outline" onClick={addRule}>
                <Plus className="mr-1 size-3.5" />
                {tr("interactions-add-rule")}
              </Button>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {rules.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">{tr("interactions-no-rules")}</p>
              ) : (
                rules.map((rule, index) => (
                  <div
                    key={`${rule.name}-${index}`}
                    className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-sm ${
                      index === selectedIndex ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"
                    }`}
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => setSelectedIndex(index)}
                    >
                      <div className="truncate font-medium">{rule.name || tr("interactions-unnamed-rule")}</div>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        <Badge variant="outline" className="text-[10px]">{tr(TONE_LABEL_KEY[rule.tone])}</Badge>
                        {!rule.enabled && (
                          <Badge variant="secondary" className="text-[10px]">{tr("common-disabled")}</Badge>
                        )}
                      </div>
                    </button>
                    <Button type="button" size="icon" variant="ghost" className="size-7" onClick={() => moveRule(index, -1)} disabled={index === 0} title={tr("interactions-move-up")}>
                      <ArrowUp className="size-3.5" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" className="size-7" onClick={() => moveRule(index, 1)} disabled={index === rules.length - 1} title={tr("interactions-move-down")}>
                      <ArrowDown className="size-3.5" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" className="size-7" onClick={() => duplicateRule(index)} title={tr("interactions-duplicate-rule")}>
                      <Copy className="size-3.5" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" className="size-7" onClick={() => removeRule(index)} title={tr("common-delete")}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {!selectedRule ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                {tr("interactions-select-or-add")}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                  <CardTitle className="text-base">{tr("interactions-trigger-section")}</CardTitle>
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={selectedRule.enabled} onCheckedChange={(checked) => updateSelectedRule({ enabled: checked })} />
                    <span>{tr("interactions-rule-enabled")}</span>
                  </label>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1">
                      <Label>{tr("interactions-rule-name")}</Label>
                      <Input value={selectedRule.name} onChange={(e) => updateSelectedRule({ name: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label>{tr("interactions-rule-description")}</Label>
                      <Input value={selectedRule.description} onChange={(e) => updateSelectedRule({ description: e.target.value })} />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="inline-flex items-center gap-1.5">
                      {tr("interactions-only-when-changed")}
                      <Hint id="interactions-only-when-changed-hint" />
                    </Label>
                    <div className="flex flex-wrap gap-3 pt-1">
                      {columns.map((column) => {
                        const checked = (selectedRule.only_when_changed_columns ?? []).includes(column.name);
                        return (
                          <label key={column.name} className="flex items-center gap-1.5 text-xs">
                            <Checkbox checked={checked} onCheckedChange={() => toggleChangedColumn(column.name)} />
                            <span>{column.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-1.5 text-base">
                    {tr("interactions-condition-section")}
                    <Hint id="interactions-steel-condition-hint" />
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <SteelEditor
                    disabled={busy || saving || baseline.table !== selectedTable}
                    value={selectedRule.condition_script}
                    onChange={(condition_script) => updateSelectedRule({ condition_script })}
                    columns={steelColumns}
                    currentTable={tableShortName}
                    extraCompletions={blankCompletionSource}
                    compact
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                  <CardTitle className="text-base">{tr("interactions-dialog-section")}</CardTitle>
                  <Button type="button" size="sm" variant="outline" onClick={() => void previewSelectedRule()}>
                    <Eye className="mr-1.5 size-3.5" />
                    {tr("interactions-preview")}
                  </Button>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1">
                      <Label>{tr("interactions-dialog-tone")}</Label>
                      <Select value={selectedRule.tone} onValueChange={(tone) => updateSelectedRule({ tone: tone as DialogTone })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {DIALOG_TONES.map((tone) => (
                            <SelectItem key={tone} value={tone}>{tr(TONE_LABEL_KEY[tone])}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>{tr("interactions-focus-column")}</Label>
                      <Select
                        value={selectedRule.focus_column ?? NO_FOCUS}
                        onValueChange={(value) => updateSelectedRule({ focus_column: value === NO_FOCUS ? undefined : value })}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NO_FOCUS}>{tr("interactions-focus-none")}</SelectItem>
                          {columns.map((column) => (
                            <SelectItem key={column.name} value={column.name}>{column.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>{tr("interactions-dialog-title")}</Label>
                    <Input
                      value={selectedRule.title}
                      onChange={(e) => updateSelectedRule({ title: e.target.value })}
                      placeholder={tr("interactions-dialog-title-placeholder")}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>{tr("interactions-dialog-body")}</Label>
                    <Textarea
                      rows={3}
                      value={selectedRule.body}
                      onChange={(e) => updateSelectedRule({ body: e.target.value })}
                      placeholder={tr("interactions-dialog-body-placeholder")}
                    />
                  </div>
                  {columns.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">{tr("interactions-insert-placeholder")}</span>
                      {columns.map((column) => (
                        <Button
                          key={column.name}
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-6 px-2 text-xs"
                          onClick={() => insertPlaceholder(column.name)}
                        >
                          {`{${column.name}}`}
                        </Button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </fieldset>
      )}
    </PageLayout>
  );
}
