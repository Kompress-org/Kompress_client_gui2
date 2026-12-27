import { useLayoutEffect, useRef, useState } from "react";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { useConnection } from "@/connection_management/store";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { workspaceApi } from "@/workspace/api";
import { invalidateModuleConfiguration } from "@/workspace/useModuleConfiguration";
import type { Preset } from "./api";
import { PresetList } from "./PresetList";
import { ChannelSettings, type Setup } from "./postman/ChannelSettings";

export function DigitalPostmanTab({ presets, blocked, ...setup }: Setup & { presets: Preset[]; blocked: boolean }) {
  const { profile, channels } = setup;
  const [applyingPreset, setApplyingPreset] = useState<string>();
  const [error, setError] = useState("");
  const [session] = useState(() => {
    const { userId, serverId, role } = useAuth.getState();
    return { userId, serverId, role, endpoint: useConnection.getState().endpoint, generation: currentGeneration() };
  });
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function current() {
    const auth = useAuth.getState();
    return mounted.current && !isSwitching() && isCurrentGeneration(session.generation)
      && useConnection.getState().endpoint === session.endpoint && auth.authenticated
      && auth.userId === session.userId && auth.serverId === session.serverId && auth.role === session.role;
  }

  async function applyPreset(preset: Preset) {
    if (!current()) return;
    setApplyingPreset(preset.name);
    setError("");
    try {
      const request = { target_profile_name: profile, blueprint_json: preset.blueprint_json, keep_existing_tables: [] };
      const plan = await workspaceApi.planProfileBlueprintImport(request);
      if (!current()) return;
      if (!plan?.can_import) throw new Error(tr("einvoicing-preset-blocked"));
      await workspaceApi.importProfileBlueprint({ ...request, expected_plan_sha256: plan.plan_sha256 });
      if (current()) invalidateModuleConfiguration();
    } catch (cause) {
      if (current()) setError(translateError(cause));
    } finally { if (mounted.current) setApplyingPreset(undefined); }
  }

  return <div className="grid min-w-0 grid-cols-1 gap-4">
    {error && <ErrorAlert>{error}</ErrorAlert>}
    <PresetList presets={presets} channels={channels} busy={!!applyingPreset} applyingPreset={applyingPreset} onApply={applyPreset} />
    {!blocked && <ChannelSettings {...setup}
      current={() => current() && canManage(useAuth.getState().permissions, STRUCT_TABLE)} />}
  </div>;
}
