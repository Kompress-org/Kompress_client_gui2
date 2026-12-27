import { useMemo } from "react";
import { translate as tr } from "@/i18n";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import type { Channel, Preset } from "./api";

type PresetChannel = Pick<Channel, "name" | "mapping" | "format">;

function installed(preset: Preset, channels: PresetChannel[]) {
  if (!channels.length) return false;
  let required: unknown;
  try { required = JSON.parse(preset.blueprint_json)?.profile?.einvoicing?.channels; }
  catch { return false; }

  // Provider settings change after installation. Match the document routing instead.
  return Array.isArray(required) && required.length > 0 && required.every(item =>
    typeof item?.name === "string" && typeof item.mapping === "string" && typeof item.format === "string"
    && channels.some(channel => channel.name.toLowerCase() === item.name.toLowerCase()
      && channel.mapping.toLowerCase() === item.mapping.toLowerCase()
      && channel.format.toLowerCase() === item.format.toLowerCase()));
}

export function setupApplied(presets: Preset[], channels: PresetChannel[]) {
  return presets.some(preset => installed(preset, channels));
}

function PresetDescription({ preset }: { preset: Preset }) {
  const slovak = preset.name === "sk-efaktura-peppol-bis3";
  return <div className="min-w-0 flex-1 basis-52 [overflow-wrap:anywhere]">
    <p className="font-medium">{slovak ? tr("einvoicing-sk-title") : preset.name}</p>
    <p className="text-sm text-muted-foreground">{slovak ? tr("einvoicing-sk-description") : preset.description}</p>
  </div>;
}

export function PresetList({ presets, channels, busy, applyingPreset, onApply }: {
  presets: Preset[]; channels: PresetChannel[]; busy: boolean; applyingPreset?: string;
  onApply: (preset: Preset) => void;
}) {
  const available = useMemo(() => presets.filter(preset => !installed(preset, channels)), [presets, channels]);
  if (!available.length) return null;

  return <section className="grid gap-2 max-sm:grid-cols-1">
    <h2 className="text-lg font-semibold">{tr("einvoicing-presets")}</h2>
    {available.map(preset => <div key={preset.name} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
      <PresetDescription preset={preset} />
      {applyingPreset === preset.name && <LoadingStatus label={tr("msg-applying")} />}
      <Button size="sm" disabled={busy} aria-busy={applyingPreset === preset.name}
        onClick={() => onApply(preset)}>{tr("einvoicing-preset-apply")}</Button>
    </div>)}
  </section>;
}
