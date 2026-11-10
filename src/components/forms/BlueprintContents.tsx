import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/components/layout/Disclosure";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { Badge } from "@/components/ui/badge";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { blueprintColumnLabel, blueprintContents, blueprintContentRows, blueprintValidationRules, type BlueprintContentKind, type BlueprintContentRow } from "@/lib/blueprintContents";
import { blueprintTableStatus, type BlueprintCreatedTable, type BlueprintSource } from "@/lib/blueprintDraft";
import type { BlueprintImportTableStatus } from "@/lib/blueprintImportPlan";

const LABELS: Record<string, string> = {
  limits: "blueprint-validation-limits", values: "validation-allowed-values", external_validation_enabled: "validation-external",
  mask: "validation-display-mask", input_char: "validation-mask-input-char", template_char: "validation-mask-template-char",
  pattern: "validation-pattern-description",
  modules: "modules-title", renderer_version: "blueprint-detail-compiler",
  description: "td-col-description", is_active: "server-active", accounting_currency: "builder-accounting-currency",
  enabled_rate_sources: "blueprint-detail-rate-sources", foreign_currency_sources: "blueprint-detail-currency-sources",
  foreign_currency_defaults: "blueprint-detail-currency-defaults", currency: "td-currency", source: "gui-rate-source",
  field_type: "td-col-type", required: "td-required", indexed: "builder-th-indexed", rounding: "td-rounding",
  quantity_ledger: "td-quantity-ledger", boolean_ledger: "blueprint-detail-boolean-ledger",
  generated_from: "blueprint-detail-generated-from", generated_role: "blueprint-detail-generated-role",
  hidden_from_forms: "blueprint-detail-hidden", invoice_template_managed: "blueprint-detail-template-managed",
  option_aliases: "blueprint-detail-option-aliases", canonical_value: "blueprint-detail-value", display_alias: "td-col-name",
  global: "gui-shared-globally", create: "blueprint-detail-create", root_table: "blueprint-detail-root",
  indexes: "blueprint-detail-indexes", row_display_columns: "builder-row-display",
  accounting: "blueprint-detail-accounting",
  name: "td-col-name", account: "blueprint-detail-account", tax_point_date: "blueprint-detail-tax-date",
  debit: "blueprint-detail-debit", credit: "blueprint-detail-credit", ordinal: "blueprint-detail-position",
  template_name: "blueprint-detail-template", input_table_name: "blueprint-detail-input-table",
  source_sha256: "blueprint-detail-version", template_source_sha256: "blueprint-detail-version",
  compiler_version: "blueprint-detail-compiler", field_path: "blueprint-detail-field", table: "validation-table",
  column: "validation-column", source_table: "blueprint-detail-source-table", source_column: "builder-from-source-column",
  module_role: "blueprint-detail-module-role", min: "validation-minimum", max: "validation-maximum",
  warn_at: "validation-warning-threshold", count_mode: "validation-count-mode", allowed_values: "validation-allowed-values",
  allow_empty: "validation-allow-empty", case_insensitive: "validation-case-insensitive", external: "validation-external",
};

function Values({ value }: { value: unknown }) {
  if (value == null || value === "") return <span className="text-muted-foreground">—</span>;
  if (typeof value === "boolean") return <span>{tr(value ? "common-yes" : "common-no")}</span>;
  if (Array.isArray(value)) return value.length ? <ol className="space-y-2">{value.map((item, index) => <li key={index}><Values value={item} /></li>)}</ol> : <span>—</span>;
  if (typeof value === "object") return <dl className="space-y-2">{Object.entries(value).map(([key, item]) => (
    <div key={key} className="grid min-w-0 gap-1 sm:grid-cols-[minmax(8rem,1fr)_2fr]">
      <dt className="text-muted-foreground">{LABELS[key] ? tr(LABELS[key]) : key.replaceAll("_", " ")}</dt>
      <dd className="min-w-0 break-words"><Values value={item} /></dd>
    </div>
  ))}</dl>;
  return <span className="whitespace-pre-wrap break-words">{String(value)}</span>;
}

