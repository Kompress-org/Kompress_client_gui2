/** Shared tables keep their owner. Search, version settings and write events use the active workspace. */
export function recordSearchProfile(owner: string, workspace: string): string {
  return owner === "global" && workspace ? workspace : owner;
}
