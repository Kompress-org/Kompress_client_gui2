import { useMemo, useState } from "react";
import { Database, Files } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { selectableDocumentProfiles } from "@/documents/lib/recordDocuments";
import { translate as tr } from "@/i18n";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { addressForNewProfile } from "@/workspace/profile_switch/profileAddress";
import { chooseProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import { useModuleTree } from "@/workspace/useModuleConfiguration";

/** Stands in for documents or templates while no profile is selected or global is, and offers the profiles that can own them. */
export function DocumentProfilePicker({ help }: { help: string }) {
  const selectedProfile = useWorkspace((ws) => ws.selectedProfile);
  const tree = useModuleTree(selectedProfile || "global");
  const location = useLocation();
  const navigate = useNavigate();
  const [switching, setSwitching] = useState(false);
  const profiles = useMemo(() => selectableDocumentProfiles(tree), [tree]);

  async function choose(profile: string) {
    setSwitching(true);
    try {
      if (!await chooseProfile(profile)) return;
      const address = addressForNewProfile(location);
      // Back must not return to the address of the old profile.
      if (address) navigate(address, { replace: true });
    } finally {
      setSwitching(false);
    }
  }

  if (!tree) return <LoadingStatus label={tr("common-loading")} />;
  return (
    <section className="space-y-4 rounded-xl border bg-card p-6 text-center">
      <div className="space-y-1.5">
        <Files className="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
        <h2 className="font-medium">{tr("documents-choose-profile-title")}</h2>
        <p className="text-sm text-muted-foreground">{profiles.length ? help : tr("template-add-no-profile")}</p>
      </div>
      {profiles.length > 0 && (
        <div role="group" aria-label={tr("msg-choose-a-profile")} className="flex flex-wrap justify-center gap-2">
          {profiles.map((profile) => (
            <Button key={profile} variant="outline" className="min-w-0 max-w-full" disabled={switching} title={profile} onClick={() => void choose(profile)}>
              <Database /><span className="truncate">{profile}</span>
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}
