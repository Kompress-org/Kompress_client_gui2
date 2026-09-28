import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { moduleScope } from "@/lib/modules";

export function useSalesAvailability() {
  const profile = useWorkspace(s => s.selectedProfile); const auth = useAuth(); const connection = useConnection();
  const { revision } = useModuleConfiguration(moduleScope(profile));
  const key = JSON.stringify([profile, auth.serverId, auth.userId, auth.authenticated, auth.role, auth.permissions, connection.endpoint, connection.status, revision]);
  const [state, setState] = useState({ key: "", enabled: false, readable: false });
  useEffect(() => {
    let alive = true;
    if (profile && auth.authenticated) void api.salesAvailable(profile).then(v => { if (alive) setState({ key, ...v }); }).catch(() => { if (alive) setState({ key, enabled: false, readable: false }); });
    return () => { alive = false; };
  }, [key]);
  return state.key === key && state.enabled && state.readable;
}
