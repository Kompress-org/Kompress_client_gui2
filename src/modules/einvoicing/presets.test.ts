import assert from "node:assert/strict";
import test from "node:test";
import { presetBlueprint } from "./presets.ts";

test("the Typst preset uses the exact issuing compiler without changing the design or XML", async () => {
  const template = { renderer_version: "typst 0.14.2", source_code: "example" };
  const profile = { documents_typst: { templates: [template] }, xml_mappings: [{ name: "invoice" }] };
  const preset = { name: "sk-efaktura-peppol-bis3", description: "", blueprint_json: JSON.stringify({ profile }) };
  const version = "typst 0.14.2 (build)";
  const prepared = await presetBlueprint(preset, async () => version);
  assert.deepEqual(JSON.parse(prepared).profile, {
    ...profile, documents_typst: { templates: [{ ...template, renderer_version: version }] },
  });
});

test("the Text preset installs without a Typst compiler", async () => {
  const preset = { name: "sk-efaktura-peppol-bis3-text", description: "", blueprint_json: "{}" };
  assert.equal(await presetBlueprint(preset, async () => assert.fail()), preset.blueprint_json);
});
