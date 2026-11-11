import { useLocation, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/api/tauri";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { returnFocusToKeymap } from "@/lib/keybindings";
import { translateError, useTranslation } from "@/i18n";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { useWorkspace } from "@/stores/app";

export function ProfileSelector() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const profiles = useWorkspace((state) => state.profiles);
  const selectedProfile = useWorkspace((state) => state.selectedProfile);
  const [sharedProfile, setSharedProfile] = useState("");
  const request = useRef(0);

  const loadProfiles = useCallback(async () => {
    const current = ++request.current;
    try {
      const tree = await api.getProfileTree();
      if (current !== request.current) return;
      const available: string[] = (tree.profiles ?? []).map((profile: { name: string }) => String(profile.name)).filter(Boolean);
      const shared = String(tree.shared_profile_name ?? tree.sharedProfileName ?? "");
      setSharedProfile(shared);
      const workspace = useWorkspace.getState();
      workspace.setProfiles(available);
      if (!workspace.selectedProfile) workspace.setSelectedProfile(available[0] ?? shared);
    } catch (cause) {
      if (current === request.current) toast.error(translateError(cause));
    }
  }, []);

  useEffect(() => {
    void loadProfiles();
    return () => { request.current += 1; };
  }, [loadProfiles]);

  const options = [...new Set([sharedProfile, ...profiles, selectedProfile].filter(Boolean))];

  return (
    <Select
      value={selectedProfile}
      onOpenChange={(open) => { if (open) void loadProfiles(); }}
      onValueChange={async (profile) => {
        if (profile === selectedProfile || !await confirmDiscardUnsavedChanges()) return;
        const workspace = useWorkspace.getState();
        workspace.setSelectedProfile(profile);
        workspace.setSelectedTable("", "");
        if (location.pathname === "/accounting") navigate("/accounting");
        if (location.pathname === "/analytics") navigate("/analytics");
      }}
    >
      <SelectTrigger
        size="sm"
        className="w-max min-w-0 max-w-[min(16rem,20vw)] shrink [&_[data-slot=select-value]]:truncate"
        aria-label={t("analytics-profile")}
        title={selectedProfile || t("gui-choose-profile")}
      >
        <SelectValue placeholder={t("gui-choose-profile")} />
      </SelectTrigger>
      <SelectContent position="popper" align="end" className="max-w-[calc(100vw-2rem)]" onCloseAutoFocus={returnFocusToKeymap}>
        {options.map((profile) => (
          <SelectItem key={profile} value={profile}>
            {profile === sharedProfile ? t("admin-global-label") : profile}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
