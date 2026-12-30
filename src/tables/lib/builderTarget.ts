/** Where a new table starts out: the profile the opener asked for, otherwise the selected one. */
export function builderTarget(requested: string | undefined, selected: string): { profile: string; global: boolean } {
  const target = requested || selected;
  return target === "global" ? { profile: "", global: true } : { profile: target, global: false };
}