function Section({ title, count, separate = false, children }: { title: string; count?: number; separate?: boolean; children: ReactNode }) {
  if (count === 0) return null;
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="font-medium">{tr(title)}{count !== undefined ? ` (${count})` : ""}</h3>
      {separate && <Badge variant="outline">{tr("blueprint-detail-separate")}</Badge>}
    </div>
    {children}
  </section>;
}

function Source({ text }: { text: string }) {
  return <pre className="max-h-96 overflow-auto rounded-md bg-muted p-3 text-xs"><code>{text}</code></pre>;
}

function TechnicalDetails({ value }: { value: unknown }) {
  const [open, setOpen] = useState(false);
  return <Disclosure open={open} onOpenChange={setOpen}>
    <DisclosureTrigger className="cursor-pointer text-sm text-muted-foreground">{tr("blueprint-detail-technical")}</DisclosureTrigger><DisclosureContent>
    {open && <div className="mt-3"><Source text={JSON.stringify(value, null, 2) ?? ""} /></div>}
  </DisclosureContent></Disclosure>;
}

function TableDefinition({ blueprint, table }: { blueprint: any; table: any }) {
  const projections = new Map((table.projections as any[]).map((projection: any) => [projection.output_physical_column, projection]));
  const sourceColumnLabel = (projection: any) => {
    const link = table.links.find((candidate: any) => candidate.physical_column === projection.link_physical_column);
    const source = link && (blueprint.tables ?? []).find((candidate: any) => candidate.global === link.target_global && candidate.name.toLowerCase() === link.target_table.toLowerCase());
    return source ? blueprintColumnLabel(source, projection.source_physical_column) : projection.source_physical_column;
  };
  return <div className="space-y-4 text-sm">
    <div className="flex flex-wrap gap-2">
      {table.global && <Badge variant="secondary">{tr("gui-shared-globally")}</Badge>}
      {table.accounting && <Badge variant="secondary">{tr("blueprint-detail-accounting")}</Badge>}
    </div>
    {table.root_table && <Values value={{ root_table: table.root_table }} />}
    {!!table.row_display_columns.length && <Values value={{ row_display_columns: table.row_display_columns }} />}
    <Table>
      <TableHeader><TableRow>
        <TableHead>{tr("td-col-name")}</TableHead>
        <TableHead>{tr("td-col-type")}</TableHead>
        <TableHead>{tr("blueprint-detail-column-settings")}</TableHead>
      </TableRow></TableHeader>
      <TableBody>{table.columns.map((column: any, index: number) => { const projection = projections.get(column.physical_name); return <TableRow key={column.physical_name}>
        <TableCell className="whitespace-normal font-medium">{column.display_name}</TableCell>
        <TableCell>{projection ? tr("builder-from-type") : column.field_type}{column.currency ? ` · ${column.currency}` : ""}</TableCell>
        <TableCell className="whitespace-normal">
          <div className="flex flex-wrap gap-2">
            {table.columns_json[index]?.required && <Badge variant="outline">{tr("td-required")}</Badge>}
            {column.quantity_ledger && <Badge variant="outline">{tr("td-quantity-ledger")}</Badge>}
            {column.rounding === 1 && <Badge variant="outline">{tr("td-rounding")}</Badge>}
            {column.hidden_from_forms && <Badge variant="outline">{tr("blueprint-detail-hidden")}</Badge>}
          </div>
          {projection && <p className="text-muted-foreground">{tr("builder-from-link-column")}: {blueprintColumnLabel(table, projection.link_physical_column)} · {tr("builder-from-source-column")}: {sourceColumnLabel(projection)}</p>}
          {column.generated_from_physical_column && <p className="text-muted-foreground">{tr("blueprint-detail-generated-from")}: {blueprintColumnLabel(table, column.generated_from_physical_column)}</p>}
          {!!column.option_aliases?.length && <Values value={{ option_aliases: column.option_aliases }} />}
        </TableCell>
      </TableRow>; })}</TableBody>
    </Table>
    <TechnicalDetails value={table} />
  </div>;
}

