import { requireRowRevision } from "../../../records/lib/rowRevision.ts";
import { normalizeRecordVersion } from "../../../records/lib/openExactRecord.ts";
import type { recordsApi } from "@/records/api";
import type { PricingBinding } from "./pricing.ts";
import { bindingSave, linkId, loosenedRules, policyMatches, policySave, type PricingRules } from "./pricingRules.ts";
import { ManualPrice, MissingPrice } from "./pricingSetup.ts";

const BINDINGS = "price_links";
const POLICIES = "price_rules";

type Records = Pick<typeof recordsApi, "getRecord" | "updateRecord">;

async function load(api: Records, profile: string, table: string, id: string) {
  const response = await api.getRecord(profile, table, id);
  const row = response?.row ?? response;
  const data = (row?.data ?? {}) as Record<string, unknown>;
  return { data, revision: requireRowRevision(data.row_revision), version: normalizeRecordVersion(row?.row_version) };
}

function latestRules(data: Record<string, unknown>): PricingRules {
  const { missing_price: missing, manual_price: manual, require_manual_reason: reason } = data;
  if ((missing !== MissingPrice.RequireMatch && missing !== MissingPrice.AllowManual)
    || (manual !== ManualPrice.Forbidden && manual !== ManualPrice.Allowed)
    || ![true, false, "true", "false", "t", "f"].includes(reason as string | boolean)) throw { i18n_key: "pricing-invalid-response" };
  return { missing, manual, requireReason: reason === true || reason === "true" || reason === "t" };
}

export class PricingBindingPending extends Error {
  constructor(cause: unknown) {
    super("pricing-binding-pending", { cause });
  }
}

/** A policy can have advanced independently of this binding. Apply only the fields edited here. */
export async function savePricingRules({ api, profile, target, before, rules, confirm, current, connected, pinned }: {
  api: Records; profile: string; target: Pick<PricingBinding, "id" | "revision">; before: PricingRules; rules: PricingRules;
  confirm: (changes: string[]) => Promise<boolean>; current: () => boolean; connected: () => boolean;
  pinned: () => Promise<PricingRules | undefined>;
}): Promise<boolean> {
  const active = () => current() && connected();
  if (!active()) return false;
  if (before.manual === rules.manual && before.missing === rules.missing && before.requireReason === rules.requireReason) return false;
  const binding = await load(api, profile, BINDINGS, target.id);
  if (!active()) return false;
  if (binding.revision !== target.revision) throw { i18n_key: "row-status-stale" };
  const policyId = linkId(binding.data.policy_id);
  if (!policyId) throw { i18n_key: "pricing-invalid-response" };
  const policy = await load(api, profile, POLICIES, policyId);
  if (!active()) return false;
  if (!policy.version) throw { i18n_key: "pricing-invalid-response" };
  const latest = latestRules(policy.data);
  if (!policyMatches(policy.data, before)) {
    const saved = await pinned();
    if (!active()) return false;
    if (!saved || saved.manual !== before.manual || saved.missing !== before.missing || saved.requireReason !== before.requireReason) {
      throw { i18n_key: "row-status-stale" };
    }
  }
  const next = {
    manual: before.manual === rules.manual ? latest.manual : rules.manual,
    missing: before.missing === rules.missing ? latest.missing : rules.missing,
    requireReason: before.requireReason === rules.requireReason ? latest.requireReason : rules.requireReason,
  };
  const changes = loosenedRules(before, next);
  if (changes.length && !await confirm(changes)) return false;
  if (!active()) return false;
  const checkBinding = async () => {
    const fresh = await load(api, profile, BINDINGS, target.id);
    if (fresh.revision !== binding.revision || linkId(fresh.data.policy_id) !== policyId) throw { i18n_key: "row-status-stale" };
  };
  await checkBinding();
  if (!active()) return false;

  let updated = false;
  try {
    let selected = policy;
    if (!policyMatches(policy.data, next)) {
      const result = await api.updateRecord(profile, POLICIES, policyId, policySave(policy.data, next), policy.revision);
      if (!result.success) throw result.message || { i18n_key: "pricing-invalid-response" };
      updated = true;
      // The write is committed. A closed editor must not strand its binding on the old version.
      if (!connected()) throw { i18n_key: "row-status-stale" };
      selected = await load(api, profile, POLICIES, policyId);
      if (!connected() || selected.revision !== result.row_revision || !policyMatches(selected.data, next)) {
        throw { i18n_key: "row-status-stale" };
      }
      await checkBinding();
    }
    if (!connected() || !selected.version) throw { i18n_key: "row-status-stale" };
    const row = bindingSave(binding.data, selected.version);
    const result = await api.updateRecord(profile, BINDINGS, target.id, row, binding.revision);
    if (!result.success) throw result.message || { i18n_key: "pricing-invalid-response" };
    return true;
  } catch (cause) {
    if (updated) throw new PricingBindingPending(cause);
    throw cause;
  }
}
