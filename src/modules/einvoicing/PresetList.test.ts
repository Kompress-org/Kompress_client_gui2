import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";

const { PresetList, setupApplied } = loadSource("modules/einvoicing/PresetList.tsx") as typeof import("./PresetList");
const { translate } = loadSource("i18n") as typeof import("../../i18n");
const invoice = { name: "Sales", mapping: "Invoice XML", format: "Billing" };
const credit = { name: "Credits", mapping: "Credit XML", format: "Credit note" };
const preset = (name: string, channels: typeof invoice[]) => ({
  name, description: "", blueprint_json: JSON.stringify({ profile: { einvoicing: { channels } } }),
});
const sales = preset("Sales setup", [invoice]);
const credits = preset("Credits setup", [credit]);
const render = (props: Partial<ComponentProps<typeof PresetList>>) =>
  renderToStaticMarkup(createElement(PresetList, {
    presets: [sales, credits], channels: [], busy: false, onApply() {}, ...props,
  }));

test("only the selected preset shows progress", () => {
  const html = render({ busy: true, applyingPreset: credits.name });
  assert.equal(html.match(/role="status"/g)?.length, 1);
  assert.equal(html.match(/aria-busy="true"/g)?.length, 1);
  assert.equal(html.match(/disabled=""/g)?.length, 2);
  assert.ok(html.indexOf(translate("msg-applying")) > html.indexOf(credits.name));
  assert.doesNotMatch(render({ busy: true }), /role="status"/);
  const retry = render({});
  assert.ok(retry.includes(credits.name));
  assert.doesNotMatch(retry, /role="status"|disabled=""/);
});

test("installed presets and empty headings stay hidden", () => {
  const configured = { ...invoice, endpoint: "https://example.invalid", disabled: true };
  const html = render({ channels: [configured] });
  assert.ok(!html.includes(sales.name));
  assert.ok(html.includes(credits.name));
  assert.ok(html.includes(translate("einvoicing-presets")));
  assert.equal(render({ channels: [configured, credit] }), "");
  assert.equal(render({ presets: [] }), "");
});

test("partial and unrelated channels keep presets available", () => {
  const presets = [preset("Combined setup", [invoice, credit])];
  for (const channels of [[invoice],
    [invoice, { ...credit, mapping: "Other" }], [invoice, { ...credit, format: "Other" }]]) {
    assert.ok(render({ presets, channels }).includes(presets[0].name));
  }
  assert.equal(render({ presets, channels: [invoice, credit] }), "");
  assert.equal(render({ presets, channels: [invoice, { ...credit, name: "Other" }] }), "");
});

test("To send and Received stay closed until the complete setup is applied", () => {
  const available = [preset("Combined", [invoice, credit])];
  assert.ok(!setupApplied([], [invoice]));
  assert.ok(!setupApplied(available, []));
  assert.ok(!setupApplied(available, [invoice]));
  assert.ok(!setupApplied(available, [invoice, { ...credit, mapping: "Other" }]));
  const configured = { ...invoice, endpoint: "https://example.invalid", disabled: true };
  assert.ok(setupApplied(available, [configured, credit]));
  assert.ok(!setupApplied(available, [credit]));
});
