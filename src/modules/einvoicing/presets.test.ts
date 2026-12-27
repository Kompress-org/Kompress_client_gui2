import assert from "node:assert/strict";
import test from "node:test";
import { installed, setupPreset } from "./presets.ts";
import { emptyChannel } from "./postman/model.ts";

const route = { format: "Billing", mapping: "Invoice XML", name: "Template",
  layouts: [{ type_codes: ["381"], format: "Credit note", mapping: "Credits" }] };
const preset = setupPreset({
  name: "Example", description: "",
  blueprint_json: JSON.stringify({ profile: { einvoicing: { channels: [route], formats: ["Billing"] } } }),
});

test("installation follows the invoice mapping and format even after a rename", () => {
  const channel = { ...emptyChannel("global"), ...route, name: "ipostar-test" };
  assert.ok(installed(preset, [channel]));
  assert.ok(installed(preset, [{ ...channel, name: "New name", disabled: false }]));
  assert.ok(!installed(preset, [{ ...channel, mapping: "Other" }]));
  assert.ok(!installed(preset, [{ ...channel, format: "Other" }]));
});

test("Connect installs the setup without a placeholder and keeps every document layout", () => {
  assert.deepEqual(JSON.parse(preset.blueprint).profile.einvoicing, { channels: [], formats: ["Billing"] });
  assert.deepEqual(preset.route.layouts, route.layouts);
});
