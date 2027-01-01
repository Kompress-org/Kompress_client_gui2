import assert from "node:assert/strict";
import test from "node:test";
import { existingInvoiceRoute, hasInvoiceRoute, setupPreset, tablesBlueprint, tableState } from "./presets.ts";
import { emptyChannel } from "./postman/model.ts";
import { BlueprintAction } from "../../tables/lib/blueprintImportPlan.ts";

const route = { format: "Billing", mapping: "Invoice XML", name: "Template", disabled: true, endpoint: "",
  layouts: [{ type_codes: ["381"], format: "Credit note", mapping: "Credits" }] };
const preset = setupPreset({
  name: "Example", description: "",
  blueprint_json: JSON.stringify({ profile: { einvoicing: { channels: [route], formats: ["Billing"] } } }),
});

test("the invoice route follows the mapping and format even after a rename", () => {
  const channel = { ...emptyChannel("global"), ...route, name: "ipostar-test" };
  assert.ok(hasInvoiceRoute(preset, [channel]));
  assert.ok(hasInvoiceRoute(preset, [{ ...channel, name: "New name", disabled: false }]));
  assert.ok(!hasInvoiceRoute(preset, [{ ...channel, mapping: "Other" }]));
  assert.ok(!hasInvoiceRoute(preset, [{ ...channel, format: "Other" }]));
});

test("Connect installs the setup without a placeholder and keeps every document layout", () => {
  assert.deepEqual(JSON.parse(preset.withoutChannel).profile.einvoicing, { channels: [], formats: ["Billing"] });
  assert.deepEqual(preset.route.layouts, route.layouts);
});

test("a reused route preserves customized layouts or supplies all three preset layouts without account details", () => {
  const layouts = ["380", "381", "384"].map(code => ({ type_codes: [code], format: code, mapping: "XML " + code }));
  const presets = [{ ...preset, route: { ...preset.route, layouts } }];
  const channel = { ...emptyChannel("global"), ...route, format: "BILLING", endpoint: "https://example.invalid",
    credentials: { api_key: "" }, participant_id: "0245:1000000000" };
  const expected = { format: channel.format, mapping: channel.mapping, layouts: channel.layouts };
  assert.deepEqual(existingInvoiceRoute(presets, channel), expected);
  assert.deepEqual(existingInvoiceRoute(presets, { ...channel, layouts: [] }), { ...expected, layouts });
  assert.equal(existingInvoiceRoute(presets, { ...channel, format: "Other" }), undefined);
  assert.equal(existingInvoiceRoute(presets, { ...channel, mapping: "Other" }), undefined);
});

test("standalone setup keeps the PDF channel unless an account or empty channel already supplies its route", () => {
  const channel = { ...emptyChannel("global"), ...route };
  assert.deepEqual(JSON.parse(tablesBlueprint(preset, [])).profile.einvoicing.channels, [route]);
  assert.equal(tablesBlueprint(preset, [{ ...channel, format: "Other" }]), preset.blueprint_json);
  assert.equal(tablesBlueprint(preset, [channel]), preset.withoutChannel);
  assert.equal(tablesBlueprint(preset, [{ ...channel, name: "Postman", endpoint: "https://example.org",
    disabled: false, mapping: "INVOICE XML" }]), preset.withoutChannel);
});

const action = (action: BlueprintAction, resource: string) => ({ action, resource, detail: "" });

test("only a wholly reused plan is ready, even if the invoice channel is already there", () => {
  const reused = action(BlueprintAction.Reuse, "global/einvoices");
  assert.deepEqual(tableState({ can_import: true, actions: [reused] }), { kind: "ready" });
  assert.deepEqual(tableState({ can_import: true, actions: [reused, action(BlueprintAction.Create, "global/received_lines")] }),
    { kind: "missing" });
});

test("blocked plans name only the conflicting tables and settings and never offer setup", () => {
  const actions = [action(BlueprintAction.Reuse, "global/einvoices"), action(BlueprintAction.Create, "global/received_lines"),
    action(BlueprintAction.Conflict, "global/received_invoices"), action(BlueprintAction.Conflict, "profile/global/mapping/Invoice XML")];
  assert.deepEqual(tableState({ can_import: false, actions }), { kind: "conflict", items: ["received_invoices", "Invoice XML"] });
  assert.equal(tableState({ can_import: false, actions: [] }).kind, "conflict");
  assert.equal(tableState({ can_import: true, actions }).kind, "conflict");
});
