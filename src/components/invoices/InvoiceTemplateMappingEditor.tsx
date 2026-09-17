import { useState } from "react";
import { translate as tr } from "@/i18n";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ACCOUNTING_ROLES,
  buildInvoiceTemplateMapping,
  createInvoiceTemplateMapping,
  type ApplyInvoiceTemplateMapping,
  type InvoiceTemplateMappingDraft,
  type TemplateColumnDraft,
} from "@/lib/invoiceTemplateMapping";

type Props = {
  profileName: string;
  templateName: string;
  inputTableName: string;
  templateVersionLabel: string;
  heading: string;
  fieldPaths: string[];
  columnTypes: string[];
  columnTypeGroups: Record<string, string[]>;
  linkTargets: string[];
  sourceTables: InvoiceSourceTable[];
  busy: boolean;
  submitLabel: string;
  onSubmit: (mapping: ApplyInvoiceTemplateMapping) => Promise<void>;
};

export type InvoiceSourceTable = {
  name: string;
  columns: Array<{ name: string; fieldType: string }>;
};

function baseType(fieldType: string): string {
  return fieldType.toLocaleLowerCase().startsWith("link(") ? "link" : fieldType.toLocaleLowerCase();
}

function linkTarget(fieldType: string): string {
  return fieldType.match(/^link\((.+)\)$/i)?.[1] ?? "";
}

