import { useState } from "react";
import { translate as tr, useTranslation } from "@/i18n";
import { moduleScope } from "@/modules/shared/modules";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { PageHeader } from "@/shared/layout/PageHeader";
import { PageLayout } from "@/shared/layout/PageLayout";
import { Button } from "@/shared/ui/button";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { useWorkspace } from "@/workspace/store";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { ReviewPanel } from "./review/ReviewPanel";
import { SetupPanel } from "./setup/SetupPanel";

export default function ConnectTablesPage() {
  useTranslation();
  const profile = useWorkspace(state => state.selectedProfile);
  const modules = useModuleConfiguration(moduleScope(profile));
  const [setup, setSetup] = useState(false);
  async function switchTab(next: boolean) {
    if (next !== setup && await confirmDiscardUnsavedChanges()) setSetup(next);
  }
  return <PageLayout>
    <PageHeader title={tr("connect-title")} />
    {profile && <ModuleNotice state={modules} module="connect_tables" />}
    {!profile && <p>{tr("modules-choose-profile")}</p>}
    {profile && !moduleUnavailable(modules, "connect_tables") && <>
      <div className="flex gap-2">
        <Button size="sm" variant={setup ? "outline" : "default"} aria-pressed={!setup} onClick={() => switchTab(false)}>{tr("connect-review-tab")}</Button>
        <Button size="sm" variant={setup ? "default" : "outline"} aria-pressed={setup} onClick={() => switchTab(true)}>{tr("connect-setup-tab")}</Button>
      </div>
      {setup ? <SetupPanel key={profile} profile={profile} /> : <ReviewPanel key={profile} profile={profile} />}
    </>}
  </PageLayout>;
}
