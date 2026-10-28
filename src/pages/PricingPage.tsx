import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { moduleScope, PRICING_MODULE } from "@/lib/modules";
import type { CreatedPricingTables, PricingSetup, PricingTable } from "@/lib/pricing";
import { usePricingCatalog } from "@/hooks/usePricingCatalog";
import { canManage, STRUCT_TABLE } from "@/lib/authz";
import { catalogReferenceChoices } from "@/lib/forms/catalogReferences";
import { pricingSourceCarry } from "@/lib/pricing";
import { CatalogReferenceInput } from "@/components/records/CatalogReferenceInput";
import { Input } from "@/components/ui/input";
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
  price_lists: "pricing-lists", sources: "pricing-sources",
  price_rules: "pricing-policies", price_links: "pricing-bindings",
};

const helpLabels: Record<string, string> = {
  sources: "pricing-sources-help", price_rules: "pricing-policies-help", price_links: "pricing-bindings-help",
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
      const setup = await api.getPricingSetup(profile);
      if (relevant()) setState({ context, setup, error: "", loading: false });
    } catch (error) {
      if (relevant()) setState((previous) => ({ context, setup: previous.context === context ? previous.setup : null, error: translateError(error), loading: false }));
    }
  }

  useEffect(() => {
    void load();
    return () => { sequence.current += 1; };
  }, [context]);

  async function open(table: PricingTable, created?: CreatedPricingTables) {
    const requestedContext = context;
    if (!await confirmDiscardUnsavedChanges() || currentContext.current !== requestedContext) return;
    if (useWorkspace.getState().openRecordBuffer(table.profile_name, table.table_name, !!created, created ? pricingSourceCarry(created.source_values) : undefined)) navigate(created ? "/record" : "/record?view=grid");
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
          <TableCell>{source.entries && <Button variant="outline" onClick={() => void open(source.entries!)}>{tr("pricing-edit-prices")}</Button>}</TableCell>
          <TableCell>{source.assignments && <Button variant="outline" onClick={() => void open(source.assignments!)}>{tr("pricing-edit-assignments")}</Button>}</TableCell>
        </TableRow>)}</TableBody>
      </Table>}
      {!setup.sources.length && <Alert><AlertDescription>{tr(canCreate ? "pricing-first-run" : advanced.length ? "pricing-empty-setup" : "pricing-no-visible-setup")}</AlertDescription></Alert>}
      {canCreate && <details className="rounded-md border p-4" open={!setup.sources.length ? true : undefined}>
        <summary className="cursor-pointer font-medium">{tr(setup.sources.length ? "pricing-add-table" : "pricing-create-tables")}</summary>
        <CreatePriceTables key={context} profile={profile} isCurrent={() => currentContext.current === context} sources={advanced.find((table) => table.table_name === "sources")} onCreated={load} open={open} />
      </details>}
      {!!advanced.length && <details className="rounded-md border p-4">
        <summary className="cursor-pointer font-medium">{tr("pricing-advanced")}</summary>
        <p className="my-3 text-sm text-muted-foreground">{tr("pricing-admin-help")}</p>
        <div className="grid gap-3">{advanced.map((table) => <div key={table.id} className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={() => void open(table)}>{configurationLabels[table.table_name] ? tr(configurationLabels[table.table_name]) : table.table_name}</Button>
          {helpLabels[table.table_name] && <span className="text-sm text-muted-foreground">{tr(helpLabels[table.table_name])}</span>}
        </div>)}</div>
      </details>}
    </>}
  </PageLayout>;
}

function CreatePriceTables({ profile, sources, onCreated, open, isCurrent }: {
  profile: string; sources?: PricingTable; isCurrent: () => boolean; onCreated: () => Promise<void>;
  open: (table: PricingTable, created?: CreatedPricingTables) => Promise<void>;
}) {
  const catalog = usePricingCatalog(profile, true);
  const choices = catalogReferenceChoices(catalog.tables, "table");
  const [entry, setEntry] = useState("price_entries");
  const [item, setItem] = useState("");
  const [customer, setCustomer] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [assignment, setAssignment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<CreatedPricingTables | null>(null);
  const sequence = useRef(0);
  useEffect(() => () => { sequence.current += 1; }, []);

  async function create() {
    if (busy || !entry.trim() || !item || !currency.trim()) return;
    const request = ++sequence.current;
    const relevant = () => isCurrent() && sequence.current === request;
    setBusy(true);
    setError("");
    try {
      const result = await api.createPricingTables({ profile_name: profile, entry_table_name: entry.trim(), item_table_id: item,
        customer_table_id: customer || null, currency: currency.trim(), assignment_table_name: assignment.trim() || null });
      if (!relevant()) return;
      setCreated(result);
      catalog.refresh();
      await onCreated();
    } catch (error) {
      if (relevant()) setError(translateError(error));
    } finally {
      if (relevant()) setBusy(false);
    }
  }

  return <div className="mt-4 space-y-3">
    <h3 className="font-medium">{tr("pricing-create-tables")}</h3>
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void create(); }}>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">{tr("pricing-entry-table-name")}<Input value={entry} onChange={(event) => setEntry(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">{tr("pricing-item-table")}<CatalogReferenceInput value={item} choices={choices} onChange={setItem} label={tr("pricing-item-table")} loading={catalog.loading} error={catalog.error} onRefresh={catalog.refresh} disabled={busy} /></label>
        <label className="grid gap-1 text-sm">{tr("pricing-customer-table")}<CatalogReferenceInput value={customer} choices={choices} onChange={setCustomer} label={tr("pricing-customer-table")} loading={catalog.loading} error={catalog.error} onRefresh={catalog.refresh} disabled={busy} /></label>
        <label className="grid gap-1 text-sm">{tr("pricing-currency")}<Input value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} placeholder="EUR" /></label>
        <label className="grid gap-1 text-sm">{tr("pricing-assignment-table-name")}<Input value={assignment} onChange={(event) => setAssignment(event.target.value)} /></label>
      </fieldset>
      <p className="text-sm text-muted-foreground">{tr("pricing-assignment-help")}</p>
      <Button type="submit" disabled={busy || !entry.trim() || !item || !currency.trim()}>{tr(busy ? "msg-loading" : "pricing-create-tables")}</Button>
    </form>
    {catalog.error && <ErrorAlert>{catalog.error}</ErrorAlert>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {created && <div className="space-y-3" role="status">
      <p>{tr("pricing-tables-created")}</p>
      <div className="flex flex-wrap gap-2">{created.tables.map((table) => <Button key={table.id} variant="outline" onClick={() => void open(table)}>{table.table_name}</Button>)}</div>
      <p className="text-sm text-muted-foreground">{tr("pricing-source-values-help")}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">{Object.entries(created.source_values).map(([key, value]) => <div key={key} className="contents"><dt>{key}</dt><dd className="select-text font-mono">{value}</dd></div>)}</dl>
      {sources && <Button variant="outline" onClick={() => void open(sources, created)}>{tr("pricing-prefill-source")}</Button>}
    </div>}
  </div>;
}
