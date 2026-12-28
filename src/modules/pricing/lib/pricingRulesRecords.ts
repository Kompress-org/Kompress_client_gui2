import { requireRowRevision, type RowRevision } from "../../../records/lib/rowRevision.ts";
import type { recordsApi } from "@/records/api";
import type { PricingBinding } from "./pricing.ts";
import { bindingSave, linkId, loosenedRules, policyMatches, policySave, type PricingRules } from "./pricingRules.ts";

const BINDINGS = "price_links";
const POLICIES = "price_rules";

type Records = Pick<typeof recordsApi, "getRecord" | "updateRecord">;

async function load(api: Records, profile: string, table: string, id: string): Promise<{ data: Record<string, unknown>; revision: RowRevision }> {
  const response = await api.getRecord(profile, table, id);
  const data = ((response?.row ?? response)?.data ?? response?.data ?? {}) as Record<string, unknown>;
  const revision = requireRowRevision(data.row_revision);
  return { data, revision };
}

/**
 * Saves the rules on the policy row, then saves the binding again so it follows
 * the policy's new version. The policy is saved first: a failure there leaves
 * everything as it was.
 */
export async function savePricingRules({ api, profile, target, before, rules, confirm, current }: {
  api: Records; profile: string; target: Pick<PricingBinding, "id" | "revision">; before: PricingRules; rules: PricingRules;
  confirm: (changes: string[]) => Promise<boolean>; current: () => boolean;
}): Promise<boolean> {
  if (!current()) return false;
  if (before.manual === rules.manual && before.missing === rules.missing && before.requireReason === rules.requireReason) return false;
  const changes = loosenedRules(before, rules);
  if (changes.length && !await confirm(changes)) return false;
  if (!current()) return false;
  const binding = await load(api, profile, BINDINGS, target.id);
  if (!current()) return false;
  if (binding.revision !== target.revision) throw { i18n_key: "row-status-stale" };
  const policyId = linkId(binding.data.policy_id);
  if (!policyId) throw new Error("The pricing connection has no rules");
  const policy = await load(api, profile, POLICIES, policyId);
  if (!current()) return false;
  if (!policyMatches(policy.data, rules)) {
    if (!policyMatches(policy.data, before)) throw { i18n_key: "row-status-stale" };
    await api.updateRecord(profile, POLICIES, policyId, policySave(policy.data, rules), policy.revision);
  }
  if (!current()) return false;
  const row = bindingSave(binding.data);
  await api.updateRecord(profile, BINDINGS, target.id, row, binding.revision);
  return true;
}