function ProfileDefinition({ blueprint }: { blueprint: any }) {
  const profile = blueprint.profile;
  const labels: Record<string, string> = {
    accounting: "modules-accounting", exchange_rates: "modules-exchange-rates", financial_reports_basic: "modules-financial-reports",
    documents_typst: "blueprint-module-typst", documents_text: "blueprint-module-text",
  };
  const settings = Object.fromEntries(Object.entries({
    description: profile.description, is_active: profile.is_active, accounting_currency: profile.accounting_currency,
    enabled_rate_sources: profile.enabled_rate_sources, foreign_currency_sources: profile.foreign_currency_sources,
    foreign_currency_defaults: profile.foreign_currency_defaults,
  }).filter(([, value]) => value != null && value !== "" && (!Array.isArray(value) || value.length > 0)));
  return <div className="space-y-4">
    <Values value={settings} />
    {!!blueprint.modules?.length && <Section title="modules-title">
      <div className="flex flex-wrap gap-2">{blueprint.modules.map((module: string) => <Badge key={module} variant="secondary">{labels[module] ? tr(labels[module]) : module.replaceAll("_", " ")}</Badge>)}</div>
    </Section>}
    {!!blueprint.module_tables?.length && <Section title="blueprint-detail-module-tables">
      {blueprint.module_tables.map((table: any, index: number) => <p key={index}>{labels[table.module] ? tr(labels[table.module]) : table.module} · {table.table}</p>)}
    </Section>}
    <TechnicalDetails value={{ ...profile, modules: blueprint.modules, module_tables: blueprint.module_tables }} />
  </div>;
}

function ValidationDetails({ validations }: { validations: ReturnType<typeof blueprintContents>["validations"] }) {
  const entries = validations.map((entry) => ({ ...entry, rules: blueprintValidationRules(entry.definition.config) }));
  const active = entries.filter((entry) => entry.definition.locked || Object.keys(entry.rules).length > 0);
  const defaults = entries.filter((entry) => !entry.definition.locked && Object.keys(entry.rules).length === 0);
  const renderEntry = ({ column, definition, rules }: typeof entries[number], index: number) => {
      const limits = rules.limits as Record<string, unknown> | undefined;
      const mode = limits?.count_mode;
      const modes: Record<number, string> = { 1: "validation-count-chars", 2: "validation-count-bytes", 3: "validation-count-display-width" };
      const display = { ...rules, ...(limits ? { limits: { ...limits,
        ...(typeof mode === "number" && modes[mode] ? { count_mode: tr(modes[mode]) } : {}),
      } } : {}) };
      return <Disclosure key={index} className="rounded-md border p-3">
        <DisclosureTrigger className="cursor-pointer font-medium">{column}{definition.locked && <Badge className="ml-2" variant="outline">{tr("validation-lock")}</Badge>}</DisclosureTrigger><DisclosureContent>
        <div className="mt-3 space-y-3">
          {Object.keys(display).length > 0 && <Values value={display} />}
          <p>{tr("validation-lock")}: {tr(definition.locked ? "common-yes" : "common-no")}</p>
          <Disclosure defaultOpen={Object.keys(display).length === 0}>
            <DisclosureTrigger className="cursor-pointer">{tr("blueprint-validation-all-settings")}</DisclosureTrigger><DisclosureContent>
            <div className="mt-3"><Values value={Object.fromEntries(Object.entries(definition.config ?? {})
              .filter(([key]) => key !== "data_key" && key !== "locked")
              .map(([key, value]) => [key, value == null ? tr("blueprint-validation-not-configured") : value]))} /></div>
          </DisclosureContent></Disclosure>
          <TechnicalDetails value={definition} />
        </div>
      </DisclosureContent></Disclosure>;
  };
  return <div className="space-y-3">
    {active.map(renderEntry)}
    {defaults.length > 0 && <Disclosure className="rounded-md border p-3">
      <DisclosureTrigger className="cursor-pointer font-medium">{tr("blueprint-validation-defaults", { count: defaults.length })}</DisclosureTrigger><DisclosureContent>
      <div className="mt-3 space-y-3">{defaults.map(renderEntry)}</div>
    </DisclosureContent></Disclosure>}
  </div>;
}

