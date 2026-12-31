import { Link, useNavigate } from "react-router-dom";
import { translate as tr } from "@/i18n";
import { type useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { switchProfile } from "@/workspace/profile_switch/profileSwitch";
import { moduleLabel } from "./ModuleSettings";
import { RefreshButton } from "@/shared/layout/RefreshButton";

export function moduleUnavailable(state: ReturnType<typeof useModuleConfiguration>, module: string): boolean {
  return state.loading || !!state.error || (!!state.configuration && !state.configuration.effective_modules.includes(module));
}

export function ModuleNotice({ state, module, unavailable = false }: { state: ReturnType<typeof useModuleConfiguration>; module: string; unavailable?: boolean }) {
  const navigate = useNavigate();
  if (!unavailable && !moduleUnavailable(state, module)) return null;
  return <Alert variant={state.error ? "destructive" : "default"}>
    <AlertDescription className="space-y-2 whitespace-pre-wrap">
      <p>{state.error || tr(state.loading ? "msg-loading" : "modules-not-enabled", { module: moduleLabel(module) })}</p>
      {!state.loading && <div className="flex flex-wrap items-center gap-3">
        <RefreshButton loading={state.loading} onRefresh={state.refresh} />
        {state.canInspect && <Link to={state.scope.kind === "defaults" ? "/admin" : "/profile-settings"} state={{ tab: "modules" }}
          onClick={async (event) => {
            if (state.scope.kind !== "profile") return;
            event.preventDefault();
            if (await switchProfile(state.scope.profile_name)) navigate("/profile-settings", { state: { tab: "modules" } });
          }} className="underline">{tr("modules-open-settings")}</Link>}
      </div>}
    </AlertDescription>
  </Alert>;
}
