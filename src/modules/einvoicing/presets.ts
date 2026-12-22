import type { Preset } from "./api.ts";

export function presetRenderer(name: string) {
  switch (name) {
    case "sk-efaktura-peppol-bis3": return "typst";
    case "sk-efaktura-peppol-bis3-text": return "text";
  }
}

// The issue operation compares the exact compiler version with the one that
// produced the PDF. Plan and import the same blueprint on this workstation.
export async function presetBlueprint(preset: Preset, compiler: () => Promise<string>) {
  if (presetRenderer(preset.name) !== "typst") return preset.blueprint_json;
  const setup = JSON.parse(preset.blueprint_json);
  const version = await compiler();
  for (const template of setup.profile.documents_typst.templates) template.renderer_version = version;
  return JSON.stringify(setup);
}
