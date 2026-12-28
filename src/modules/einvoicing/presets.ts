import type { Channel, Preset } from "./api";

type Route = Pick<Channel, "format" | "mapping" | "layouts">;
export type SetupPreset = { name: string; route: Route; blueprint: string };

/** Install the tables and mappings without creating an empty provider account. */
export function setupPreset(preset: Preset): SetupPreset {
  const definition = JSON.parse(preset.blueprint_json);
  const configuration = definition.profile.einvoicing;
  const [{ format, mapping, layouts = [] }] = configuration.channels;
  configuration.channels = [];
  return { name: preset.name, route: { format, mapping, layouts }, blueprint: JSON.stringify(definition) };
}

export function installed({ route }: SetupPreset, channels: Channel[]) {
  return channels.some(channel => channel.mapping.toLowerCase() === route.mapping.toLowerCase()
    && channel.format.toLowerCase() === route.format.toLowerCase());
}
