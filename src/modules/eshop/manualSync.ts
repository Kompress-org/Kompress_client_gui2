import type { eshopApi, SyncResult, Workspace } from "./api.ts";

const running = new Set<string>();

function sameShop(a: Workspace, b: Workspace) {
  return a.instance_id === b.instance_id && a.endpoint === b.endpoint && a.revision === b.revision;
}

/** Both manual entry points share a lock and one approval for all pages. */
export async function runManualSync({ profile, api, current, expected, confirm, accept }: {
  profile: string; api: Pick<typeof eshopApi, "eshopWorkspace" | "eshopSynchronize">;
  current: () => boolean; expected?: Workspace; accept?: (workspace: Workspace) => void;
  confirm: (first: boolean, pending: number) => Promise<boolean>;
}) {
  if (!profile || !current() || running.has(profile)) return;
  running.add(profile);
  try {
    const shop = await api.eshopWorkspace(profile);
    if (!current()) return;
    if (!shop.enabled || !shop.credential_configured || (expected && !sameShop(expected, shop))) {
      throw { i18n_key: "eshop-manual-changed" };
    }
    const first = shop.cursor === "0.0";
    if (first || shop.pending > 0) {
      if (!await confirm(first, shop.pending) || !current()) return;
      const latest = await api.eshopWorkspace(profile);
      if (!current()) return;
      if (!latest.enabled || !latest.credential_configured || !sameShop(shop, latest)
        || latest.cursor !== shop.cursor || latest.pending !== shop.pending) {
        throw { i18n_key: "eshop-manual-changed" };
      }
    }
    let result: SyncResult;
    let received = 0;
    do {
      if (!current()) return;
      result = await api.eshopSynchronize(profile);
      if (!current()) return;
      if (!sameShop(shop, result.workspace)) throw { i18n_key: "eshop-manual-changed" };
      received += result.received;
      accept?.(result.workspace);
    } while (result.has_more);
    return { received, workspace: result.workspace };
  } finally { running.delete(profile); }
}
