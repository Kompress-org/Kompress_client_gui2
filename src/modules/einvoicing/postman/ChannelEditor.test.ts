import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import { Change } from "./setup.ts";
import { ProviderEnvironment, emptyChannel, ipostarEndpoint, Protocol, type Provider } from "./model.ts";

const { ChannelEditor, rejectionMessage } = loadSource("modules/einvoicing/postman/ChannelEditor.tsx") as typeof import("./ChannelEditor");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");
const provider: Provider = {
  protocol: Protocol.Ipostar, name: "iPoštár", endpoint: ipostarEndpoint, description: "", documentation_url: "",
  credential_names: ["api_key"], capabilities: [], test_credentials: {}, test_participant_id: "",
};
const preset = { ...emptyChannel("global"), name: "Example", format: "Billing", mapping: "Invoice", disabled: false };
const saved = { ...preset, protocol: Protocol.Ipostar, endpoint: ipostarEndpoint, credentials: { api_key: "" }, disabled: true };
const render = (props: Partial<ComponentProps<typeof ChannelEditor>>) =>
  renderToStaticMarkup(createElement(ChannelEditor, {
    mode: Change.Connect, profile: "global", providers: [provider], channels: [], formats: [], mappings: [],
    presets: [{ name: "Example", route: preset, blueprint: "" }], needsId: false, status: "", submit() {}, ...props,
  }));

test("first connection asks for provider, editable provider name and a masked key", () => {
  const html = render({});
  assert.match(html, /<option[^>]*selected=""[^>]*>iPoštár<\/option>/);
  assert.equal(html.match(/<input /g)?.length, 2);
  assert.match(html, /<input [^>]*value="iPoštár"/);
  assert.match(html, /type="password"/);
  assert.ok(html.includes(translate("postman-connect")));
  assert.doesNotMatch(html, /type="checkbox"|<textarea|https:/);
  assert.ok(!html.includes(translate("einvoicing-participant")));
});

test("setup progress keeps the connection form mounted and prevents another submission", () => {
  const html = render({ status: "Preparing invoices" });
  assert.match(html, /role="status"/);
  assert.match(html, /Preparing invoices/);
  assert.match(html, /<fieldset disabled=""/);
  assert.match(html, /type="password"/);
});

test("switching to another account with the same provider suggests a unique name", () => {
  const html = render({ channels: [{ ...saved, name: "IPOŠTÁR" }] });
  assert.match(html, /<input [^>]*value="iPoštár 2"/);
});

test("switch names the action and reports the key problem before the postman that stays connected", () => {
  const current = { ...saved, disabled: false, name: "ipostar-test", participant_id: "0245:1234567890" };
  const html = render({ channels: [current] });
  assert.ok(html.includes(translate("postman-switch")));
  const reason = translate("server-postman-key");
  assert.equal(rejectionMessage(reason, current.name), reason + " " + translate("postman-stays", { name: current.name }));
  assert.equal(rejectionMessage(reason), reason);
});

test("only missing Peppol IDs are requested and rename never asks for the key", () => {
  assert.ok(render({ needsId: true }).includes(translate("einvoicing-participant")));
  const known = { ...saved, participant_id: "0245:1234567890" };
  assert.doesNotMatch(render({ saved: known, mode: Change.Rename }), /type="password"|<select/);
  const key = render({ saved: known, mode: Change.ChangeKey });
  assert.match(key, /type="password"/);
  assert.equal(key.match(/<input /g)?.length, 1);
  assert.doesNotMatch(key, /<select|0245:1234567890/);
});

test("history filters appear only for several accounts and sandbox rows stay marked", () => {
  const { ChannelPicker, PostmanName } = loadSource("modules/einvoicing/ChannelPicker.tsx") as typeof import("../ChannelPicker");
  const history = { filter: "", onFilter() {} };
  assert.equal(renderToStaticMarkup(createElement(ChannelPicker, { channels: [saved], ...history })), "");
  const channels = [saved, { ...saved, name: "Production" }];
  const filter = renderToStaticMarkup(createElement(ChannelPicker, { channels, ...history }));
  assert.equal(filter.match(/<option /g)?.length, 3);
  assert.ok(filter.includes(translate("postman-filter-history")));
  const label = renderToStaticMarkup(createElement(PostmanName, { name: "ipostar-test", environment: ProviderEnvironment.Sandbox }));
  assert.ok(label.includes("ipostar-test") && label.includes(translate("postman-sandbox")));
});
