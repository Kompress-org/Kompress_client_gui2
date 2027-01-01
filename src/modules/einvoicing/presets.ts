import { BlueprintAction, type PlanProfileBlueprintImportResponse } from "../../tables/lib/blueprintImportPlan.ts";
import type { Channel, Preset } from "./api";

type Route = Pick<Channel, "format" | "mapping" | "layouts">;
export type SetupPreset = Preset & { route: Route; withoutChannel: string };
export const SlovakPreset = {
  Standalone: "sk-efaktura-peppol-bis3",
  Warehouse: "sk-efaktura-peppol-bis3-sklad-a-predaj",
} as const;

export function setupPreset(preset: Preset): SetupPreset {
  const definition = JSON.parse(preset.blueprint_json);
  const configuration = definition.profile.einvoicing;
  const [{ format, mapping, layouts = [] }] = configuration.channels;
  configuration.channels = [];
  return { ...preset, route: { format, mapping, layouts }, withoutChannel: JSON.stringify(definition) };
}

export function sameRoute(a: Route, b: Route) {
  return a.mapping.toLowerCase() === b.mapping.toLowerCase() && a.format.toLowerCase() === b.format.toLowerCase();
}

/** Reuse only the routing, never the previous account's identity or credentials. */
export function existingInvoiceRoute(presets: SetupPreset[], channel?: Channel): Route | undefined {
  if (!channel) return;
  const preset = presets.find(item => sameRoute(item.route, channel));
  if (!preset) return;
  const { format, mapping, layouts } = channel;
  return { format, mapping, layouts: layouts.length ? layouts : preset.route.layouts };
}

/** Both Slovak setups use this route. Only a table plan identifies the address book. */
export function hasInvoiceRoute({ route }: SetupPreset, channels: Channel[]) {
  return channels.some(channel => sameRoute(route, channel));
}

/** PDF invoices need the preset's empty channel until an account supplies the same routing. */
export function tablesBlueprint(preset: SetupPreset, channels: Channel[]) {
  return hasInvoiceRoute(preset, channels) ? preset.withoutChannel : preset.blueprint_json;
}

export type TableState = { kind: "ready" } | { kind: "missing" } | { kind: "conflict"; items: string[] };
export type TablePreview = { preset: SetupPreset; state: TableState | { kind: "error"; message: string } };

/** Once a variant matches, its incompatible sibling is not a second setup to fix. */
export function visiblePreviews(previews: TablePreview[]) {
  return previews.filter(item => item.state.kind === "ready" || !previews.some(other =>
    other.state.kind === "ready" && sameRoute(item.preset.route, other.preset.route)));
}

export function tableState(plan: Pick<PlanProfileBlueprintImportResponse, "can_import" | "actions">): TableState {
  const conflicts = plan.actions.filter(item => item.action === BlueprintAction.Conflict);
  if (!plan.can_import || conflicts.length) {
    return { kind: "conflict", items: conflicts.map(item => item.resource.split("/").at(-1) || item.resource) };
  }
  return plan.actions.every(item => item.action === BlueprintAction.Reuse) ? { kind: "ready" } : { kind: "missing" };
}
