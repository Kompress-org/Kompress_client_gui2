import type { PlanProfileBlueprintImportResponse } from "@/tables/lib/blueprintImportPlan";
import type { Channel, Preset } from "./api";

type Route = Pick<Channel, "format" | "mapping" | "layouts">;
export type SetupPreset = Preset & { route: Route; withoutChannel: string };

export function setupPreset(preset: Preset): SetupPreset {
  const definition = JSON.parse(preset.blueprint_json);
  const configuration = definition.profile.einvoicing;
  const [{ format, mapping, layouts = [] }] = configuration.channels;
  configuration.channels = [];
  return { ...preset, route: { format, mapping, layouts }, withoutChannel: JSON.stringify(definition) };
}

export function installed({ route }: SetupPreset, channels: Channel[]) {
  return channels.some(channel => channel.mapping.toLowerCase() === route.mapping.toLowerCase()
    && channel.format.toLowerCase() === route.format.toLowerCase());
}

/** PDF invoices need the preset's empty channel until an account supplies the same routing. */
export function tablesBlueprint(preset: SetupPreset, channels: Channel[]) {
  return installed(preset, channels) ? preset.withoutChannel : preset.blueprint_json;
}

export type TableState = { kind: "ready" } | { kind: "missing" } | { kind: "conflict"; items: string[] };

export function tableState(plan: Pick<PlanProfileBlueprintImportResponse, "can_import" | "actions">): TableState {
  const conflicts = plan.actions.filter(item => item.action === "conflict");
  if (!plan.can_import || conflicts.length) {
    return { kind: "conflict", items: conflicts.map(item => item.resource.split("/").at(-1) || item.resource) };
  }
  return plan.actions.every(item => item.action === "reuse") ? { kind: "ready" } : { kind: "missing" };
}
