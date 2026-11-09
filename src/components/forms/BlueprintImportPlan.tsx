import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/components/layout/Disclosure";
import { useMemo } from "react";
import { translate as tr, translateSystemMessage, useTranslation } from "@/i18n";
import { blueprintImportSummary, type BlueprintImportAction, type BlueprintTableDifferences, type BlueprintTablePart } from "@/lib/blueprintImportPlan";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

function moduleName(id: string) {
  const labels: Record<string, string> = {
    accounting: "modules-accounting", exchange_rates: "modules-exchange-rates", financial_reports_basic: "modules-financial-reports",
    documents_typst: "blueprint-module-typst", documents_text: "blueprint-module-text",
    pricing: "modules-pricing", inventory_valuation: "modules-inventory-valuation", sales: "sales-title", bank: "ui-bank",
  };
  return labels[id] ? tr(labels[id]) : id.replaceAll("_", " ");
}

function TableDifferences({ differences }: { differences: BlueprintTableDifferences }) {
  const parts: Record<BlueprintTablePart, string> = {
    0: "blueprint-plan-part-other", 1: "blueprint-plan-part-links", 2: "blueprint-plan-part-projections",
    3: "blueprint-plan-part-value-sources", 4: "blueprint-plan-part-conversions", 5: "blueprint-plan-part-validations",
    6: "blueprint-plan-part-scripts", 7: "blueprint-plan-part-indexes", 8: "blueprint-plan-part-settings", 9: "blueprint-plan-part-presentation",
  };
  const lines: string[] = [];
  for (const column of differences.changed_columns) {
    const changes: string[] = [];
    if (column.stored_type != null && column.blueprint_type != null) changes.push(tr("blueprint-plan-column-types", { stored: column.stored_type, blueprint: column.blueprint_type }));
    if (column.options_differ) changes.push(tr("blueprint-plan-column-options"));
    if (column.other_settings_differ) changes.push(tr("blueprint-plan-column-settings"));
    if (changes.length) lines.push(tr("blueprint-plan-column-change", { name: column.column, changes: changes.join("; ") }));
  }
  if (differences.only_stored.length) lines.push(tr("blueprint-plan-only-here", { names: differences.only_stored.join(", ") }));
  if (differences.only_in_blueprint.length) lines.push(tr("blueprint-plan-only-file", { names: differences.only_in_blueprint.join(", ") }));
  if (differences.column_order_differs) lines.push(tr("blueprint-plan-column-order"));
  if (differences.other_parts.length) lines.push(tr("blueprint-plan-other-parts", { names: differences.other_parts.map((part) => tr(parts[part])).join(", ") }));
  if (!lines.length) lines.push(tr("blueprint-plan-other-details"));
  return <ul className="my-2 list-disc space-y-1 pl-5">{lines.map((line, index) => <li key={index} className="break-words">{line}</li>)}</ul>;
}

function TableChanges({ title, names }: { title: string; names: string[] }) {
  if (!names.length) return null;
  return <Disclosure className="rounded-md border p-3">
    <DisclosureTrigger className="cursor-pointer font-medium">{tr(title, { count: names.length })}</DisclosureTrigger><DisclosureContent>
    <ul className="mt-3 max-h-60 space-y-1 overflow-auto text-sm">{names.map((name) => <li key={name} className="break-words">{name}</li>)}</ul>
  </DisclosureContent></Disclosure>;
}

