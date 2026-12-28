import assert from "node:assert/strict";
import test from "node:test";
import { policySave, type PricingRules } from "./pricingRules.ts";
import { savePricingRules } from "./pricingRulesRecords.ts";

const strict: PricingRules = { manual: "forbidden", missing: "require_match", requireReason: true };
const relaxed: PricingRules = { manual: "allowed", missing: "allow_manual", requireReason: false };

function setup(before: PricingRules) {
  const writes: string[] = [];
  const api = {
    async getRecord(_profile: string, table: string) {
      return { data: table === "price_links" ? { row_revision: "2", policy_id: { id: "4" } }
        : { ...policySave({ name: "Sales" }, before), row_revision: "7" } };
    },
    async updateRecord(_profile: string, table: string) {
      writes.push(table);
      return { success: true, message: "", updated_id: "1", row_revision: "8" as const, value_overrides: [] };
    },
  };
  const target = { id: "1", revision: "2" };
  return { writes, api, profile: "sales", target, before, current: () => true };
}

test("each relaxed pricing rule needs approval before either write", async () => {
  const options = setup(strict);
  for (const field of ["manual", "missing", "requireReason"] as const) {
    const rules = { ...strict, [field]: relaxed[field] };
    const saved = await savePricingRules({ ...options, rules, confirm: async changes => {
      assert.equal(changes.length, 1);
      return false;
    } });
    assert.equal(saved, false);
  }
  assert.deepEqual(options.writes, []);
  await savePricingRules({ ...options, rules: relaxed, confirm: async changes => {
    assert.equal(changes.length, 3);
    assert.deepEqual(options.writes, []);
    return true;
  } });
  assert.deepEqual(options.writes, ["price_rules", "price_links"]);
});

test("unchanged or tightened pricing rules never ask for approval", async () => {
  const options = setup(relaxed);
  const confirm = async () => assert.fail("unexpected prompt");
  assert.equal(await savePricingRules({ ...options, rules: relaxed, confirm }), false);
  assert.deepEqual(options.writes, []);
  assert.equal(await savePricingRules({ ...options, rules: strict, confirm }), true);
  assert.deepEqual(options.writes, ["price_rules", "price_links"]);
});

test("stale pricing targets stop before any policy or binding write", async () => {
  const options = setup(strict);
  const request = { ...options, rules: relaxed, confirm: async () => true };
  await assert.rejects(savePricingRules({ ...request, target: { ...options.target, revision: "1" } }),
    { i18n_key: "row-status-stale" });
  await assert.rejects(savePricingRules({ ...request, before: { ...strict, requireReason: false } }),
    { i18n_key: "row-status-stale" });
  assert.equal(await savePricingRules({ ...request, current: () => false }), false);
  assert.deepEqual(options.writes, []);
});
