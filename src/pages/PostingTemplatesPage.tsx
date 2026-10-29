import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { translate as tr } from "@/i18n";
import { PostingTemplatesAdmin } from "@/components/accounting/PostingTemplatesAdmin";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageLayout } from "@/components/layout/PageLayout";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { POSTING_TEMPLATES_MODULE, moduleScope } from "@/lib/modules";
import { useWorkspace } from "@/stores/app";

export default function PostingTemplatesPage() {
  const profile = useWorkspace((state) => state.selectedProfile);
  const [sharedProfile, setSharedProfile] = useState("");
  const modules = useModuleConfiguration(moduleScope(profile));
  const moduleBlocked = moduleUnavailable(modules, POSTING_TEMPLATES_MODULE);

  useEffect(() => {
    let cancelled = false;
    void api.getProfileTree().then((tree: any) => {
      if (!cancelled) setSharedProfile(String(tree.shared_profile_name ?? tree.sharedProfileName ?? ""));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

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
