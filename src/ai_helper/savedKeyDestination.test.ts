import assert from "node:assert/strict";
import test from "node:test";
import type { AiHelperConfig, AiProviderKind } from "./api.ts";
import { approveSavedKeyDestination, effectiveAddress, hasReplacementKey } from "./savedKeyDestination.ts";

const presets = [{ kind: "open_ai" as const, default_base_url: "https://provider.test/v1" }];
const config: AiHelperConfig = {
  provider: "open_ai", base_url: "", enabled: true, model: "model", include_admin_tools: false, max_tool_rounds: 2,
};
const draft = { provider: "custom_open_ai" as const, base_url: "https://u:password@other.test:8080/path-secret?token=secret#private" };
const api = {
  aiHelperGetConfig: async () => ({ config, has_api_key: false }),
  aiHelperProviderKeyStatus: async (provider: AiProviderKind) => provider === draft.provider,
};

test("a saved key uses fresh selected-provider status and reveals only the destination origin", async () => {
  const shown: string[] = [];
  const allowed = await approveSavedKeyDestination(draft, presets, " \u0085 ", api, () => true,
    async origin => { shown.push(origin); return false; });
  assert.equal(allowed, false);
  assert.deepEqual(shown, ["https://other.test:8080"]);
  const changedPath = { ...draft, base_url: "https://provider.test/v2" };
  assert.equal(await approveSavedKeyDestination(changedPath, presets, "", api, () => true, async () => false), false);
});

test("a replacement key, absent key or equivalent effective URL skips confirmation", async () => {
  const unexpected = async () => assert.fail("unexpected prompt or key lookup");
  assert.equal(await approveSavedKeyDestination(draft, presets, " new ", {
    aiHelperGetConfig: unexpected, aiHelperProviderKeyStatus: unexpected,
  }, () => true, unexpected), true);
  assert.equal(await approveSavedKeyDestination(draft, presets, "", {
    ...api, aiHelperProviderKeyStatus: async () => false,
  }, () => true, unexpected), true);
  const same = { ...draft, base_url: " HTTPS://PROVIDER.test:443/v1/// " };
  assert.equal(await approveSavedKeyDestination(same, presets, "", api, () => true, unexpected), true);
});

test("AI requests stop on stale key lookups, edited destinations and unreadable addresses", async () => {
  let current = true;
  assert.equal(await approveSavedKeyDestination(draft, presets, "", {
    ...api, aiHelperProviderKeyStatus: async () => { current = false; return true; },
  }, () => current, async () => assert.fail("stale prompt")), false);
  current = true;
  assert.equal(await approveSavedKeyDestination(draft, presets, "", api, () => current,
    async () => { current = false; return true; }), false);
  await assert.rejects(approveSavedKeyDestination({ ...draft, base_url: "invalid" }, presets, "", api,
    () => true, async () => true), { i18n_key: "ai-helper-invalid-address" });
});

test("AI destination and replacement key helpers use provider defaults and Rust whitespace rules", () => {
  assert.equal(effectiveAddress({ ...config, base_url: " \u0085 " }, presets)?.href, "https://provider.test/v1");
  assert.equal(effectiveAddress({ ...draft, base_url: " HTTPS://OTHER.test:443/v1// " }, presets)?.href, "https://other.test/v1");
  assert.equal(effectiveAddress({ ...draft, base_url: "file:///local" }, presets), undefined);
  assert.equal(hasReplacementKey(" \u0085\u2003"), false);
  assert.equal(hasReplacementKey("\ufeff"), true);
  assert.equal(hasReplacementKey("  new key  "), true);
});
