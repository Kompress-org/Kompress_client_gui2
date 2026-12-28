import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { salesApi } from "@/modules/sales/api";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { moduleScope } from "@/modules/shared/modules";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { PageLayout } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { type Setup, DocumentKind, businessSetupIssues, businessSetupWarnings } from "./contracts";

export default function SalesPage() {
  const profile = useWorkspace(s => s.selectedProfile); const auth = useAuth(); const connection = useConnection();
  return <SalesScope key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role, auth.permissions, connection.endpoint])} profile={profile} />;
}
function SalesScope({ profile }: { profile: string }) {
  useTranslation(); const navigate = useNavigate();
  const modules = useModuleConfiguration(moduleScope(profile)); const blocked = moduleUnavailable(modules, "sales");
  const [setup, setSetup] = useState<Setup | null>(null); const [error, setError] = useState("");
  const alive = useRef(true); const sequence = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; sequence.current++; }; }, []);
  async function load() {
    const request = ++sequence.current;
    if (!profile || blocked) { setSetup(null); return; }
    try { const value = await salesApi.salesSetup(profile); if (alive.current && request === sequence.current) { setSetup(value); setError(""); } }
    catch (error) { if (alive.current && request === sequence.current) setError(translateError(error)); }
  }
  useEffect(() => { void load(); return () => { sequence.current++; }; }, [profile, blocked, modules.revision]);
  async function open(name: string) {
    if (!await confirmDiscardUnsavedChanges() || !alive.current) return;
    if (useWorkspace.getState().openRecordBuffer(profile, name)) navigate("/record?view=grid");
  }
  return <PageLayout>
    <PageHeader title={tr("sales-title")} hint={["sales-description", setup?.enabled && !blocked && "sales-workflow-help"]} />
    {profile && <ModuleNotice state={modules} module="sales" />}
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {setup?.enabled && !blocked && <>
      <div className="space-y-3">{setup.bindings.map(binding => {
        const table = setup.tables.find(table => table.id === binding.table_id);
        return <div key={binding.table_id} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          <span>{tr(binding.kind === DocumentKind.Quote ? "sales-quotes" : "sales-orders")}</span>
          <Button variant="link" className="max-sm:h-auto max-sm:whitespace-normal max-sm:break-all max-sm:text-left" onClick={() => table && void open(table.name)}>{table?.name}</Button>
          {table && businessSetupIssues(binding, table).map(issue => <span key={issue} className="text-sm text-destructive-text">{tr(issue)}</span>)}
          {table && businessSetupWarnings(binding, table).map(warning => <FeedbackAlert key={warning} tone="warning">{tr(warning)}</FeedbackAlert>)}
        </div>;
      })}</div>
      {!setup.bindings.length && <p>{tr("sales-empty")}</p>}
      {!!setup.configuration_tables.length && <div className="space-y-3 rounded-md border p-4 max-sm:p-3">
        <div className="flex flex-wrap gap-2">
          {setup.configuration_tables.map(name => <Button key={name} variant="outline" className="max-sm:h-auto max-sm:whitespace-normal max-sm:text-left" onClick={() => void open(name)}>{tr(name === "sales_rules" ? "sales-open-workflows" : "sales-open-line-links")}{(name === "sales_rules" || setup.configuration_tables.length === 1) && <Hint id={["sales-setup-help", "sales-business-setup-help"]} />}</Button>)}
          <RefreshButton onRefresh={load} />
        </div>
      </div>}
    </>}
  </PageLayout>;
}