function nextColumnId(scope: string): string {
  return `${scope}:custom:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

export function InvoiceTemplateMappingEditor(props: Props) {
  const [draft, setDraft] = useState<InvoiceTemplateMappingDraft>(() => createInvoiceTemplateMapping(props.fieldPaths, props.inputTableName));
  const [localError, setLocalError] = useState("");
  const [sourceTableByGroup, setSourceTableByGroup] = useState<Record<string, string>>({});
  const availableTypes = Array.from(new Set([...props.columnTypes, "text", "accounting", "money", "link"].map((value) => value.toLocaleLowerCase())));
  const availableLinkTargets = Array.from(new Set([...props.linkTargets, ...props.sourceTables.map((table) => table.name)])).sort();

  function updateTable(scope: string, update: (table: InvoiceTemplateMappingDraft["tables"][number]) => InvoiceTemplateMappingDraft["tables"][number]) {
    setDraft((current) => ({ ...current, tables: current.tables.map((table) => table.scope === scope ? update(table) : table) }));
  }

  function updateColumn(scope: string, columnId: string, update: (column: TemplateColumnDraft) => TemplateColumnDraft) {
    updateTable(scope, (table) => ({ ...table, columns: table.columns.map((column) => column.id === columnId ? update(column) : column) }));
  }

  function changeColumnType(scope: string, column: TemplateColumnDraft, type: string) {
    const normalized = type.toLocaleLowerCase();
    const fieldType = normalized === "link" ? `link(${availableLinkTargets[0] ?? ""})` : normalized;
    const compound = ["accounting", "accounting_transfer"].includes(normalized);
    updateColumn(scope, column.id, (current) => ({ ...current, name: compound ? normalized : current.name, fieldType, currency: ["money", "accounting"].includes(normalized) ? current.currency : "", required: compound ? false : current.required, indexed: ["link", "accounting", "accounting_transfer"].includes(normalized) ? false : current.indexed, quantityLedger: compound ? false : current.quantityLedger, booleanLedger: normalized === "boolean" ? current.booleanLedger : 0, rounded: ["money", "accounting"].includes(normalized) && current.rounded }));
    if (normalized === "accounting") {
      setDraft((current) => ({ ...current, bindings: current.bindings.map((binding) => binding.columnId === column.id ? { ...binding, columnId: null } : binding) }));
    }
  }

  function addColumn(scope: string) {
    updateTable(scope, (table) => ({
      ...table,
      columns: [...table.columns, { id: nextColumnId(scope), name: "", fieldType: "text", currency: "", required: false, indexed: false, quantityLedger: false, booleanLedger: 0, rounded: false, parentLink: false }],
    }));
  }

  function removeColumn(scope: string, column: TemplateColumnDraft) {
    updateTable(scope, (table) => ({
      ...table,
      columns: table.columns.filter((candidate) => candidate.id !== column.id),
      rowDisplayColumns: table.rowDisplayColumns.split(",").map((value) => value.trim()).filter((value) => value && value !== column.name).join(", "),
    }));
    setDraft((current) => ({ ...current, bindings: current.bindings.map((binding) => binding.columnId === column.id ? { ...binding, columnId: null } : binding) }));
  }

  function toggleRowDisplay(scope: string, name: string) {
    updateTable(scope, (table) => {
      if (name === "id") return { ...table, rowDisplayColumns: "" };
      const selected = table.rowDisplayColumns.split(",").map((value) => value.trim()).filter(Boolean);
      const next = selected.includes(name) ? selected.filter((column) => column !== name) : [...selected, name];
      return { ...table, rowDisplayColumns: next.join(", ") };
    });
  }

  function setBinding(fieldPath: string, value: string) {
    setDraft((current) => ({
      ...current,
      bindings: current.bindings.map((binding) => {
        if (binding.fieldPath !== fieldPath) return binding;
        if (value.startsWith("accounting:")) return { ...binding, columnId: null, accountingRole: Number(value.slice("accounting:".length)), sourceTableName: "", sourceColumnName: "" };
        if (value.startsWith("column:")) return { ...binding, columnId: value.slice("column:".length), accountingRole: 0, sourceTableName: "", sourceColumnName: "" };
        return { ...binding, columnId: null, accountingRole: 0, sourceTableName: "", sourceColumnName: "" };
      }),
    }));
  }

  function relativeFieldSegments(fieldPath: string, scope: string): string[] {
    const segments = fieldPath.split(".");
    return scope ? segments.slice(scope.split(".").length) : segments;
  }

  function sourceGroupKey(scope: string, group: string): string {
    return `${scope}\n${group}`;
  }

  function localColumnForBinding(columns: TemplateColumnDraft[], fieldPath: string, usedNames: Set<string>): TemplateColumnDraft {
    const leaf = fieldPath.split(".").at(-1) ?? "field";
    let name = leaf;
    let suffix = 2;
    while (usedNames.has(name.toLocaleLowerCase())) name = `${leaf}_${suffix++}`;
    usedNames.add(name.toLocaleLowerCase());
    return { id: `${fieldPath}:local:${Date.now()}:${Math.random().toString(36).slice(2)}`, name, fieldType: "text", currency: "", required: false, indexed: false, quantityLedger: false, booleanLedger: 0, rounded: false, parentLink: false };
  }

  function selectSourceTable(scope: string, group: string, sourceTableName: string) {
    const key = sourceGroupKey(scope, group);
    const selectedTableName = sourceTableName === "__none__" ? "" : sourceTableName;
    setSourceTableByGroup((current) => ({ ...current, [key]: selectedTableName }));
    setDraft((current) => {
      const table = current.tables.find((candidate) => candidate.scope === scope);
      if (!table) return current;
      const groupBindings = current.bindings.filter((binding) => binding.scope === scope && relativeFieldSegments(binding.fieldPath, scope)[0] === group);
      const oldSourceIds = new Set(groupBindings.filter((binding) => binding.sourceTableName).map((binding) => binding.columnId).filter(Boolean));
      let columns = table.columns.filter((column) => !oldSourceIds.has(column.id));
      let bindings = current.bindings.map((binding) => ({ ...binding }));
      const usedNames = new Set(columns.map((column) => column.name.toLocaleLowerCase()));
      for (const binding of bindings.filter((candidate) => groupBindings.some((groupBinding) => groupBinding.fieldPath === candidate.fieldPath))) {
        if (!binding.sourceTableName) continue;
        const local = localColumnForBinding(columns, binding.fieldPath, usedNames);
        columns.push(local);
        binding.columnId = local.id;
        binding.sourceTableName = "";
        binding.sourceColumnName = "";
      }
      const sourceTable = props.sourceTables.find((candidate) => candidate.name === selectedTableName);
      if (sourceTable) {
        const linkId = `${scope}:source:${group}`;
        if (usedNames.has(group.toLocaleLowerCase())) {
          setLocalError(tr("invoice-source-group-column-conflict", { column: group }));
          return current;
        }
        columns.push({ id: linkId, name: group, fieldType: `link(${sourceTable.name})`, currency: "", required: true, indexed: false, quantityLedger: false, booleanLedger: 0, rounded: false, parentLink: false });
        for (const binding of bindings.filter((candidate) => groupBindings.some((groupBinding) => groupBinding.fieldPath === candidate.fieldPath))) {
          const leaf = relativeFieldSegments(binding.fieldPath, scope).at(-1) ?? "";
          const match = sourceTable.columns.find((column) => column.name.toLocaleLowerCase() === leaf.toLocaleLowerCase());
          if (!match) continue;
          const oldColumnId = binding.columnId;
          binding.columnId = linkId;
          binding.sourceTableName = sourceTable.name;
          binding.sourceColumnName = match.name;
          if (oldColumnId && !bindings.some((candidate) => candidate !== binding && candidate.columnId === oldColumnId)) columns = columns.filter((column) => column.id !== oldColumnId);
        }
      }
      return { ...current, tables: current.tables.map((candidate) => candidate.scope === scope ? { ...candidate, columns } : candidate), bindings };
    });
  }

  function selectSourceColumn(scope: string, group: string, fieldPath: string, sourceColumnName: string) {
    const sourceTableName = sourceTableByGroup[sourceGroupKey(scope, group)] ?? "";
    setDraft((current) => {
      const table = current.tables.find((candidate) => candidate.scope === scope);
      const binding = current.bindings.find((candidate) => candidate.fieldPath === fieldPath);
      if (!table || !binding) return current;
      let columns = [...table.columns];
      const bindings = current.bindings.map((candidate) => ({ ...candidate }));
      const nextBinding = bindings.find((candidate) => candidate.fieldPath === fieldPath)!;
      if (sourceColumnName === "__local__") {
        if (!nextBinding.sourceTableName) return current;
        const usedNames = new Set(columns.map((column) => column.name.toLocaleLowerCase()));
        const local = localColumnForBinding(columns, fieldPath, usedNames);
        columns.push(local);
        nextBinding.columnId = local.id;
        nextBinding.sourceTableName = "";
        nextBinding.sourceColumnName = "";
      } else {
        const linkId = `${scope}:source:${group}`;
        const oldColumnId = nextBinding.columnId;
        nextBinding.columnId = linkId;
        nextBinding.sourceTableName = sourceTableName;
        nextBinding.sourceColumnName = sourceColumnName;
        if (oldColumnId && !bindings.some((candidate) => candidate !== nextBinding && candidate.columnId === oldColumnId)) columns = columns.filter((column) => column.id !== oldColumnId);
      }
      return { ...current, tables: current.tables.map((candidate) => candidate.scope === scope ? { ...candidate, columns } : candidate), bindings };
    });
  }

  async function submit() {
    setLocalError("");
    try {
      await props.onSubmit(buildInvoiceTemplateMapping(draft, props.profileName, props.inputTableName));
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return (
    <Card className="border-primary/40">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>{props.heading}</CardTitle>
          <Badge variant="secondary">{props.templateVersionLabel}</Badge>
          <Badge variant="outline">
            {tr("invoice-mapping-field-count", { count: String(props.fieldPaths.length) })}
          </Badge>
        </div>
        <CardDescription>{tr("invoice-mapping-description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {localError && (
          <Alert variant="destructive">
            <AlertDescription>{localError}</AlertDescription>
          </Alert>
        )}
        {draft.tables.map((table) => {
          const parentTable = table.parentScope === null ? null : draft.tables.find((candidate) => candidate.scope === table.parentScope);
          const regularColumns = table.columns.filter((column) => !column.parentLink && baseType(column.fieldType) !== "accounting");
          const rowDisplayColumns = table.rowDisplayColumns.split(",").map((value) => value.trim()).filter(Boolean);
          const rowDisplayCandidates = Array.from(new Set(table.columns.filter((column) => !["accounting", "accounting_transfer"].includes(baseType(column.fieldType))).map((column) => column.name.trim()).filter(Boolean)));
          const hasAccounting = table.columns.some((column) => baseType(column.fieldType) === "accounting");
          const allFields = draft.bindings.filter((binding) => binding.scope === table.scope);
          const grouped = new Map<string, typeof allFields>();
          for (const binding of allFields) {
            const segments = relativeFieldSegments(binding.fieldPath, table.scope);
            if (segments.length < 2) continue;
            grouped.set(segments[0], [...(grouped.get(segments[0]) ?? []), binding]);
          }
          for (const [group, bindings] of [...grouped]) {
            const leaves = bindings.map((binding) => relativeFieldSegments(binding.fieldPath, table.scope).at(-1)?.toLocaleLowerCase());
            const hasLikelySource = props.sourceTables.some((source) => {
              const name = source.name.toLocaleLowerCase();
              const groupName = group.toLocaleLowerCase();
              const identityMatch = name === groupName || name === `${groupName}s` || `${name}s` === groupName;
              const matchedLeaves = leaves.filter((leaf) => source.columns.some((column) => column.name.toLocaleLowerCase() === leaf)).length;
              return identityMatch || matchedLeaves >= 2;
            });
            if (bindings.length < 2 || !hasLikelySource) grouped.delete(group);
          }
          const groupedPaths = new Set([...grouped.values()].flat().map((binding) => binding.fieldPath));
          const fields = allFields.filter((binding) => !groupedPaths.has(binding.fieldPath));
          const sourceColumnIds = new Set(allFields.filter((binding) => binding.sourceTableName && groupedPaths.has(binding.fieldPath)).map((binding) => binding.columnId));
          return (
            <div key={table.scope || "root"} className="space-y-3 rounded-lg border p-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <Label>
                    {table.scope ? tr("invoice-mapping-scope", { scope: table.scope }) : tr("invoice-mapping-root-scope")}
                  </Label>
                  <Input
                    value={table.tableName}
                    disabled={!table.scope}
                    onChange={(event) => updateTable(table.scope, (current) => ({ ...current, tableName: event.target.value }))}
                  />
                </div>
                <Badge variant="outline">
                  {tr("invoice-mapping-column-count", { count: String(table.columns.length) })}
                </Badge>
              </div>

              {grouped.size > 0 && (
                <div className="space-y-3">
                  <Label>{tr("invoice-source-records")}</Label>
                  {[...grouped].map(([group, bindings]) => {
                    const key = sourceGroupKey(table.scope, group);
                    const selectedSource = sourceTableByGroup[key] ?? "";
                    const sourceTable = props.sourceTables.find((candidate) => candidate.name === selectedSource);
                    return (
                      <div key={group} className="space-y-2 rounded-md border bg-background p-3">
                        <div className="grid items-end gap-2 md:grid-cols-[minmax(10rem,0.7fr)_minmax(12rem,1fr)]">
                          <div>
                            <p className="text-sm font-medium">
                              <code>{group}.*</code>
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {tr("invoice-source-record-description")}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <Label>{tr("invoice-source-table")}</Label>
                            <Select
                              value={selectedSource || "__none__"}
                              onValueChange={(value) => selectSourceTable(table.scope, group, value)}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder={tr("invoice-source-table-placeholder")} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__none__">{tr("invoice-source-no-table")}</SelectItem>
                                {props.sourceTables.filter((candidate) => candidate.name !== table.tableName).map((candidate) => (
                                  <SelectItem key={candidate.name} value={candidate.name}>
                                    {candidate.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        {sourceTable && (
                          <div className="space-y-1.5">
                            {bindings.map((binding) => {
                              const leaf = relativeFieldSegments(binding.fieldPath, table.scope).at(-1) ?? binding.fieldPath;
                              const value = binding.sourceTableName === sourceTable.name ? binding.sourceColumnName : "__local__";
                              const mapped = binding.sourceTableName === sourceTable.name && !!binding.sourceColumnName;
                              return (
                                <details key={`${binding.fieldPath}:${value}`} open={mapped ? undefined : true} className="rounded-md border p-2">
                                  <summary className="cursor-pointer break-words text-xs">
                                    {mapped
                                      ? `${binding.fieldPath} → ${sourceTable.name}.${binding.sourceColumnName} · ${tr("invoice-mapping-change-source")}`
                                      : binding.fieldPath}
                                  </summary>
                                  <div
                                    className="mt-2 grid items-center gap-2 md:grid-cols-[minmax(12rem,1fr)_auto_minmax(12rem,1fr)]"
                                  >
                                    <code className="break-all rounded bg-muted px-2 py-1 text-xs">
                                      {binding.fieldPath}
                                    </code>
                                    <span className="text-xs text-muted-foreground">→</span>
                                    <Select
                                      value={value}
                                      onValueChange={(selected) => selectSourceColumn(table.scope, group, binding.fieldPath, selected)}
                                    >
                                      <SelectTrigger>
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="__local__">
                                          {tr("invoice-source-create-local", { column: leaf })}
                                        </SelectItem>
                                        {sourceTable.columns.map((column) => (
                                          <SelectItem key={column.name} value={column.name}>
                                            {sourceTable.name}
                                            .
                                            {column.name}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </div>
                                </details>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">{tr("invoice-mapping-local-columns-help")}</p>
                {table.columns.filter((column) => !sourceColumnIds.has(column.id)).map((column) => {
                  const type = baseType(column.fieldType);
                  const typeGroup = Object.entries(props.columnTypeGroups).find(([, members]) => members.includes(type))?.[0];
                  const groupMembers = typeGroup ? props.columnTypeGroups[typeGroup] : [];
                  const groupLabel = typeGroup === "gtin" ? tr("td-gtin-type") : typeGroup === "accounting" ? tr("td-accounting-type") : tr("td-temporal-type");
                  return (
                    <div
                      key={column.id}
                      className="grid gap-2 rounded-md bg-muted/30 p-2 md:grid-cols-[minmax(8rem,1fr)_minmax(8rem,1fr)_minmax(7rem,0.8fr)_auto]"
                    >
                      <Input
                        value={column.name}
                        onChange={(event) => updateColumn(table.scope, column.id, (current) => ({ ...current, name: event.target.value }))}
                        placeholder={tr("gui-column-name")}
                      />
                      {column.parentLink ? <Input value={`link(${parentTable?.tableName ?? ""})`} disabled /> : (
                        <div className="space-y-2">
                          <Select
                            value={typeGroup ?? type}
                            onValueChange={(value) => changeColumnType(table.scope, column, props.columnTypeGroups[value]?.[0] ?? value)}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {availableTypes.map((candidate) => (
                                <SelectItem key={candidate} value={candidate}>
                                  {candidate.toLocaleUpperCase()}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {groupMembers.length > 0 && (
                            <div className="space-y-1">
                              <Label>{groupLabel}</Label>
                              <Select value={type} onValueChange={(value) => changeColumnType(table.scope, column, value)}>
                                <SelectTrigger className="w-full" aria-label={groupLabel}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {groupMembers.map((member) => (
                                    <SelectItem key={member} value={member}>
                                      {typeGroup === "gtin" ? `GTIN-${member.replace(/^gtin_/, "")}` : member}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          )}
                        </div>
                      )}
                      {type === "link" && !column.parentLink ? (
                        <Select
                          value={linkTarget(column.fieldType)}
                          onValueChange={(target) => updateColumn(table.scope, column.id, (current) => ({ ...current, fieldType: `link(${target})` }))}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder={tr("import-target-tables")} />
                          </SelectTrigger>
                          <SelectContent>
                            {availableLinkTargets.filter((target) => target !== table.tableName).map((target) => (
                              <SelectItem key={target} value={target}>{target}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : ["money", "accounting"].includes(type) ? (
                        <Input
                          value={column.currency}
                          maxLength={3}
                          onChange={(event) => updateColumn(table.scope, column.id, (current) => ({ ...current, currency: event.target.value.toLocaleUpperCase() }))}
                          placeholder={tr("td-currency")}
                        />
                      ) : <span />}
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Label className="flex items-center gap-1 text-xs">
                          <Checkbox
                            checked={column.required}
                            disabled={column.parentLink || ["accounting", "accounting_transfer"].includes(type)}
                            onCheckedChange={(value) => updateColumn(table.scope, column.id, (current) => ({ ...current, required: !!value }))}
                          />
                          {tr("td-required")}
                        </Label>
                        <Label className="flex items-center gap-1 text-xs">
                          <Checkbox
                            checked={column.indexed}
                            disabled={column.parentLink || ["link", "accounting", "accounting_transfer"].includes(type)}
                            onCheckedChange={(value) => updateColumn(table.scope, column.id, (current) => ({ ...current, indexed: !!value }))}
                          />
                          {tr("td-col-indexed")}
                        </Label>
                        {!column.parentLink && !["accounting", "accounting_transfer"].includes(type) && (
                          <Label className="flex items-center gap-1 text-xs">
                            <Checkbox
                              checked={column.quantityLedger}
                              onCheckedChange={(value) => updateColumn(table.scope, column.id, (current) => ({ ...current, quantityLedger: !!value }))}
                            />
                            {tr("td-quantity-ledger")}
                          </Label>
                        )}
                        {["money", "accounting"].includes(type) && (
                          <Label className="flex items-center gap-1 text-xs">
                            <Checkbox
                              checked={column.rounded}
                              onCheckedChange={(value) => updateColumn(table.scope, column.id, (current) => ({ ...current, rounded: !!value }))}
                            />
                            {tr("gui-half-up-rounding")}
                          </Label>
                        )}
                        {type === "boolean" && (
                          <Select
                            value={String(column.booleanLedger)}
                            onValueChange={(value) => updateColumn(table.scope, column.id, (current) => ({ ...current, booleanLedger: Number(value) }))}
                          >
                            <SelectTrigger size="sm">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="0">—</SelectItem>
                              <SelectItem value="1">ANY</SelectItem>
                              <SelectItem value="2">ALL</SelectItem>
                            </SelectContent>
                          </Select>
                        )}
                        {!column.parentLink && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => removeColumn(table.scope, column)}
                          >
                            {tr("common-remove")}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
                <Button type="button" size="sm" variant="outline" onClick={() => addColumn(table.scope)}>
                  {tr("invoice-mapping-add-column")}
                </Button>
              </div>

              <div className="space-y-2">
                <Label>{tr("builder-row-display")}</Label>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {tr("builder-row-display-hint").replace(/<\/?code>/g, "")}
                </p>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <Label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-muted/20 px-4 py-3 text-sm">
                    <Checkbox
                      checked={rowDisplayColumns.length === 0}
                      onCheckedChange={() => toggleRowDisplay(table.scope, "id")}
                    />
                    <code className="font-mono font-semibold">id</code>
                  </Label>
                  {rowDisplayCandidates.map((name) => {
                    const position = rowDisplayColumns.indexOf(name);
                    return (
                      <Label
                        key={name}
                        className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-muted/20 px-4 py-3 text-sm"
                      >
                        <Checkbox
                          checked={position !== -1}
                          onCheckedChange={() => toggleRowDisplay(table.scope, name)}
                        />
                        <code className="min-w-0 flex-1 truncate font-mono font-semibold" title={name}>
                          {name}
                        </code>
                        {position !== -1 && (
                          <Badge variant="secondary" className="tabular-nums">{position + 1}</Badge>
                        )}
                      </Label>
                    );
                  })}
                </div>
              </div>

              {fields.length > 0 && (
                <div className="space-y-2">
                  <Label>{tr("invoice-mapping-fields")}</Label>
                  {fields.map((binding) => {
                    const value = binding.accountingRole ? `accounting:${binding.accountingRole}` : binding.columnId ? `column:${binding.columnId}` : "unassigned";
                    return (
                      <div
                        key={binding.fieldPath}
                        className="grid items-center gap-2 md:grid-cols-[minmax(12rem,1fr)_minmax(12rem,1fr)]"
                      >
                        <code className="break-all rounded bg-muted px-2 py-1 text-xs">
                          {binding.fieldPath}
                        </code>
                        <Select
                          value={value}
                          onValueChange={(selected) => setBinding(binding.fieldPath, selected)}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="unassigned">{tr("invoice-mapping-unassigned")}</SelectItem>
                            {regularColumns.map((column) => (
                              <SelectItem key={column.id} value={`column:${column.id}`}>
                                {column.name || tr("invoice-mapping-unnamed-column")}
                              </SelectItem>
                            ))}
                            {hasAccounting && ACCOUNTING_ROLES.map((role) => (
                              <SelectItem key={role.value} value={`accounting:${role.value}`}>
                                {"ACCOUNTING · "}
                                {role.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={props.busy} onClick={submit}>
            {props.busy ? tr("msg-working") : props.submitLabel}
          </Button>
          <p className="text-xs text-muted-foreground">{tr("invoice-mapping-submit-note")}</p>
        </div>
      </CardContent>
    </Card>
  );
}
