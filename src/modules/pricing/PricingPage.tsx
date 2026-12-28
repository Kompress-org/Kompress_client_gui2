import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { pricingApi } from "@/modules/pricing/api";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { moduleScope, PRICING_MODULE } from "@/modules/shared/modules";
import type { PricingBinding, PricingSetup, PricingTable } from "@/modules/pricing/lib/pricing";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { PricingCard } from "@/modules/pricing/components/PricingCard";
import { PricingSetupDialog } from "@/modules/pricing/components/PricingSetupDialog";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";

const configurationLabels: Record<string, string> = {
  price_lists: "pricing-lists", sources: "pricing-sources", price_links: "pricing-bindings",
};

/** The module's own tables and the price tables it created can never be a sales table. */
function priceTables(setup: PricingSetup): PricingTable[] {
  return [...setup.configuration_tables, ...setup.sources.flatMap((source) => [source.entries, source.assignments].filter((table): table is PricingTable => !!table))];
}

function cardSource(setup: PricingSetup, binding: PricingBinding) {
  return setup.sources.find((source) => source.name === binding.name) ?? (setup.sources.length === 1 ? setup.sources[0] : null);
}

export default function PricingPage() {
  const ws = useWorkspace();
  const auth = useAuth();
  const connection = useConnection();
  const navigate = useNavigate();
  useTranslation();
  const profile = ws.selectedProfile;
  const modules = useModuleConfiguration(moduleScope(profile));
  const blocked = moduleUnavailable(modules, PRICING_MODULE);
  const canCreate = canManage(auth.permissions, STRUCT_TABLE);
  const context = JSON.stringify([canCreate, profile, auth.serverId, auth.userId, connection.endpoint, connection.status, modules.revision, blocked]);
  const currentContext = useRef(context);
  currentContext.current = context;
  const sequence = useRef(0);
  const [state, setState] = useState<{ context: string; setup: PricingSetup | null; error: string; loading: boolean }>({
    context: "", setup: null, error: "", loading: false,
  });
  const current = state.context === context;
  const setup = current ? state.setup : null;
  const loading = !blocked && !!profile && (!current || state.loading);

  async function load() {
    if (!profile || blocked) return;
    const request = ++sequence.current;
    const relevant = () => currentContext.current === context && sequence.current === request;
    setState((previous) => ({ context, setup: previous.context === context ? previous.setup : null, error: "", loading: true }));
    try {
      const setup = await pricingApi.getPricingSetup(profile);
      if (relevant()) setState({ context, setup, error: "", loading: false });
    } catch (error) {
      if (relevant()) setState((previous) => ({ context, setup: previous.context === context ? previous.setup : null, error: translateError(error), loading: false }));
    }
  }

  useEffect(() => {
    void load();
    return () => { sequence.current += 1; };
  }, [context]);

  async function open(table: PricingTable) {
    const requestedContext = context;
    if (!await confirmDiscardUnsavedChanges() || currentContext.current !== requestedContext) return;
    if (useWorkspace.getState().openRecordBuffer(table.profile_name, table.table_name, false)) navigate("/record?view=grid");
  }

  const advanced = setup?.configuration_tables.filter((table) => table.table_name !== "price_rules") ?? [];
  return <PageLayout>
    <PageHeaderRow>
      <PageHeader title={tr("nav-pricing")} hint="pricing-description" />
      <RefreshButton label={tr("msg-refresh")} loading={loading} disabled={!profile || blocked} onRefresh={load} />
    </PageHeaderRow>
    {!profile && <Alert><AlertDescription>{tr("modules-choose-profile")}</AlertDescription></Alert>}
    {profile && <ModuleNotice state={modules} module={PRICING_MODULE} />}
    {current && state.error && <ErrorAlert>{state.error}</ErrorAlert>}
    {loading && !setup && <p role="status">{tr("msg-loading")}</p>}
    {setup && !setup.enabled && !blocked && <Alert><AlertDescription>{tr("modules-not-enabled", { module: tr("modules-pricing") })}</AlertDescription></Alert>}
    {setup?.enabled && <>
      {setup.bindings.map((binding) => <PricingCard key={`${binding.id}:${binding.revision}`} profile={profile} binding={binding}
        source={cardSource(setup, binding)}
        canEdit={canCreate} onOpen={(table) => void open(table)} onSaved={() => void load()} />)}
      {setup.sources.filter((source) => !setup.bindings.some((binding) => cardSource(setup, binding)?.id === source.id)).map((source) => <section key={source.id} className="space-y-2 rounded-lg border p-4">
        <h2 className="text-lg font-semibold">{source.name}</h2>
        <p className="text-sm text-muted-foreground">{tr("pricing-unconnected-help")}</p>
        {source.entries && <Button variant="outline" onClick={() => void open(source.entries!)}>{tr("pricing-edit-prices")}</Button>}
      </section>)}
      {!setup.sources.length && <Alert><AlertDescription>{tr(canCreate ? "pricing-first-run" : advanced.length ? "pricing-empty-setup" : "pricing-no-visible-setup")}</AlertDescription></Alert>}
      {canCreate && <div><PricingSetupDialog key={context} profile={profile} exclude={priceTables(setup)} label={tr(setup.sources.length ? "pricing-add-table" : "pricing-create-tables")}
        onDone={(entries) => { void load(); void open(entries); }} /></div>}
      {!!advanced.length && <details className="rounded-md border p-4">
        <summary className="cursor-pointer font-medium">{tr("pricing-advanced")}<Hint id="pricing-admin-help" /></summary>
        <div className="grid gap-3">{advanced.map((table) => <div key={table.id} className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={() => void open(table)}>{configurationLabels[table.table_name] ? tr(configurationLabels[table.table_name]) : table.table_name}</Button>
          {(table.table_name === "sources" || table.table_name === "price_links") && <Hint id={table.table_name === "sources" ? "pricing-sources-help" : "pricing-bindings-help"} />}
        </div>)}</div>
      </details>}
    </>}
  </PageLayout>;
}
