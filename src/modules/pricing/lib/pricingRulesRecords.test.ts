import assert from "node:assert/strict";
import test from "node:test";
import { policySave, type PricingRules } from "./pricingRules.ts";
import { PricingBindingPending, savePricingRules } from "./pricingRulesRecords.ts";

const strict: PricingRules = { manual: "forbidden", missing: "require_match", requireReason: true };
const relaxed: PricingRules = { manual: "allowed", missing: "allow_manual", requireReason: false };

function setup(before: PricingRules) {
  const writes: string[] = [];
  const state = {
    policy: policySave({ name: "Sales" }, before), revision: "7", version: "23", bindingRevision: "2",
    afterPolicy: () => {}, pinnedReads: 0, failBinding: false, connected: true, mounted: true, link: undefined as unknown,
  };
  const api = {
    async getRecord(_profile: string, table: string) {
      return table === "price_links" ? { data: { row_revision: state.bindingRevision, policy_id: { id: "4", version: "21" } } }
        : { data: { ...state.policy, row_revision: state.revision }, row_version: state.version };
    },
    async updateRecord(_profile: string, table: string, _id: string | number, data: Record<string, unknown>, expected: string) {
      writes.push(table);
      if (table === "price_rules") {
        assert.equal(expected, state.revision);
        state.policy = data as typeof state.policy;
        state.revision = "8";
        state.version = "24";
        state.afterPolicy();
      } else {
        assert.equal(expected, state.bindingRevision);
        if (state.failBinding) throw new Error("offline");
        state.link = data.policy_id;
      }
      return { success: true, message: "", updated_id: "1", row_revision: "8" as const, value_overrides: [] };
    },
  };
  const target = { id: "1", revision: "2" };
  return { writes, api, profile: "sales", target, before, state, pinned: async () => { state.pinnedReads++; return before; },
    current: () => state.mounted, connected: () => state.connected };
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

test("closing the pricing editor after the policy write still pins its exact version", async () => {
  const request = setup(strict);
  request.state.afterPolicy = () => { request.state.mounted = false; };
  assert.ok(await savePricingRules({ ...request, rules: relaxed, confirm: async () => true }));
  assert.deepEqual(request.writes, ["price_rules", "price_links"]);
  assert.deepEqual(request.state.link, { id: "4", version: "24" });
});

test("a connection change, stale binding or competing policy write stops the second pricing write", async () => {
  for (const change of ["connection", "binding", "policy"]) {
    const request = setup(strict);
    request.state.afterPolicy = () => {
      if (change === "connection") request.state.connected = false;
      if (change === "binding") request.state.bindingRevision = "3";
      if (change === "policy") request.state.revision = "9";
    };
    await assert.rejects(savePricingRules({ ...request, rules: relaxed, confirm: async () => true }), PricingBindingPending);
    assert.deepEqual(request.writes, ["price_rules"]);
  }
});

test("retrying a partial pricing save accepts the committed version without rewriting the policy", async () => {
  const request = { ...setup(strict), rules: relaxed, confirm: async () => true };
  request.state.failBinding = true;
  await assert.rejects(savePricingRules(request), PricingBindingPending);
  request.state.failBinding = false;
  assert.ok(await savePricingRules(request));
  assert.deepEqual(request.writes, ["price_rules", "price_links", "price_links"]);
  assert.deepEqual(request.state.link, { id: "4", version: "24" });
});

test("editing a newer policy preserves other fields and reviews all relaxations against the pinned binding", async () => {
  const request = setup(strict);
  request.state.policy = policySave({ name: "Shared" }, { ...strict, missing: "allow_manual" });
  const rules = { ...strict, manual: "allowed" as const };
  assert.equal(await savePricingRules({ ...request, rules, confirm: async changes => {
    assert.deepEqual(changes, ["pricing-relax-missing", "pricing-relax-manual"]);
    return false;
  } }), false);
  assert.deepEqual(request.writes, []);
  assert.ok(await savePricingRules({ ...request, rules, confirm: async () => true }));
  assert.equal(request.state.pinnedReads, 2);
  assert.equal(request.state.policy.name, "Shared");
  assert.equal(request.state.policy.missing_price, "allow_manual");
  assert.equal(request.state.policy.manual_price, "allowed");
});

test("a pricing binding changed during approval stops the first write", async () => {
  const request = setup(strict);
  await assert.rejects(savePricingRules({ ...request, rules: relaxed, confirm: async () => {
    request.state.bindingRevision = "3";
    return true;
  } }), { i18n_key: "row-status-stale" });
  assert.deepEqual(request.writes, []);
});

test("pricing tightening also rechecks the binding after reading the policy", async () => {
  const request = setup(relaxed);
  const read = request.api.getRecord;
  request.api.getRecord = async (profile, table) => {
    const row = await read(profile, table);
    if (table === "price_rules") request.state.bindingRevision = "3";
    return row;
  };
  await assert.rejects(savePricingRules({ ...request, rules: strict, confirm: async () => assert.fail("unexpected confirmation") }),
    { i18n_key: "row-status-stale" });
  assert.deepEqual(request.writes, []);
});