function ExpandedContents({ blueprint, row, category }: { blueprint: any; row: BlueprintContentRow; category: BlueprintContentKind }) {
  const contents = useMemo(() => blueprintContents(blueprint, row.table ? [row.table] : [], row.bindings), [blueprint, row]);
  const [showJson, setShowJson] = useState(false);
  return <div className="space-y-4 text-sm">
    {category === "definition" && row.report && <Section title="reports-title">
      <p className="mb-3 text-muted-foreground">{tr("blueprint-detail-reports-hint")}</p>
      <p className="mb-3">{row.report.definition.content?.Dashboard?.description ?? row.report.definition.content?.Dataset?.description}</p>
      <Badge variant="secondary">{tr(row.report.definition.content?.Dashboard ? "reports-dashboard" : "reports-dataset")}</Badge>
      {row.report.definition.content?.Dashboard?.panels?.map((panel: any, index: number) => <p key={index}>{panel.title}</p>)}
      <TechnicalDetails value={row.report.definition} />
    </Section>}
    {category === "definition" && row.table && <TableDefinition blueprint={blueprint} table={row.table} />}
    {category === "definition" && row.kind === "profile" && <Section title="blueprint-detail-profile">
      <p className="mb-3 text-muted-foreground">{tr("blueprint-detail-source-profile", { profile: String(blueprint.source_profile ?? "") })}</p>
      <ProfileDefinition blueprint={blueprint} />
    </Section>}
    {category === "scripts" && <Section title="td-scripts" count={contents.scripts.length} separate>
      {contents.scripts.map(({ table, column, definition }, index) => <div key={index} className="space-y-2 border-t pt-3">
        <h4 className="break-words font-medium">{table} · {column} <span className="font-normal text-muted-foreground">{String(definition.target_column_type ?? "")}</span></h4>
        {definition.description && <p className="whitespace-pre-wrap">{String(definition.description)}</p>}
        <Disclosure><DisclosureTrigger className="cursor-pointer">{tr("blueprint-detail-script-source")}</DisclosureTrigger><DisclosureContent><Source text={definition.script} /></DisclosureContent></Disclosure>
      </div>)}
    </Section>}
    {category === "validations" && <Section title="nav-validations" count={contents.validations.length} separate>
      <ValidationDetails validations={contents.validations} />
    </Section>}
    {category === "relationships" && <Section title="blueprint-detail-relationships" count={contents.links.length + contents.projections.length + contents.valueSources.length + contents.families.length}>
      {contents.links.map((link, index) => <p key={`link-${index}`} className="break-words"><Badge variant="secondary">{tr("blueprint-detail-link")}</Badge> {link.from} → {link.to}</p>)}
      {contents.projections.map((projection, index) => <div key={`projection-${index}`} className="break-words">
        <Badge variant="secondary">{tr("builder-from-type")}</Badge> {projection.from} ← {projection.to}
        <p className="text-muted-foreground">{tr("builder-from-link-column")}: {projection.through}</p>
      </div>)}
      {contents.valueSources.map((source, index) => <p key={`source-${index}`} className="break-words">
        <Badge variant="secondary">{tr("sourced-definition")}</Badge> {source.from} ← {source.to ?? tr("sourced-manual")} · {source.selector}: {source.option}
      </p>)}
      {contents.families.map((family, index) => <p key={`family-${index}`} className="break-words"><Badge variant="outline">{tr("blueprint-detail-separate")}</Badge> {family.from} → {tr("blueprint-detail-root")}: {family.to}</p>)}
    </Section>}
    {category === "templates" && <Section title="blueprint-detail-templates" count={row.templates.length} separate>
      {row.templates.map((template: any, index: number) => <div key={index} className="space-y-2 border-t pt-3">
        <h4 className="break-words font-medium">{template.name}</h4>
        <Values value={{ input_table_name: template.input_table_name }} />
        <TechnicalDetails value={{ renderer_version: template.renderer_version, source_sha256: template.source_sha256 }} />
        <Disclosure><DisclosureTrigger className="cursor-pointer">{tr("blueprint-detail-template-source")}</DisclosureTrigger><DisclosureContent><Source text={template.source_code} /></DisclosureContent></Disclosure>
      </div>)}
    </Section>}
    {category === "templates" && <Section title="blueprint-detail-enabled-templates" count={row.enabled.length} separate>
      {row.enabled.map((template: any, index: number) => <div key={index} className="border-t pt-3"><Values value={{ template_name: template.template_name, root_table: template.root_table, input_table_name: template.input_table_name }} /></div>)}
    </Section>}
    {category === "templates" && <Section title="blueprint-detail-bindings" count={contents.bindings.length} separate>
      {contents.bindings.map((binding: any, index: number) => <div key={index} className="border-t pt-3"><Values value={{
        template_name: binding.template_name, field_path: binding.field_path,
        table: binding.table, column: binding.column,
        ...(binding.source_table ? { source_table: binding.source_table, source_column: binding.source_column } : {}),
        ...(binding.module_role ? { module_role: binding.module_role } : {}),
      }} /></div>)}
    </Section>}
    {category === "definition" && row.kind === "profile" && <Disclosure className="text-sm" open={showJson} onOpenChange={setShowJson}>
      <DisclosureTrigger className="cursor-pointer font-medium">{tr("blueprint-detail-full-json")}</DisclosureTrigger><DisclosureContent>
      {showJson && <div className="mt-3"><Source text={JSON.stringify(blueprint, null, 2)} /></div>}
    </DisclosureContent></Disclosure>}
  </div>;
}

