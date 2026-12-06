export const LinkMode = { Lookup: 0, Copied: 1 } as const;
export type LinkMode = typeof LinkMode[keyof typeof LinkMode];

/** Reads a mode chosen in a select, whose values are the mode numbers. */
export function linkModeFromSelect(value: string): LinkMode {
  return value === String(LinkMode.Copied) ? LinkMode.Copied : LinkMode.Lookup;
}

/** Reads a blueprint's mode name; anything else is not a mode. */
export function linkModeFromName(name: unknown): LinkMode | undefined {
  return name === "Copied" ? LinkMode.Copied : name === "Lookup" ? LinkMode.Lookup : undefined;
}

export function linkModeLabelKey(mode: LinkMode): string {
  return mode === LinkMode.Copied ? "link-mode-copied" : "link-mode-lookup";
}

export function linkedValueModeLabelKey(mode: LinkMode): string {
  return mode === LinkMode.Copied ? "linked-value-mode-copied" : "linked-value-mode-lookup";
}
