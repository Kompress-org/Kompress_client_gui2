import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../shared/test/loadSource.ts";
import type { AiHelperConfig } from "./api.ts";

const { aiSettingsConfirmation, removeKeyConfirmation } = loadSource("ai_helper/settingsConfirmation") as typeof import("./settingsConfirmation");
const saved: AiHelperConfig = {
  enabled: true, provider: "ollama", base_url: "http://localhost:11434", model: "model",
  include_admin_tools: false, max_tool_rounds: 4,
};

test("AI reviews distinguish local and routine saves from external activation and admin access", () => {
  const off = { ...saved, enabled: false };
  assert.equal(aiSettingsConfirmation(off, saved, undefined, false), null);
  assert.equal(aiSettingsConfirmation(saved, { ...saved, model: "other" }, undefined, false), null);
  const external = { ...saved, base_url: "https://provider.invalid/v1" };
  assert.ok(aiSettingsConfirmation({ ...external, enabled: false }, external, undefined, false));
  assert.ok(aiSettingsConfirmation(saved, external, undefined, false));
  assert.ok(aiSettingsConfirmation(saved, { ...saved, include_admin_tools: true }, undefined, false));
  assert.ok(aiSettingsConfirmation(saved, saved, undefined, true));
});

test("one AI review covers provider, admin tools and key replacement without secret URL data", () => {
  const draft: AiHelperConfig = {
    ...saved, provider: "custom_open_ai", include_admin_tools: true,
    base_url: "https://private-user:private-password@provider.invalid:443/private-path?key=private-query#private-fragment",
  };
  const review = aiSettingsConfirmation(saved, draft, undefined, true);
  assert.ok(review);
  assert.match(String(review.title), /custom_open_ai/);
  assert.match(String(review.description), /messages.*https:\/\/provider.invalid.*API key.*diagnostics/);
  assert.doesNotMatch(JSON.stringify(review), /private-/);
  const removal = removeKeyConfirmation("Example AI");
  assert.match(String(removal.description), /Example AI/);
  assert.ok(removal.destructive);
});
