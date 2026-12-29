import { useState } from "react";
import { useLocation } from "react-router-dom";
import { ArrowLeftRight, FileText, Settings2 } from "lucide-react";
import { translate as tr, useTranslation } from "@/i18n";
import { moduleScope } from "@/modules/shared/modules";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { PageHeader } from "@/shared/layout/PageHeader";
import { PageHeaderRow, PageLayout } from "@/shared/layout/PageLayout";
import { Tabs, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { useWorkspace } from "@/workspace/store";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { ReviewPanel } from "./review/ReviewPanel";
import { SetupPanel } from "./setup/SetupPanel";

export default function ConnectTablesPage() {
  useTranslation();
  const profile = useWorkspace(state => state.selectedProfile);
  const modules = useModuleConfiguration(moduleScope(profile));
  // Another page can lead straight to the setup.
  const opened: { tab?: string } | null = useLocation().state;
  const [setup, setSetup] = useState(opened?.tab === "setup");
  async function switchTab(next: boolean) {
    if (next !== setup && await confirmDiscardUnsavedChanges()) setSetup(next);
  }
  return <PageLayout>
    <PageHeaderRow>
      <PageHeader title={tr("connect-title")} icon={<ArrowLeftRight />} />
      {profile && !moduleUnavailable(modules, "connect_tables") && <Tabs value={setup ? "setup" : "review"}
        onValueChange={value => switchTab(value === "setup")}>
        <TabsList aria-label={tr("connect-title")} className="max-w-full flex-wrap group-data-[orientation=horizontal]/tabs:h-auto">
          <TabsTrigger value="review"><FileText />{tr("connect-review-tab")}</TabsTrigger>
          <TabsTrigger value="setup"><Settings2 />{tr("connect-setup-tab")}</TabsTrigger>
        </TabsList>
      </Tabs>}
    </PageHeaderRow>
    {profile && <ModuleNotice state={modules} module="connect_tables" />}
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {profile && !moduleUnavailable(modules, "connect_tables") && (setup
      ? <SetupPanel key={profile} profile={profile} />
      : <ReviewPanel key={profile} profile={profile} onSetup={() => switchTab(true)} />)}
  </PageLayout>;
}
