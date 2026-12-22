import { prefetchProfileMetadata } from "@/records/lib/recordPrefetch";
import { useLocation, useNavigate } from "react-router-dom";
import { useCallback, useEffect } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { returnFocusToKeymap } from "@/shared/keybindings/keybindings";
import { translateError, useTranslation } from "@/i18n";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { workspaceSharedProfile } from "@/workspace/workspaceCache";
import { useWorkspace } from "@/workspace/store";

export function ProfileSelector({ fullWidth = false }: { fullWidth?: boolean } = {}) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const profiles = useWorkspace((state) => state.profiles);
  const selectedProfile = useWorkspace((state) => state.selectedProfile);
  const session = useWorkspaceSession();
  const tree = useWorkspaceResource(session?.profileTree);
  const sharedProfile = workspaceSharedProfile(tree);

  const loadProfiles = useCallback(async (force = false) => {
    if (!session) return;
    try {
      await session.profileTree.fetch({ force });
    } catch (cause) {
      if (session.isCurrent() && !session.profileTree.get()) toast.error(translateError(cause));
    }
  }, [session]);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  const options = session ? [...new Set([sharedProfile, ...profiles, selectedProfile].filter(Boolean))] : [];

  return (
    <Select
      value={selectedProfile}
      onOpenChange={(open) => { if (open) void loadProfiles(true); }}
      onValueChange={async (profile) => {
        if (profile === selectedProfile || !await confirmDiscardUnsavedChanges() || !session?.isCurrent()) return;
        const workspace = useWorkspace.getState();
        workspace.setSelectedProfile(profile);
        workspace.setSelectedTable("", "");
        if (location.pathname === "/accounting") navigate("/accounting");
        if (location.pathname === "/analytics") navigate("/analytics");
        if (["/documents", "/einvoicing"].includes(location.pathname) && new URLSearchParams(location.search).has("profile")) navigate(location.pathname);
      }}
    >
      <SelectTrigger
        size="sm"
        className={fullWidth
          ? "w-full min-w-0 max-w-none [&_[data-slot=select-value]]:truncate"
          : "w-max min-w-0 max-w-[min(16rem,20vw)] shrink max-sm:w-auto max-sm:max-w-none max-sm:flex-1 [&_[data-slot=select-value]]:truncate"}
        aria-label={t("analytics-profile")}
        title={selectedProfile || t("gui-choose-profile")}
      >
        <SelectValue placeholder={t("gui-choose-profile")} />
      </SelectTrigger>
      <SelectContent position="popper" align="end" className="max-w-[calc(100vw-2rem)]" onCloseAutoFocus={returnFocusToKeymap}>
        {options.map((profile) => (
          <SelectItem
            key={profile}
            value={profile}
            onPointerMove={() => prefetchProfileMetadata(session, profile)}
            onFocus={() => prefetchProfileMetadata(session, profile)}
          >
            {profile === sharedProfile ? t("admin-global-label") : profile}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
