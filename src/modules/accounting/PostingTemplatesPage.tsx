import { useEffect } from "react";
import { translate as tr } from "@/i18n";
import { PostingTemplatesAdmin } from "@/modules/accounting/components/PostingTemplatesAdmin";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { PageHeader } from "@/shared/layout/PageHeader";
import { PageLayout } from "@/shared/layout/PageLayout";
import { useModuleConfiguration, useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { POSTING_TEMPLATES_MODULE, moduleScope } from "@/modules/shared/modules";
import { workspaceSharedProfile } from "@/workspace/workspaceCache";
import { useWorkspace } from "@/workspace/store";

export default function PostingTemplatesPage() {
  const profile = useWorkspace((state) => state.selectedProfile);
  const session = useWorkspaceSession();
  const sharedProfile = workspaceSharedProfile(useWorkspaceResource(session?.profileTree));
  const modules = useModuleConfiguration(moduleScope(profile));
  const moduleBlocked = moduleUnavailable(modules, POSTING_TEMPLATES_MODULE);

  useEffect(() => {
    void session?.profileTree.fetch().catch(() => {});
  }, [session]);

  return <PageLayout>
    <PageHeader title={tr("posting-templates-admin-title")} />
    {(!profile || profile === sharedProfile) ? (
      <p className="text-sm text-muted-foreground">{tr("posting-templates-admin-pick-profile")}</p>
    ) : (
      <>
        <ModuleNotice state={modules} module={POSTING_TEMPLATES_MODULE} />
        {!moduleBlocked && <PostingTemplatesAdmin key={profile} profile={profile} />}
      </>
    )}
  </PageLayout>;
}