const CATEGORIES: Array<{ key: BlueprintContentKind; label: string }> = [
  { key: "definition", label: "blueprint-column-definition" },
  { key: "scripts", label: "td-scripts" },
  { key: "validations", label: "nav-validations" },
  { key: "relationships", label: "blueprint-column-relationships" },
  { key: "templates", label: "blueprint-column-invoices" },
];

export function BlueprintContents({ source, target, catalog, busy, tableStatuses, onOpenTable }: {
  source: BlueprintSource;
  target: string;
  catalog?: BlueprintCreatedTable[];
  busy: boolean;
  tableStatuses?: (BlueprintImportTableStatus | undefined)[];
  onOpenTable: (index: number) => void;
}) {
  const rows = useMemo(() => blueprintContentRows(source.blueprint), [source.blueprint]);
  const categories = CATEGORIES.filter(({ key }) => rows.some((row) => row.counts[key] > 0));
  const [expanded, setExpanded] = useState<{ row: string; category: BlueprintContentKind } | null>(null);
  useEffect(() => { setExpanded(null); }, [source.blueprint]);
  const hasActions = rows.some((row) => row.tableIndex !== undefined && !blueprintTableStatus(source, row.tableIndex, target, catalog).existing);
  return <div className="space-y-4">
    <div className="space-y-2 rounded-md border p-4">
      <p className="font-medium">{tr("blueprint-detail-source-profile", { profile: String(source.blueprint.source_profile ?? "") })}</p>
      <div className="flex flex-wrap gap-2">
        <Badge variant="secondary">{tr("blueprint-summary-tables", { count: source.blueprint.tables.length })}</Badge>
        {!!source.blueprint.reports?.length && <Badge variant="secondary">{tr("blueprint-summary-reports", { count: source.blueprint.reports.length })}</Badge>}
      </div>
      <p className="text-sm text-muted-foreground">{tr("blueprint-summary-hint")}</p>
    </div>
    <Table>
    <TableHeader><TableRow>
      <TableHead>{tr("td-col-name")}</TableHead>
      {tableStatuses && <TableHead>{tr("blueprint-plan-status")}</TableHead>}
      {categories.map(({ key, label }) => <TableHead key={key}>{tr(label)}</TableHead>)}
      {hasActions && <TableHead className="text-right">{tr("common-actions")}</TableHead>}
    </TableRow></TableHeader>
    <TableBody>
      {rows.map((row) => {
        const name = row.table ? `${row.table.global ? "global." : ""}${row.table.name}`
          : row.report ? `${tr("reports-title")}: ${row.report.definition.content?.Dashboard?.title ?? row.report.definition.content?.Dataset?.title ?? row.report.id}`
          : tr(row.kind === "profile" ? "blueprint-detail-profile" : "blueprint-detail-templates");
        const status = row.tableIndex !== undefined ? blueprintTableStatus(source, row.tableIndex, target, catalog) : undefined;
        const importStatus = row.tableIndex !== undefined ? tableStatuses?.[row.tableIndex] : undefined;
        const selected = expanded?.row === row.key && row.counts[expanded.category] > 0 ? expanded.category : null;
        const detailId = `blueprint-details-${row.key}`;
        return <Fragment key={row.key}>
          <TableRow>
            <TableCell className="whitespace-normal font-medium">
              {name}
              {!tableStatuses && status?.existing && <p className="text-xs font-normal text-success-text">{tr("blueprint-table-available", { table: `${status.existing.global ? "global" : status.existing.profile}.${status.existing.name}` })}</p>}
            </TableCell>
            {tableStatuses && <TableCell>{importStatus && <Badge variant={importStatus === "conflict" ? "destructive" : importStatus === "new" ? "default" : importStatus === "kept" ? "outline" : "secondary"}>{tr(`blueprint-plan-status-${importStatus}`)}</Badge>}</TableCell>}
            {categories.map(({ key, label }) => <TableCell key={key}>
              {row.counts[key] > 0 && <Button size="sm" variant="ghost"
                aria-label={`${tr(label)}: ${name}`} aria-expanded={selected === key} aria-controls={selected === key ? detailId : undefined}
                onClick={() => setExpanded(selected === key ? null : { row: row.key, category: key })}>
                <ChevronRight aria-hidden="true" className={`h-4 w-4 ${selected === key ? "rotate-90" : ""}`} />
                <span className="tabular-nums">{key === "definition" && !row.table ? tr("blueprint-detail-open") : row.counts[key]}</span>
              </Button>}
            </TableCell>)}
            {hasActions && <TableCell className="text-right">
              {row.tableIndex !== undefined && !status?.existing && <Button variant="outline" size="sm" disabled={busy} onClick={() => onOpenTable(row.tableIndex!)}>{tr("blueprint-open-create-table")}</Button>}
            </TableCell>}
          </TableRow>
          {selected && <TableRow id={detailId}>
            <TableCell colSpan={categories.length + 1 + (tableStatuses ? 1 : 0) + (hasActions ? 1 : 0)} className="whitespace-normal bg-muted p-4">
              {selected === "relationships" && !!status?.dependencies.length && <p className="mb-3 text-sm text-muted-foreground">{tr("blueprint-create-dependencies", { tables: status.dependencies.join(", ") })}</p>}
              <ExpandedContents blueprint={source.blueprint} row={row} category={selected} />
            </TableCell>
          </TableRow>}
        </Fragment>;
      })}
    </TableBody>
    </Table>
  </div>;
}
