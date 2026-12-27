import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import { emptyChannel, ipostarEndpoint, Protocol, type Provider } from "./model.ts";

const { ChannelEditor, Editor } = loadSource("modules/einvoicing/postman/ChannelEditor.tsx") as typeof import("./ChannelEditor");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");
const provider: Provider = {
  protocol: Protocol.Ipostar, name: "iPoštár", endpoint: ipostarEndpoint, description: "", documentation_url: "",
  credential_names: ["api_key"], capabilities: [], test_credentials: {}, test_participant_id: "",
};
const preset = { ...emptyChannel("global"), name: "Example", format: "Billing", mapping: "Invoice", disabled: false };
const saved = { ...preset, protocol: Protocol.Ipostar, endpoint: ipostarEndpoint, credentials: { api_key: "" }, disabled: true };
const render = (props: Partial<ComponentProps<typeof ChannelEditor>>) =>
  renderToStaticMarkup(createElement(ChannelEditor, {
    mode: Editor.Connect, saved: preset, providers: [provider], channels: [preset], formats: [], mappings: [],
    status: "", error: "", submit() {}, cancel() {}, ...props,
  }));

test("first connection asks only for the provider and one masked key", () => {
  const html = render({});
  assert.match(html, /<option[^>]*selected=""[^>]*>iPoštár<\/option>/);
  assert.equal(html.match(/<input /g)?.length, 1);
  assert.match(html, /type="password"/);
  assert.ok(html.includes(translate("postman-connect")));
  assert.doesNotMatch(html, /type="checkbox"|<textarea|https:/);
  assert.ok(!html.includes(translate("einvoicing-participant")));
});

test("only Change key asks again and manual Peppol entry disables autocomplete", () => {
  const manual = render({ saved, mode: Editor.Participant });
  assert.match(manual, /autocomplete="off"/i);
  assert.doesNotMatch(manual, /type="password"|<select/);
  const known = { ...saved, participant_id: "0245:1234567890" };
  assert.doesNotMatch(render({ saved: known, mode: Editor.Edit }), /type="password"/);
  const key = render({ saved: known, mode: Editor.Key });
  assert.match(key, /type="password"/);
  assert.equal(key.match(/<input /g)?.length, 1);
  assert.doesNotMatch(key, /<select|0245:1234567890/);
});
