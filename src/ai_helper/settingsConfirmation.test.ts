import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../shared/test/loadSource.ts";
import type { AiHelperConfig } from "./api.ts";

const { aiSettingsConfirmation, removeKeyConfirmation, reviewAiSave } = loadSource("ai_helper/settingsConfirmation") as typeof import("./settingsConfirmation");
const saved: AiHelperConfig = {
  enabled: true, provider: "ollama", base_url: "http://localhost:11434", model: "model",
  include_admin_tools: false, max_tool_rounds: 4,
};

test("AI reviews distinguish local and routine saves from external activation and admin access", () => {
  const off = { ...saved, enabled: false };
  assert.equal(aiSettingsConfirmation(off, saved, [], false, false), null);
  assert.equal(aiSettingsConfirmation(saved, { ...saved, model: "other" }, [], false, false), null);
  const external = { ...saved, base_url: "https://provider.invalid/v1" };
  assert.ok(aiSettingsConfirmation({ ...external, enabled: false }, external, [], false, false));
  assert.ok(aiSettingsConfirmation(saved, external, [], false, false));
  assert.ok(aiSettingsConfirmation(saved, { ...saved, include_admin_tools: true }, [], false, false));
  assert.ok(aiSettingsConfirmation(saved, saved, [], true, false));
});

test("one AI review covers provider, admin tools and key replacement without secret URL data", () => {
  const draft: AiHelperConfig = {
    ...saved, provider: "custom_open_ai", include_admin_tools: true,
    base_url: "https://private-user:private-password@provider.invalid:443/private-path?key=private-query#private-fragment",
  };
  const review = aiSettingsConfirmation(saved, draft, [], true, false);
  assert.ok(review);
  assert.match(String(review.title), /custom_open_ai/);
  assert.match(String(review.description), /messages.*https:\/\/provider.invalid.*API key.*diagnostics/);
  assert.doesNotMatch(JSON.stringify(review), /private-/);
  const removal = removeKeyConfirmation("Example AI");
  assert.match(String(removal.description), /Example AI/);
  assert.ok(removal.destructive);
});

test("saving a disabled provider warns before later use of a saved key at a different path", async () => {
  const config = { ...saved, enabled: false, base_url: "https://provider.invalid/old" };
  const draft = { ...config, base_url: "https://private-user:private-pass@provider.invalid/private-path?private-query#private-fragment" };
  let decisions = 0;
  const approved = await reviewAiSave(draft, [], " \u0085\t", {
    aiHelperGetConfig: async () => ({ config, has_api_key: false }),
    aiHelperProviderKeyStatus: async provider => { assert.equal(provider, draft.provider); return true; },
  }, () => true, async request => {
    decisions++;
    assert.match(String(request.description), /saved API key.*https:\/\/provider.invalid.*disabled/);
    assert.doesNotMatch(JSON.stringify(request), /private-|replace|messages/);
    return false;
  });
  assert.equal(approved, false);
  assert.equal(decisions, 1);
});

test("AI Save compares full effective addresses and combines saved key and tool warnings once", async () => {
  const config = { ...saved, provider: "custom_open_ai" as const, base_url: "" };
  const presets = [{ kind: config.provider, label: "Provider", default_base_url: "https://provider.invalid/v1/" }];
  const api = {
    aiHelperGetConfig: async () => ({ config, has_api_key: true }),
    aiHelperProviderKeyStatus: async () => true,
  };
  const same = { ...config, base_url: "\u0085https://PROVIDER.invalid:443/v1/// " };
  assert.equal(await reviewAiSave(same, presets, "", api, () => true, async () => assert.fail()), true);
  let prompts = 0;
  const draft = { ...config, include_admin_tools: true, base_url: "https://provider.invalid/v1?private-query" };
  assert.equal(await reviewAiSave(draft, presets, "", api, () => true, async request => {
    prompts++;
    assert.match(String(request.description), /messages.*saved API key.*https:\/\/provider.invalid.*diagnostics/);
    assert.doesNotMatch(JSON.stringify(request), /private-query/);
    return true;
  }), true);
  assert.equal(prompts, 1);
  assert.equal(await reviewAiSave(draft, presets, "private-key", {
    ...api, aiHelperProviderKeyStatus: async () => assert.fail(),
  }, () => true, async request => {
    assert.match(String(request.description), /replace any saved key/);
    assert.doesNotMatch(JSON.stringify(request), /private-|disabled/);
    return true;
  }), true);
  assert.equal(await reviewAiSave(draft, presets, "", api, () => false, async () => assert.fail()), false);
});
