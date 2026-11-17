export const LinkMode = { Lookup: 0, Copied: 1 } as const;
export type LinkMode = typeof LinkMode[keyof typeof LinkMode];

export function linkModeLabelKey(mode: LinkMode): string {
  return mode === LinkMode.Copied ? "link-mode-copied" : "link-mode-lookup";
}

export function linkedValueModeLabelKey(mode: LinkMode): string {
  return mode === LinkMode.Copied ? "linked-value-mode-copied" : "linked-value-mode-lookup";
}
