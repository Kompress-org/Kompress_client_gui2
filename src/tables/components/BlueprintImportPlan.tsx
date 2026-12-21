import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { Fragment, useMemo, type ReactNode } from "react";
import { translate as tr, translateSystemMessage, useTranslation } from "@/i18n";
import { blueprintColumnLabel, blueprintImportSummary, type BlueprintCopySuggestion, type BlueprintImportAction, type BlueprintTableDifferences } from "@/tables/lib/blueprintImportPlan";
import { Button } from "@/shared/ui/button";
import { Badge } from "@/shared/ui/badge";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Card } from "@/shared/ui/card";

function moduleName(id: string) {
  const labels: Record<string, string> = {
    accounting: "modules-accounting", exchange_rates: "modules-exchange-rates", financial_reports_basic: "modules-financial-reports",
    documents_typst: "blueprint-module-typst", documents_text: "blueprint-module-text",
    pricing: "modules-pricing", inventory_valuation: "modules-inventory-valuation", sales: "sales-title", vat: "vat-title", bank: "ui-bank",
  };
  return labels[id] ? tr(labels[id]) : id.replaceAll("_", " ");
}

function TableDifferences({ differences }: { differences: BlueprintTableDifferences }) {
  const parts: Record<number, string> = {
    0: "blueprint-plan-part-other", 1: "blueprint-plan-part-links", 2: "blueprint-plan-part-projections",
    4: "blueprint-plan-part-conversions", 5: "blueprint-plan-part-validations",
    6: "blueprint-plan-part-scripts", 7: "blueprint-plan-part-indexes", 8: "blueprint-plan-part-settings", 9: "blueprint-plan-part-presentation",
    10: "blueprint-plan-part-ledger-postings",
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

export function BlueprintImportPlan({ actions, copySuggestions, blueprint, target, canImport, children, onKeepExisting }: {
  actions: BlueprintImportAction[];
  copySuggestions: BlueprintCopySuggestion[];
  blueprint: any;
  target: string;
  canImport: boolean;
  children: ReactNode;
  onKeepExisting?: (table: { name: string; global: boolean }) => void;
}) {
  useTranslation();
  const summary = useMemo(() => blueprintImportSummary(actions, blueprint, target), [actions, blueprint, target]);
  const moduleTables = new Map<string, number>();
  for (const table of blueprint.module_tables ?? []) moduleTables.set(table.module, (moduleTables.get(table.module) ?? 0) + 1);
  const settings: { label: string; value: string | number }[] = [];
  if (blueprint.profile?.accounting_currency) settings.push({ label: tr("builder-accounting-currency"), value: blueprint.profile.accounting_currency });
  if (blueprint.profile?.enabled_rate_sources?.length) settings.push({ label: tr("blueprint-detail-rate-sources"), value: blueprint.profile.enabled_rate_sources.join(", ") });
  for (const binding of blueprint.profile?.foreign_currency_defaults ?? []) if (binding.currency && binding.source) settings.push({ label: binding.currency, value: binding.source });
  for (const [module, count] of moduleTables) settings.push({ label: moduleName(module), value: tr("blueprint-plan-module-settings", { count }) });
  for (const table of blueprint.module_tables ?? []) settings.push({ label: `${moduleName(table.module)} · ${table.table}`,
    value: Object.entries(table.columns ?? {}).map(([column, settings]: [string, any]) => settings.alias ? `${column} → ${settings.alias}` : column).join(", ") });
  if (blueprint.reports?.length) settings.push({ label: tr("blueprint-plan-report-drafts"), value: blueprint.reports.length });
  return <section aria-label={tr("blueprint-plan-title")} className="space-y-4">
    <div>
      <FeedbackAlert tone={canImport ? "success" : "warning"}>{tr(canImport ? "blueprint-plan-ready" : "blueprint-plan-decisions", { count: summary.conflicts.length })}</FeedbackAlert>
      <p className="text-sm text-muted-foreground">{tr(summary.profile === "create" ? "blueprint-plan-new-profile" : summary.profile === "reuse" ? "blueprint-plan-existing-profile" : "blueprint-plan-target", { profile: target })}</p>
    </div>
    {summary.conflicts.map((item, index) => <Card key={index} className="gap-2 p-3 text-sm">
        <p className="break-words font-medium">{item.resource}</p>
        {item.differences ? <>
          <TableDifferences differences={item.differences} />
          {item.table && onKeepExisting && <Button variant="outline" size="sm" className="mt-2" onClick={() => onKeepExisting(item.table!)}>{tr("blueprint-plan-keep-existing")}</Button>}
          <Disclosure className="mt-2">
            <DisclosureTrigger className="cursor-pointer text-muted-foreground">{tr("blueprint-plan-technical-details")}</DisclosureTrigger><DisclosureContent>
            <p className="whitespace-pre-wrap break-words">{translateSystemMessage(item.detail)}</p>
          </DisclosureContent></Disclosure>
        </> : <p className="whitespace-pre-wrap break-words">{translateSystemMessage(item.detail)}</p>}
    </Card>)}
    {copySuggestions.length > 0 && <Disclosure defaultOpen className="rounded-md border p-2 text-sm">
      <DisclosureTrigger>{tr("blueprint-copy-suggestions", { count: copySuggestions.length })}</DisclosureTrigger>
      <DisclosureContent className="space-y-2 px-3 pb-2">
        <p className="text-muted-foreground">{tr("blueprint-copy-suggestions-hint")}</p>
        <ul className="list-disc space-y-1 pl-5">
          {copySuggestions.map((item) => {
            const target = blueprintColumnLabel(item.table, item.column);
            const source = blueprintColumnLabel(item.source_table, item.source_column);
            return <li key={target} className="break-words">
              <strong>{target}</strong> {tr(item.overridable ? "blueprint-copy-overridable" : "blueprint-copy-strict", { link: item.link_column, source })}
            </li>;
          })}
        </ul>
      </DisclosureContent>
    </Disclosure>}
    {children}
    {!!summary.modules.length && <div className="space-y-2">
      <h4 className="text-sm font-medium">{tr("blueprint-plan-enable-modules")}</h4>
      <div className="flex flex-wrap gap-2">{summary.modules.map((module) => <Badge key={module} variant="secondary">{moduleName(module)}</Badge>)}</div>
    </div>}
    {!!settings.length && <div className="space-y-2">
      <h4 className="text-sm font-medium">{tr("blueprint-plan-settings")}</h4>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {settings.map((item, index) => <Fragment key={index}><dt className="text-muted-foreground">{item.label}</dt><dd className="break-words">{item.value}</dd></Fragment>)}
      </dl>
    </div>}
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
