import type { KeybindingsSettings } from "@/lib/settings/config";

type KeyboardInput = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

let configured: KeybindingsSettings = { sections: [], conflicts: [] };

export function configureKeybindings(keybindings: KeybindingsSettings | undefined) {
  configured = keybindings ?? { sections: [], conflicts: [] };
}

function normalizedKey(value: string): string {
  const key = value.toLowerCase();
  if (key === "escape") return "esc";
  if (key === "arrowup") return "up";
  if (key === "arrowdown") return "down";
  if (key === "arrowleft") return "left";
  if (key === "arrowright") return "right";
  if (key === " ") return "space";
  return key;
}

function matchesSingleKey(event: KeyboardInput, binding: string): boolean {
  const parts = binding.toLowerCase().split("+").map((part) => part.trim()).filter(Boolean);
  const modifiers = new Set(parts.filter((part) => ["ctrl", "control", "meta", "cmd", "super", "alt", "shift"].includes(part)));
  const keys = parts.filter((part) => !modifiers.has(part));
  if (keys.length !== 1) return false;
  const control = modifiers.has("ctrl") || modifiers.has("control");
  const meta = modifiers.has("meta") || modifiers.has("cmd") || modifiers.has("super");
  return event.ctrlKey === control
    && event.metaKey === meta
    && event.altKey === modifiers.has("alt")
    && event.shiftKey === modifiers.has("shift")
    && normalizedKey(event.key) === normalizedKey(keys[0]);
}

export function matchesConfiguredAction(
  event: KeyboardInput,
  action: string,
  modes: readonly string[],
  fallback: readonly string[],
): boolean {
  const acceptedModes = new Set(["global", ...modes]);
  const keys = configured.sections
    .filter((section) => acceptedModes.has(section.name) || acceptedModes.has(section.mode))
    .flatMap((section) => section.bindings)
    .filter((binding) => binding.name === action)
    .flatMap((binding) => binding.keys);
  const candidates = keys.length > 0 ? keys : fallback;
  return candidates.some((binding) => matchesSingleKey(event, binding));
}
