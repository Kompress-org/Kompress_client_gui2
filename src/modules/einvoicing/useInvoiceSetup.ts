import { useLayoutEffect, useRef, useState } from "react";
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

  function current() {
    const auth = useAuth.getState();
    return mounted.current && !isSwitching() && isCurrentGeneration(session.generation)
      && useConnection.getState().endpoint === session.endpoint && auth.authenticated
      && auth.userId === session.userId && auth.serverId === session.serverId && auth.role === session.role
      && canManage(auth.permissions, STRUCT_TABLE);
  }

  // Both tabs can stay mounted while one of them prepares the shared tables.
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  async function prepare(blueprint: string, progress: (label: string) => void, valid: () => boolean) {
    if (!valid()) return;
    if (pending.current) throw new Error(tr("blueprint-review-busy"));
    pending.current = true;
    setBusy(true);
    try {
      progress(tr("postman-preparing"));
      const { state, request, hash } = await planInvoiceTables(profile, blueprint);
      if (!valid()) return;
      if (state.kind !== "missing") return state;
      progress(tr("postman-installing"));
      await workspaceApi.importProfileBlueprint({ ...request, expected_plan_sha256: hash });
      if (current()) return { kind: "applied" } as const;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return { current, prepare, busy };
}

export type InvoiceSetup = ReturnType<typeof useInvoiceSetup>;
