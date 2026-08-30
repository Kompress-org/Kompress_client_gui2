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
import { Textarea } from "@/components/ui/textarea";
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
  linkTargets: string[];
  busy: boolean;
  submitLabel: string;
  onSubmit: (mapping: ApplyInvoiceTemplateMapping) => Promise<void>;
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
  const availableTypes = Array.from(new Set([...props.columnTypes, "text", "accounting", "money", "link"].map((value) => value.toLocaleLowerCase())));

  function updateTable(scope: string, update: (table: InvoiceTemplateMappingDraft["tables"][number]) => InvoiceTemplateMappingDraft["tables"][number]) {
    setDraft((current) => ({ ...current, tables: current.tables.map((table) => table.scope === scope ? update(table) : table) }));
  }

  function updateColumn(scope: string, columnId: string, update: (column: TemplateColumnDraft) => TemplateColumnDraft) {
    updateTable(scope, (table) => ({ ...table, columns: table.columns.map((column) => column.id === columnId ? update(column) : column) }));
  }

  function changeColumnType(scope: string, column: TemplateColumnDraft, type: string) {
    const normalized = type.toLocaleLowerCase();
    const fieldType = normalized === "link" ? `link(${props.linkTargets[0] ?? ""})` : normalized;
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
    updateTable(scope, (table) => ({ ...table, columns: table.columns.filter((candidate) => candidate.id !== column.id) }));
    setDraft((current) => ({ ...current, bindings: current.bindings.map((binding) => binding.columnId === column.id ? { ...binding, columnId: null } : binding) }));
  }

  function setBinding(fieldPath: string, value: string) {
    setDraft((current) => ({
      ...current,
      bindings: current.bindings.map((binding) => {
        if (binding.fieldPath !== fieldPath) return binding;
        if (value.startsWith("accounting:")) return { ...binding, columnId: null, accountingRole: Number(value.slice("accounting:".length)) };
        if (value.startsWith("column:")) return { ...binding, columnId: value.slice("column:".length), accountingRole: 0 };
        return { ...binding, columnId: null, accountingRole: 0 };
      }),
    }));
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
          <Badge variant="outline">{tr("invoice-mapping-field-count", { count: String(props.fieldPaths.length) })}</Badge>
        </div>
        <CardDescription>{tr("invoice-mapping-description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {localError && <Alert variant="destructive"><AlertDescription>{localError}</AlertDescription></Alert>}
        {draft.tables.map((table) => {
          const parentTable = table.parentScope === null ? null : draft.tables.find((candidate) => candidate.scope === table.parentScope);
          const regularColumns = table.columns.filter((column) => !column.parentLink && baseType(column.fieldType) !== "accounting");
          const hasAccounting = table.columns.some((column) => baseType(column.fieldType) === "accounting");
          const fields = draft.bindings.filter((binding) => binding.scope === table.scope);
          return (
            <div key={table.scope || "root"} className="space-y-3 rounded-lg border p-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <Label>{table.scope ? tr("invoice-mapping-scope", { scope: table.scope }) : tr("invoice-mapping-root-scope")}</Label>
                  <Input value={table.tableName} disabled={!table.scope} onChange={(event) => updateTable(table.scope, (current) => ({ ...current, tableName: event.target.value }))} />
                </div>
                <Badge variant="outline">{tr("invoice-mapping-column-count", { count: String(table.columns.length) })}</Badge>
              </div>

              <div className="space-y-2">
                {table.columns.map((column) => {
                  const type = baseType(column.fieldType);
                  return (
                    <div key={column.id} className="grid gap-2 rounded-md bg-muted/30 p-2 md:grid-cols-[minmax(8rem,1fr)_minmax(8rem,1fr)_minmax(7rem,0.8fr)_auto]">
                      <Input value={column.name} onChange={(event) => updateColumn(table.scope, column.id, (current) => ({ ...current, name: event.target.value }))} placeholder={tr("gui-column-name")} />
                      {column.parentLink ? <Input value={`link(${parentTable?.tableName ?? ""})`} disabled /> : (
                        <Select value={type} onValueChange={(value) => changeColumnType(table.scope, column, value)}>
                          <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                          <SelectContent>{availableTypes.map((candidate) => <SelectItem key={candidate} value={candidate}>{candidate.toLocaleUpperCase()}</SelectItem>)}</SelectContent>
                        </Select>
                      )}
                      {type === "link" && !column.parentLink ? (
                        <Select value={linkTarget(column.fieldType)} onValueChange={(target) => updateColumn(table.scope, column.id, (current) => ({ ...current, fieldType: `link(${target})` }))}>
                          <SelectTrigger className="w-full"><SelectValue placeholder={tr("import-target-tables")} /></SelectTrigger>
                          <SelectContent>{props.linkTargets.filter((target) => target !== table.tableName).map((target) => <SelectItem key={target} value={target}>{target}</SelectItem>)}</SelectContent>
                        </Select>
                      ) : ["money", "accounting"].includes(type) ? <Input value={column.currency} maxLength={3} onChange={(event) => updateColumn(table.scope, column.id, (current) => ({ ...current, currency: event.target.value.toLocaleUpperCase() }))} placeholder={tr("td-currency")} /> : <span />}
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Label className="flex items-center gap-1 text-xs"><Checkbox checked={column.required} disabled={column.parentLink || ["accounting", "accounting_transfer"].includes(type)} onCheckedChange={(value) => updateColumn(table.scope, column.id, (current) => ({ ...current, required: !!value }))} />{tr("td-required")}</Label>
                        <Label className="flex items-center gap-1 text-xs"><Checkbox checked={column.indexed} disabled={column.parentLink || ["link", "accounting", "accounting_transfer"].includes(type)} onCheckedChange={(value) => updateColumn(table.scope, column.id, (current) => ({ ...current, indexed: !!value }))} />{tr("td-col-indexed")}</Label>
                        {!column.parentLink && !["accounting", "accounting_transfer"].includes(type) && <Label className="flex items-center gap-1 text-xs"><Checkbox checked={column.quantityLedger} onCheckedChange={(value) => updateColumn(table.scope, column.id, (current) => ({ ...current, quantityLedger: !!value }))} />{tr("td-quantity-ledger")}</Label>}
                        {["money", "accounting"].includes(type) && <Label className="flex items-center gap-1 text-xs"><Checkbox checked={column.rounded} onCheckedChange={(value) => updateColumn(table.scope, column.id, (current) => ({ ...current, rounded: !!value }))} />{tr("gui-half-up-rounding")}</Label>}
                        {type === "boolean" && <Select value={String(column.booleanLedger)} onValueChange={(value) => updateColumn(table.scope, column.id, (current) => ({ ...current, booleanLedger: Number(value) }))}><SelectTrigger size="sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="0">—</SelectItem><SelectItem value="1">ANY</SelectItem><SelectItem value="2">ALL</SelectItem></SelectContent></Select>}
                        {!column.parentLink && <Button type="button" size="sm" variant="ghost" onClick={() => removeColumn(table.scope, column)}>{tr("common-remove")}</Button>}
                      </div>
                    </div>
                  );
                })}
                <Button type="button" size="sm" variant="outline" onClick={() => addColumn(table.scope)}>{tr("invoice-mapping-add-column")}</Button>
              </div>

              <div className="grid gap-2 md:grid-cols-2">
                <Input value={table.rowDisplayColumns} onChange={(event) => updateTable(table.scope, (current) => ({ ...current, rowDisplayColumns: event.target.value }))} placeholder={tr("gui-row-display-columns-comma-separated")} />
                <Textarea value={table.generatedAliases} onChange={(event) => updateTable(table.scope, (current) => ({ ...current, generatedAliases: event.target.value }))} placeholder={tr("gui-generated-aliases-one-generated-display-alias-per-line")} className="min-h-9" />
              </div>

              <div className="space-y-2">
                <Label>{tr("invoice-mapping-fields")}</Label>
                {fields.map((binding) => {
                  const value = binding.accountingRole ? `accounting:${binding.accountingRole}` : binding.columnId ? `column:${binding.columnId}` : "unassigned";
                  return (
                    <div key={binding.fieldPath} className="grid items-center gap-2 md:grid-cols-[minmax(12rem,1fr)_minmax(12rem,1fr)]">
                      <code className="break-all rounded bg-muted px-2 py-1 text-xs">{binding.fieldPath}</code>
                      <Select value={value} onValueChange={(selected) => setBinding(binding.fieldPath, selected)}>
                        <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="unassigned">{tr("invoice-mapping-unassigned")}</SelectItem>
                          {regularColumns.map((column) => <SelectItem key={column.id} value={`column:${column.id}`}>{column.name || tr("invoice-mapping-unnamed-column")}</SelectItem>)}
                          {hasAccounting && ACCOUNTING_ROLES.map((role) => <SelectItem key={role.value} value={`accounting:${role.value}`}>ACCOUNTING · {role.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={props.busy} onClick={submit}>{props.busy ? tr("msg-working") : props.submitLabel}</Button>
          <p className="text-xs text-muted-foreground">{tr("invoice-mapping-submit-note")}</p>
        </div>
      </CardContent>
    </Card>
  );
}
