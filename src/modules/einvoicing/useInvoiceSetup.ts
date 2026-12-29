import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { useConnection } from "@/connection_management/store";
import { translate as tr, translateError } from "@/i18n";
import { workspaceApi } from "@/workspace/api";
import type { Channel } from "./api";
import { SlovakPreset, tablesBlueprint, tableState, visiblePreviews, type SetupPreset, type TablePreview } from "./presets";

export function presetTitle({ name }: SetupPreset) {
  if (name === SlovakPreset.Warehouse) return tr("postman-tables-warehouse");
  return name === SlovakPreset.Standalone ? tr("einvoicing-sk-title") : name;
}

export function presetDescription({ name, description }: SetupPreset) {
  if (name === SlovakPreset.Warehouse) return tr("postman-tables-warehouse-description");
  return name === SlovakPreset.Standalone ? tr("postman-tables-description") : description;
}

export async function planInvoiceTables(profile: string, blueprint: string) {
  const request = { target_profile_name: profile, blueprint_json: blueprint, keep_existing_tables: [] };
  const plan = await workspaceApi.planProfileBlueprintImport(request);
  return { state: tableState(plan), request, hash: plan.plan_sha256 };
}

/** A setup takes about a minute and goes on when the page is refreshed or left. It must not be offered again meanwhile. */
const useRunning = create(() => ({ scope: "", label: "", revision: 0 }));

/** Connect supplies its own channel. The tables page also sets up PDF-only use. */
export async function previewInvoiceTables(profile: string, presets: SetupPreset[], channels?: Channel[]) {
  const previews = await Promise.all(presets.map(async (preset): Promise<TablePreview> => {
    try {
      const blueprint = channels ? tablesBlueprint(preset, channels) : preset.withoutChannel;
      const { state } = await planInvoiceTables(profile, blueprint);
      return { preset, state };
    } catch (cause) {
      return { preset, state: { kind: "error", message: translateError(cause) } };
    }
  }));
  return visiblePreviews(previews);
}

export function useInvoicePreviews(profile: string, presets?: SetupPreset[], channels?: Channel[]) {
  const revision = useRunning(state => state.revision);
  const [attempt, retry] = useState(0);
  const [previews, setPreviews] = useState<TablePreview[]>();
  useEffect(() => {
    setPreviews(undefined);
    if (!presets) return;
    let active = true;
    void previewInvoiceTables(profile, presets, channels).then(items => {
      if (active) setPreviews(items);
    });
    return () => { active = false; };
  }, [profile, presets, channels, revision, attempt]);
  return { previews, refresh: () => retry(previous => previous + 1) };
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
  async function prepare(blueprint: string, progress: (label: string) => void, valid: () => boolean, reviewed: "missing" | "ready" = "missing") {
    if (!valid()) return;
    if (useRunning.getState().scope === scope) throw new Error(tr("blueprint-review-busy"));
    const tell = (label: string) => { useRunning.setState({ scope, label }); progress(label); };
    try {
      tell(tr("postman-preparing"));
      const { state, request, hash } = await planInvoiceTables(profile, blueprint);
      if (!valid()) return;
      if (state.kind === "ready") return state;
      // Connecting an account to existing tables did not authorize installing a changed setup.
      if (state.kind === "conflict" || reviewed === "ready") {
        useRunning.setState(state => ({ revision: state.revision + 1 }));
        return state;
      }
      tell(tr("postman-installing"));
      await workspaceApi.importProfileBlueprint({ ...request, expected_plan_sha256: hash });
      // Connecting an account may fail after importing the tables. Keep both tabs current even then.
      useRunning.setState(state => ({ revision: state.revision + 1 }));
      if (valid()) return { kind: "applied" } as const;
    } finally {
      if (useRunning.getState().scope === scope) useRunning.setState({ scope: "", label: "" });
    }
  }

  return { current, same, prepare, running };
}

export type InvoiceSetup = ReturnType<typeof useInvoiceSetup>;