export function BlueprintImportPlan({ actions, blueprint, target, canImport, onKeepExisting }: {
  actions: BlueprintImportAction[];
  blueprint: any;
  target: string;
  canImport: boolean;
  onKeepExisting?: (table: { name: string; global: boolean }) => void;
}) {
  useTranslation();
  const summary = useMemo(() => blueprintImportSummary(actions, blueprint, target), [actions, blueprint, target]);
  const moduleTables = new Map<string, number>();
  for (const table of blueprint.module_tables ?? []) moduleTables.set(table.module, (moduleTables.get(table.module) ?? 0) + 1);
  return <section aria-label={tr("blueprint-plan-title")} className="space-y-4 rounded-lg border p-4">
    <div>
      <h3 className="font-semibold">{tr("blueprint-plan-title")}</h3>
      <p className="text-sm text-muted-foreground">{tr(summary.profile === "create" ? "blueprint-plan-new-profile" : summary.profile === "reuse" ? "blueprint-plan-existing-profile" : "blueprint-plan-target", { profile: target })}</p>
    </div>
    {!canImport && <div role="alert" className="space-y-3 rounded-md border border-destructive p-3">
      <p className="font-medium">{tr("blueprint-plan-blocked")}</p>
      {summary.conflicts.map((item, index) => <div key={index} className="text-sm">
        <p className="break-words font-medium">{item.resource}</p>
        {item.differences ? <>
          <p>{tr(item.global ? "blueprint-plan-shared-different" : "blueprint-plan-table-different")}</p>
          <TableDifferences differences={item.differences} />
          <p>{tr(item.global ? "blueprint-plan-shared-hint" : "blueprint-plan-table-hint")}</p>
          {item.table && onKeepExisting && <Button variant="outline" size="sm" className="mt-2" onClick={() => onKeepExisting(item.table!)}>{tr("blueprint-plan-keep-existing")}</Button>}
          <Disclosure className="mt-2">
            <DisclosureTrigger className="cursor-pointer text-muted-foreground">{tr("blueprint-plan-technical-details")}</DisclosureTrigger><DisclosureContent>
            <p className="whitespace-pre-wrap break-words">{translateSystemMessage(item.detail)}</p>
          </DisclosureContent></Disclosure>
        </> : <p className="whitespace-pre-wrap break-words">{translateSystemMessage(item.detail)}</p>}
      </div>)}
    </div>}
    <div className="layout-fields grid gap-3">
      <TableChanges title="blueprint-plan-create-tables" names={summary.created} />
      <TableChanges title="blueprint-plan-reuse-tables" names={summary.reused} />
    </div>
    {!!summary.modules.length && <div className="space-y-2">
      <h4 className="text-sm font-medium">{tr("blueprint-plan-enable-modules")}</h4>
      <div className="flex flex-wrap gap-2">{summary.modules.map((module) => <Badge key={module} variant="secondary">{moduleName(module)}</Badge>)}</div>
    </div>}
    {!!summary.configuration.length && <Disclosure className="rounded-md border p-3">
      <DisclosureTrigger className="cursor-pointer font-medium">{tr("blueprint-plan-settings")}</DisclosureTrigger><DisclosureContent>
      <div className="mt-3 space-y-3 text-sm">
        <p className="text-muted-foreground">{tr("blueprint-plan-settings-hint")}</p>
        {blueprint.profile?.accounting_currency && <p>{tr("builder-accounting-currency")}: {blueprint.profile.accounting_currency}</p>}
        {!!blueprint.profile?.enabled_rate_sources?.length && <p>{tr("blueprint-detail-rate-sources")}: {blueprint.profile.enabled_rate_sources.join(", ")}</p>}
        {(blueprint.profile?.foreign_currency_defaults ?? []).map((binding: any, index: number) => <p key={index}>{tr("blueprint-plan-currency-source", { currency: binding.currency, source: binding.source })}</p>)}
        {Array.from(moduleTables, ([module, count]) => <p key={module}>{tr("blueprint-plan-module-settings", { module: moduleName(module), count })}</p>)}
        {!!blueprint.reports?.length && <p>{tr("blueprint-plan-report-drafts", { count: blueprint.reports.length })}</p>}
      </div>
    </DisclosureContent></Disclosure>}
    <p className="text-sm text-muted-foreground">{tr("blueprint-plan-no-rows")}</p>
    <Disclosure className="text-sm">
      <DisclosureTrigger className="cursor-pointer text-muted-foreground">{tr("blueprint-plan-technical", { count: actions.length })}</DisclosureTrigger><DisclosureContent>
      <div className="mt-3 max-h-80 space-y-3 overflow-auto rounded-md bg-muted p-3">
        {actions.map((item, index) => <div key={index}>
          <p className="break-words font-medium">{["create", "reuse", "add", "enable", "conflict"].includes(item.action) ? tr(`blueprint-action-${item.action}`) : item.action}: {item.resource}</p>
          <p className="whitespace-pre-wrap break-words text-muted-foreground">{translateSystemMessage(item.detail)}</p>
        </div>)}
      </div>
    </DisclosureContent></Disclosure>
  </section>;
}
