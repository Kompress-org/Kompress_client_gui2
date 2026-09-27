import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { moduleScope, PRICING_MODULE } from "@/lib/modules";
import type { PricingSetup, PricingTable } from "@/lib/pricing";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { PageLayout, PageHeaderRow } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { RefreshButton } from "@/components/layout/RefreshButton";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const configurationLabels: Record<string, string> = {
  price_lists: "pricing-lists", pricing_sources: "pricing-sources",
  pricing_policies: "pricing-policies", pricing_bindings: "pricing-bindings",
};

export default function PricingPage() {
  const ws = useWorkspace();
  const auth = useAuth();
  const connection = useConnection();
  const navigate = useNavigate();
  useTranslation();
  const profile = ws.selectedProfile;
  const modules = useModuleConfiguration(moduleScope(profile));
  const blocked = moduleUnavailable(modules, PRICING_MODULE);
  const context = JSON.stringify([profile, auth.serverId, auth.userId, connection.endpoint, connection.status, modules.revision, blocked]);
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
    setState({ context, setup: null, error: "", loading: true });
    try {
      const setup = await api.getPricingSetup(profile);
      if (relevant()) setState({ context, setup, error: "", loading: false });
    } catch (error) {
      if (relevant()) setState({ context, setup: null, error: translateError(error), loading: false });
    }
  }

  useEffect(() => {
    void load();
    return () => { sequence.current += 1; };
  }, [context]);

  async function open(table: PricingTable) {
    const requestedContext = context;
    if (!await confirmDiscardUnsavedChanges() || currentContext.current !== requestedContext) return;
    if (useWorkspace.getState().openRecordBuffer(table.profile_name, table.table_name)) navigate("/record?view=grid");
  }

  const lists = setup?.configuration_tables.find((table) => table.table_name === "price_lists");
  const advanced = setup?.configuration_tables.filter((table) => table.table_name !== "price_lists") ?? [];
  return <PageLayout>
    <PageHeaderRow>
      <PageHeader title={tr("nav-pricing")} description={tr("pricing-description")} />
      <RefreshButton label={tr("msg-refresh")} loading={loading} disabled={!profile || blocked} onRefresh={load} />
    </PageHeaderRow>
    {!profile && <Alert><AlertDescription>{tr("modules-choose-profile")}</AlertDescription></Alert>}
    {profile && <ModuleNotice state={modules} module={PRICING_MODULE} />}
    {current && state.error && <ErrorAlert>{state.error}</ErrorAlert>}
    {loading && <p role="status">{tr("msg-loading")}</p>}
    {setup && !setup.enabled && !blocked && <Alert><AlertDescription>{tr("modules-not-enabled", { module: tr("modules-pricing") })}</AlertDescription></Alert>}
    {setup?.enabled && <>
      {lists && <Button variant="outline" onClick={() => void open(lists)}>{tr("pricing-open-lists")}</Button>}
      <p className="text-sm text-muted-foreground">{tr("pricing-publishing-help")}</p>
      {!!setup.sources.length && <Table>
        <TableHeader><TableRow><TableHead>{tr("pricing-source")}</TableHead><TableHead>{tr("pricing-entries")}</TableHead><TableHead>{tr("pricing-assignments")}</TableHead></TableRow></TableHeader>
        <TableBody>{setup.sources.map((source) => <TableRow key={source.id}>
          <TableCell>{source.name}</TableCell>
          <TableCell>{source.entries && <Button variant="link" onClick={() => void open(source.entries!)}>{source.entries.table_name}</Button>}</TableCell>
          <TableCell>{source.assignments && <Button variant="link" onClick={() => void open(source.assignments!)}>{source.assignments.table_name}</Button>}</TableCell>
        </TableRow>)}</TableBody>
      </Table>}
      {!setup.sources.length && <Alert><AlertDescription>{tr(advanced.length ? "pricing-empty-setup" : "pricing-no-visible-setup")}</AlertDescription></Alert>}
      {!!advanced.length && <details className="rounded-md border p-4">
        <summary className="cursor-pointer font-medium">{tr("pricing-admin-setup")}</summary>
        <p className="my-3 text-sm text-muted-foreground">{tr("pricing-admin-help")}</p>
        <div className="flex flex-wrap gap-2">{advanced.map((table) => <Button key={table.id} variant="outline" onClick={() => void open(table)}>
          {configurationLabels[table.table_name] ? tr(configurationLabels[table.table_name]) : table.table_name}
        </Button>)}</div>
      </details>}
    </>}
  </PageLayout>;
}
