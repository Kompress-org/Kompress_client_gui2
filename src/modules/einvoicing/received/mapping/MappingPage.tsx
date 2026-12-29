import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { canManage, permitsTable, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { moduleScope } from "@/modules/shared/modules";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { PageHeader } from "@/shared/layout/PageHeader";
import { PageHeaderRow, PageLayout } from "@/shared/layout/PageLayout";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { useWorkspace } from "@/workspace/store";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { showReceived, useInvoiceScope } from "../../EinvoicingPage";
import { invoiceRoute } from "../state";
import { mappingApi, type InvoiceMapping, type MappingTarget } from "./api";
import { MappingEditor } from "./MappingEditor";

export default function MappingPage() {
  useTranslation();
  const page = useInvoiceScope();
  if (!page) return <PageLayout><LoadingStatus label={tr("common-loading")} /></PageLayout>;
  return <MappingScope key={page.scope} {...page} />;
}

function MappingScope({ scope, profile, enabled }: NonNullable<ReturnType<typeof useInvoiceScope>>) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const modules = useModuleConfiguration(moduleScope(profile));
  const permissions = useAuth(state => state.permissions);
  const selected = useWorkspace(state => state.selectedProfile === profile ? "" : state.selectedProfile);
  const year = params.get("year") ?? "", channel = params.get("channel") ?? "", document = params.get("document") ?? "0";
  const target = { profile_name: profile, year, channel, document };
  // Changing the year in the workspace already asks about unsaved changes.
  if (selected !== year) return <Navigate replace to={{ search: new URLSearchParams({ year: selected, channel, document }).toString() }} />;
  async function back() {
    if (!await confirmDiscardUnsavedChanges()) return;
    if (document !== "0") navigate(invoiceRoute({ channel, id: document }));
    else {
      showReceived(scope);
      navigate("/einvoicing");
    }
  }
  return <PageLayout>
    <PageHeaderRow>
      <PageHeader title={[tr("invoice-map-title"), year].filter(Boolean).join(" · ")} />
      <Button variant="outline" size="sm" onClick={back}><ArrowLeft />{tr(document === "0" ? "received-page-back" : "record-origin-back")}</Button>
    </PageHeaderRow>
    {!enabled || moduleUnavailable(modules, "einvoicing") ? <ModuleNotice state={modules} module="einvoicing" unavailable={!enabled} />
      : !permitsTable(permissions, profile, "e_inbox", "read") ? <FeedbackAlert>{tr("postman-no-access")}</FeedbackAlert>
      : !year ? <FeedbackAlert>{tr("invoice-map-year")}</FeedbackAlert>
      : <ReadMapping key={JSON.stringify(target)} target={target} manage={canManage(permissions, STRUCT_TABLE)} />}
  </PageLayout>;
}

function ReadMapping({ target, manage }: { target: MappingTarget; manage: boolean }) {
  const [mapping, setMapping] = useState<InvoiceMapping>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    void mappingApi.read(target).then(result => { if (active) setMapping(result); },
      cause => { if (active) setError(translateError(cause)); });
    return () => { active = false; };
  }, [attempt]);
  if (error) return <ErrorAlert>{error}<RefreshButton onRefresh={() => setAttempt(n => n + 1)} /></ErrorAlert>;
  if (!mapping) return <LoadingStatus label={tr("common-loading")} />;
  return <MappingEditor initial={mapping} target={target} manage={manage} />;
}
