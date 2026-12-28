import type { Workspace } from "./api.ts";

export function sameShop(a: Workspace, b: Workspace) {
  return a.instance_id === b.instance_id && a.endpoint === b.endpoint && a.revision === b.revision;
}
