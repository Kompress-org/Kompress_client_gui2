import { recordsApi } from "@/records/api";
import { bindingSave, linkId, policySave, type PricingRules } from "@/modules/pricing/lib/pricingRules";

const BINDINGS = "price_links";
const POLICIES = "price_rules";

async function load(profile: string, table: string, id: string): Promise<{ data: Record<string, unknown>; revision: number }> {
  const response = await recordsApi.getRecord(profile, table, id);
  const data = ((response?.row ?? response)?.data ?? response?.data ?? {}) as Record<string, unknown>;
  const revision = Number(data.row_revision);
  if (!Number.isInteger(revision) || revision < 1) throw new Error(`Record ${table}/${id} has no revision`);
  return { data, revision };
}

/**
 * Saves the rules on the policy row, then saves the binding again so it follows
 * the policy's new version. The policy is saved first: a failure there leaves
 * everything as it was.
 */
export async function savePricingRules(profile: string, bindingId: string, rules: PricingRules): Promise<void> {
  const binding = await load(profile, BINDINGS, bindingId);
  const policyId = linkId(binding.data.policy_id);
  if (!policyId) throw new Error("The pricing connection has no rules");
  const policy = await load(profile, POLICIES, policyId);
  await recordsApi.updateRecord(profile, POLICIES, policyId, policySave(policy.data, rules), policy.revision);
  const row = bindingSave(binding.data);
  await recordsApi.updateRecord(profile, BINDINGS, bindingId, row, binding.revision);
}
