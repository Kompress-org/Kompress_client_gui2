import { X } from "lucide-react";
import { mappingStyles } from "@/lib/mappingStyles";
import { useState } from "react";
import { translate as tr } from "@/i18n";
import { showErrorDialog } from "@/lib/errorDialog";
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
  createSourceMappedInvoiceDraft,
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
  const [draft, setDraft] = useState<InvoiceTemplateMappingDraft>(() => createSourceMappedInvoiceDraft(props.fieldPaths, props.inputTableName, props.sourceTables));
  const [sourceTableName, setSourceTableName] = useState("");
  const [selectedSource, setSelectedSource] = useState<{ table: string; column: string } | null>(null);
  const [draggedSource, setDraggedSource] = useState<{ table: string; column: string } | null>(null);
  const sourceTable = props.sourceTables.find((table) => table.name === sourceTableName);
  const mappedCount = draft.bindings.filter((binding) => binding.sourceTableName && binding.sourceColumnName).length;
  const localCount = draft.bindings.filter((binding) => !binding.sourceTableName && (binding.columnId || binding.accountingRole)).length;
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

  function selectFieldSource(fieldPath: string, sourceTableName: string, sourceColumnName?: string) {
    setDraft((current) => {
      const binding = current.bindings.find((candidate) => candidate.fieldPath === fieldPath);
      const table = current.tables.find((candidate) => candidate.scope === binding?.scope);
      if (!binding || !table) return current;
      const bindings = current.bindings.map((candidate) => ({ ...candidate }));
      const next = bindings.find((candidate) => candidate.fieldPath === fieldPath)!;
      const oldColumnId = next.columnId;
      let columns = [...table.columns];
      next.columnId = null;
      next.accountingRole = 0;
      next.sourceTableName = "";
      next.sourceColumnName = "";
      const segments = relativeFieldSegments(fieldPath, binding.scope);
      const leaf = segments.at(-1) ?? "field";
      if (sourceTableName !== "__unassigned__") {
        const source = props.sourceTables.find((candidate) => candidate.name === sourceTableName);
        if (sourceTableName !== "__local__" && !source) return current;
        if (sourceColumnName !== undefined && !source?.columns.some((column) => column.name === sourceColumnName)) return current;
        if (source?.name === table.tableName) return current;
        const group = segments.length > 1 ? segments[0] : "source";
        const linkId = `${binding.scope}:source:${group}:${sourceTableName}`;
        const existingLink = source ? columns.find((column) => column.id === linkId) : undefined;
        let column = existingLink;
        if (!column) {
          const used = new Set(columns.filter((candidate) => candidate.id !== oldColumnId || bindings.some((other) => other.columnId === oldColumnId)).map((candidate) => candidate.name.toLocaleLowerCase()));
          const base = source ? `${group}_${source.name}` : segments.join(".");
          let name = base;
          let suffix = 2;
          while (used.has(name.toLocaleLowerCase())) name = `${base}_${suffix++}`;
          column = { id: source ? linkId : nextColumnId(binding.scope), name, fieldType: source ? `link(${source.name})` : "text", currency: "", required: !!source, indexed: false, quantityLedger: false, booleanLedger: 0, rounded: false, parentLink: false };
          columns.push(column);
        }
        next.columnId = column.id;
        if (source) {
          next.sourceTableName = source.name;
          next.sourceColumnName = sourceColumnName ?? source.columns.find((candidate) => candidate.name.toLocaleLowerCase() === leaf.toLocaleLowerCase())?.name ?? "";
        }
      }
      if (oldColumnId && !bindings.some((candidate) => candidate.columnId === oldColumnId)) columns = columns.filter((column) => column.id !== oldColumnId);
      const names = new Set(columns.map((column) => column.name));
      return { ...current, bindings, tables: current.tables.map((candidate) => candidate.scope === table.scope ? { ...candidate, columns, rowDisplayColumns: candidate.rowDisplayColumns.split(",").map((name) => name.trim()).filter((name) => names.has(name)).join(", ") } : candidate) };
    });
  }

  async function submit() {
    try {
      await props.onSubmit(buildInvoiceTemplateMapping(draft, props.profileName, props.inputTableName));
    } catch (cause) {
      showErrorDialog(cause instanceof Error ? cause.message : String(cause));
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
        <p className="text-sm text-muted-foreground">{tr("invoice-mapping-drag-help")}</p>
        <div className="flex flex-wrap gap-2" aria-live="polite">
          <Badge variant="secondary">{tr("invoice-mapping-mapped-count", { count: mappedCount })}</Badge>
          <Badge variant="outline">{tr("invoice-mapping-new-count", { count: localCount })}</Badge>
          <Badge variant="outline">{tr("invoice-mapping-unresolved-count", { count: draft.bindings.length - mappedCount - localCount })}</Badge>
        </div>
        <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <section className={mappingStyles.panel}>
            <h3 className="flex h-10 items-center font-semibold">{tr("invoice-mapping-template-field")}</h3>
            <div className="space-y-1">
              {draft.tables.map((table) => {
                const allFields = draft.bindings.filter((binding) => binding.scope === table.scope);
                const sourceColumnIds = new Set(allFields.filter((binding) => binding.sourceTableName).map((binding) => binding.columnId));
                const regularColumns = table.columns.filter((column) => !column.parentLink && baseType(column.fieldType) !== "accounting");
                const hasAccounting = table.columns.some((column) => baseType(column.fieldType) === "accounting");
                return (
                  <div key={table.scope || "root"} className="space-y-1">
                    <h4 className="px-2 py-2 text-xs font-semibold text-muted-foreground">
                      {table.scope ? tr("invoice-mapping-items-group", { scope: table.scope }) : tr("invoice-mapping-header-group")}
                    </h4>
                    {allFields.map((binding) => {
                      const local = !binding.sourceTableName && (!!binding.columnId || !!binding.accountingRole);
                      const columnValue = binding.accountingRole ? `accounting:${binding.accountingRole}` : binding.columnId ? `column:${binding.columnId}` : "unassigned";
                      const mapped = !!binding.sourceTableName && !!binding.sourceColumnName;
                      const sources = props.sourceTables.filter((candidate) => candidate.name !== table.tableName && (candidate.name === sourceTableName || candidate.name === binding.sourceTableName));
                      const sourceOptions = sources.flatMap((candidate) => candidate.columns.map((column) => ({ table: candidate.name, column: column.name })));
                      const selectedOption = mapped ? sourceOptions.findIndex((option) => option.table === binding.sourceTableName && option.column === binding.sourceColumnName) : -1;
                      return (
                        <div
                          key={binding.fieldPath}
                          onDragOver={(event) => {
                            if (!props.busy && draggedSource && draggedSource.table !== table.tableName) {
                              event.preventDefault();
                              event.dataTransfer.dropEffect = "copy";
                            }
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            if (!props.busy && draggedSource) selectFieldSource(binding.fieldPath, draggedSource.table, draggedSource.column);
                            setDraggedSource(null);
                          }}
                          className={`${mappingStyles.destinationRow} ${mapped || local ? "border-primary/50" : ""}`}
                        >
                          <button
                            type="button"
                            disabled={props.busy || !selectedSource || selectedSource.table === table.tableName}
                            onClick={() => selectedSource && selectFieldSource(binding.fieldPath, selectedSource.table, selectedSource.column)}
                            className="min-w-0 text-left"
                            title={binding.fieldPath}
                            aria-label={`${tr("invoice-mapping-assign-source")}: ${binding.fieldPath}`}
                          >
                            <code className="block min-w-0 truncate text-xs">{binding.fieldPath}</code>
                          </button>
                          <div className="flex min-w-0 items-center gap-2">
                            <Select
                              value={mapped ? `source:${selectedOption}` : local ? columnValue : "unassigned"}
                              disabled={props.busy}
                              onValueChange={(value) => {
                                if (value.startsWith("source:")) {
                                  const source = sourceOptions[Number(value.slice(7))];
                                  if (source) selectFieldSource(binding.fieldPath, source.table, source.column);
                                } else if (value === "new") selectFieldSource(binding.fieldPath, "__local__");
                                else if (value === "unassigned") selectFieldSource(binding.fieldPath, "__unassigned__");
                                else setBinding(binding.fieldPath, value);
                              }}
                            >
                              <SelectTrigger className={mappingStyles.select} aria-label={`${binding.fieldPath}: ${tr("invoice-mapping-source-column")}`}><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="unassigned">{tr("invoice-mapping-drop-column")}</SelectItem>
                                <SelectItem value="new">{tr("invoice-mapping-local-source")}</SelectItem>
                                {sourceOptions.map((source, index) => (
                                  <SelectItem key={`${source.table}:${source.column}`} value={`source:${index}`}>{source.table}.{source.column}</SelectItem>
                                ))}
                                {regularColumns.filter((column) => !sourceColumnIds.has(column.id)).map((column) => (
                                  <SelectItem key={column.id} value={`column:${column.id}`}>{column.name || tr("invoice-mapping-unnamed-column")}</SelectItem>
                                ))}
                                {hasAccounting && ACCOUNTING_ROLES.map((role) => (
                                  <SelectItem key={role.value} value={`accounting:${role.value}`}>{`ACCOUNTING · ${role.name}`}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            title={tr("invoice-mapping-clear-field")}
                            aria-label={tr("invoice-mapping-clear-field")}
                            disabled={props.busy || (!mapped && !local)}
                            onClick={() => selectFieldSource(binding.fieldPath, "__unassigned__")}
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </section>
          <section className={mappingStyles.panel}>
            <h3 className="flex h-10 items-center font-semibold">{tr("invoice-source-table")}</h3>
            <Select value={sourceTableName} onValueChange={(value) => { setSourceTableName(value); setSelectedSource(null); }} disabled={props.busy}>
              <SelectTrigger className={mappingStyles.select} aria-label={tr("invoice-source-table")}><SelectValue placeholder={tr("invoice-source-table-placeholder")} /></SelectTrigger>
              <SelectContent>
                {props.sourceTables.map((candidate) => (
                  <SelectItem key={candidate.name} value={candidate.name}>{candidate.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="mt-2 space-y-1">
              {sourceTable?.columns.map((column) => {
                const selected = selectedSource?.table === sourceTable.name && selectedSource.column === column.name;
                const used = draft.bindings.some((binding) => binding.sourceTableName === sourceTable.name && binding.sourceColumnName === column.name);
                return (
                  <button
                    key={column.name}
                    type="button"
                    disabled={props.busy}
                    draggable={!props.busy}
                    aria-pressed={selected}
                    onClick={() => setSelectedSource(selected ? null : { table: sourceTable.name, column: column.name })}
                    onDragStart={(event) => {
                      const source = { table: sourceTable.name, column: column.name };
                      setDraggedSource(source);
                      setSelectedSource(source);
                      event.dataTransfer.effectAllowed = "copy";
                      event.dataTransfer.setData("application/x-komp-ac-invoice-column", JSON.stringify(source));
                    }}
                    onDragEnd={() => setDraggedSource(null)}
                    className={`${mappingStyles.sourceRow} ${selected ? "border-primary bg-primary/10" : used ? "border-success/60 bg-success/5" : "hover:bg-muted"}`}
                  >
                    <code className="min-w-0 flex-1 truncate text-xs" title={column.name}>{column.name}</code>
                    <small className="max-w-[35%] truncate text-muted-foreground">{column.fieldType}</small>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <details className="space-y-3 rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-semibold">{tr("invoice-mapping-new-tables")}</summary>
          {draft.tables.map((table) => {
            const parentTable = table.parentScope === null ? null : draft.tables.find((candidate) => candidate.scope === table.parentScope);
            const rowDisplayColumns = table.rowDisplayColumns.split(",").map((value) => value.trim()).filter(Boolean);
            const rowDisplayCandidates = Array.from(new Set(table.columns.filter((column) => !["accounting", "accounting_transfer"].includes(baseType(column.fieldType))).map((column) => column.name.trim()).filter(Boolean)));
            const allFields = draft.bindings.filter((binding) => binding.scope === table.scope);
            const sourceColumnIds = new Set(allFields.filter((binding) => binding.sourceTableName).map((binding) => binding.columnId));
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
              </div>
            );
          })}
        </details>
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
