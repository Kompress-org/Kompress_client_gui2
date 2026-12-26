/** Shared tables keep their owner, but their search documents live in each year's index. */
export function recordSearchProfile(owner: string, workspace: string): string {
  return owner === "global" && workspace ? workspace : owner;
}
