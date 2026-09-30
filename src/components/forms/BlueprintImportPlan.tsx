import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/components/layout/Disclosure";
import { useMemo } from "react";
import { translate as tr, translateSystemMessage, useTranslation } from "@/i18n";
import { blueprintImportSummary, type BlueprintImportAction } from "@/lib/blueprintImportPlan";
import { Badge } from "@/components/ui/badge";

function moduleName(id: string) {
  const labels: Record<string, string> = {
    accounting: "modules-accounting", exchange_rates: "modules-exchange-rates", financial_reports_basic: "modules-financial-reports",
    documents_typst: "blueprint-module-typst", documents_text: "blueprint-module-text",
    pricing: "modules-pricing", inventory_valuation: "modules-inventory-valuation", sales: "sales-title", bank: "ui-bank",
  };
  return labels[id] ? tr(labels[id]) : id.replaceAll("_", " ");
}

function TableChanges({ title, names }: { title: string; names: string[] }) {
  if (!names.length) return null;
  return <Disclosure className="rounded-md border p-3">
    <DisclosureTrigger className="cursor-pointer font-medium">{tr(title, { count: names.length })}</DisclosureTrigger><DisclosureContent>
    <ul className="mt-3 max-h-60 space-y-1 overflow-auto text-sm">{names.map((name) => <li key={name} className="break-words">{name}</li>)}</ul>
  </DisclosureContent></Disclosure>;
}

export function BlueprintImportPlan({ actions, blueprint, target, canImport }: {
  actions: BlueprintImportAction[];
  blueprint: any;
  target: string;
  canImport: boolean;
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
        <p className="whitespace-pre-wrap break-words">{translateSystemMessage(item.detail)}</p>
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
