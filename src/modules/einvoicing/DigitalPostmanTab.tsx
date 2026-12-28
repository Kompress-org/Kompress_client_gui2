import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { canManage, STRUCT_TABLE, STRUCT_VALIDATION } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { useConnection } from "@/connection_management/store";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { workspaceApi } from "@/workspace/api";
import { invalidateModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { installed, type SetupPreset } from "./presets";
import { ChannelSettings, type Setup } from "./postman/ChannelSettings";

export function DigitalPostmanTab({ saved, ...setup }: Setup & { saved: () => Promise<void> }) {
  const permissions = useAuth(state => state.permissions);
  const applied = useRef(new Set<string>());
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
      && auth.userId === session.userId && auth.serverId === session.serverId && auth.role === session.role
      && canManage(auth.permissions, STRUCT_TABLE);
  }

  async function prepare(preset: SetupPreset, progress: (label: string) => void, valid: () => boolean) {
    if (installed(preset, setup.channels) || applied.current.has(preset.name)) return;
    progress(tr("postman-preparing"));
    const request = { target_profile_name: setup.profile, blueprint_json: preset.blueprint, keep_existing_tables: [] };
    const plan = await workspaceApi.planProfileBlueprintImport(request);
    if (!valid()) return;
    if (!plan?.can_import) throw new Error(tr("einvoicing-preset-blocked"));
    progress(tr("postman-installing"));
    await workspaceApi.importProfileBlueprint({ ...request, expected_plan_sha256: plan.plan_sha256 });
    // Refreshing the workspace unmounts the form. Wait until the key is safely saved.
    applied.current.add(preset.name);
  }

  return <div className="grid min-w-0 grid-cols-1 gap-4">
    <ChannelSettings {...setup} current={current} prepare={prepare} saved={async () => {
      if (applied.current.size) invalidateModuleConfiguration();
      else await saved();
    }} advanced={canManage(permissions, STRUCT_VALIDATION) &&
      <Button asChild size="sm" variant="outline" className="justify-self-start">
        <Link to="/admin" state={{ tab: "invoice-validation" }}>{tr("validator-title")}</Link>
      </Button>
    } />
  </div>;
}
