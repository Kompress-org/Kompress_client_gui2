import { useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { useConnection } from "@/connection_management/store";
import { translate as tr } from "@/i18n";
import { workspaceApi } from "@/workspace/api";
import { tableState } from "./presets";

export async function planInvoiceTables(profile: string, blueprint: string) {
  const request = { target_profile_name: profile, blueprint_json: blueprint, keep_existing_tables: [] };
  const plan = await workspaceApi.planProfileBlueprintImport(request);
  return { state: tableState(plan), request, hash: plan.plan_sha256 };
}

/** A setup takes about a minute and goes on when the page is refreshed or left. It must not be offered again meanwhile. */
const useRunning = create<{ scope: string; label: string }>(() => ({ scope: "", label: "" }));

export function useInvoiceSetup(profile: string) {
  const [session] = useState(() => {
    const { userId, serverId, role } = useAuth.getState();
    return { userId, serverId, role, endpoint: useConnection.getState().endpoint, generation: currentGeneration() };
  });
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  /** The same server and user as at the start, also when the page was left. */
  function same() {
    const auth = useAuth.getState();
    return !isSwitching() && isCurrentGeneration(session.generation)
      && useConnection.getState().endpoint === session.endpoint && auth.authenticated
      && auth.userId === session.userId && auth.serverId === session.serverId && auth.role === session.role
      && canManage(auth.permissions, STRUCT_TABLE);
  }
  const current = () => mounted.current && same();

  const scope = JSON.stringify([session, profile]);
  const running = useRunning(state => state.scope === scope ? state.label : "");
  async function prepare(blueprint: string, progress: (label: string) => void, valid: () => boolean) {
    if (!valid()) return;
    if (useRunning.getState().scope === scope) throw new Error(tr("blueprint-review-busy"));
    const tell = (label: string) => { useRunning.setState({ scope, label }); progress(label); };
    try {
      tell(tr("postman-preparing"));
      const { state, request, hash } = await planInvoiceTables(profile, blueprint);
      if (!valid()) return;
      if (state.kind !== "missing") return state;
      tell(tr("postman-installing"));
      await workspaceApi.importProfileBlueprint({ ...request, expected_plan_sha256: hash });
      if (valid()) return { kind: "applied" } as const;
    } finally {
      if (useRunning.getState().scope === scope) useRunning.setState({ scope: "", label: "" });
    }
  }

  return { current, same, prepare, running };
}

export type InvoiceSetup = ReturnType<typeof useInvoiceSetup>;
