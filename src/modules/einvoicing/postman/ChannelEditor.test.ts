import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import { canTestChannel, Change, currentChannel, storedCredential } from "./setup.ts";
import { installed } from "../presets.ts";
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

test("ipostar-test alone opens To send and Received without offering Apply or losing the stored key", async t => {
  const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
  const { InvoiceTabs } = loadSource("modules/einvoicing/EinvoicingPage") as typeof import("../EinvoicingPage");
  const { einvoicingApi } = loadSource("modules/einvoicing/api") as typeof import("../api");
  const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
  const rights = loadSource("auth/authz") as typeof import("../../../auth/authz");
  const confirm = loadSource("shared/layout/ConfirmDialogProvider") as typeof import("../../../shared/layout/ConfirmDialogProvider");
  const modules = loadSource("workspace/useModuleConfiguration") as typeof import("../../../workspace/useModuleConfiguration");
  t.mock.method(rights, "canManage", () => true);
  t.mock.method(rights, "permitsTable", () => true);
  t.mock.method(confirm, "useConfirm", () => async () => assert.fail("Unexpected confirmation"));
  t.mock.method(modules, "useModuleTree", () => undefined);
  const channel = { ...saved, name: "ipostar-test", disabled: false, participant_id: "0245:1234567890" };
  const account = { id: "9007199254740993", environment: ProviderEnvironment.Sandbox, first_document: "", until: "", sent: null, received: null };
  t.mock.method(transport, "invoke", async (command: string, args: unknown) => {
    assert.equal(command, "einvoicing_list_channels");
    assert.deepEqual(args, { payload: { profile_name: "global", include_history: false } });
    return [{ channel, account }];
  });
  const channels = await einvoicingApi.einvoicingChannels("global");
  const activeChannel = currentChannel(channels);
  assert.ok(activeChannel && canTestChannel(activeChannel));
  assert.equal(activeChannel.account?.id, account.id);
  assert.ok(storedCredential(activeChannel, activeChannel, "api_key"));
  const setup = { name: "Example", route: preset, blueprint: "" };
  assert.ok(installed(setup, channels));
  const scope = { kind: "profile" as const, profile_name: "global" };
  for (const active of ["send", "received", "postman"] as const) {
    const html = renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(InvoiceTabs, {
      scope: "global", tab: active, enabled: true, filter: "", onFilter() {}, onSwitch() {},
      modules: { scope, loading: false, error: "", canInspect: true, refresh() {}, revision: 1,
        configuration: { scope, effective_modules: ["einvoicing"], selected_modules: ["einvoicing"],
          available_modules: ["einvoicing"], modules: [], accounting_currency: "EUR", data_access_requests: [] } },
      postman: { profile: "global", channels, providers: [provider], formats: [], mappings: [], presets: [setup],
        showInvoices() {}, verified() {}, async saved() {} },
    })));
    const triggers = html.match(/<button[^>]*role="tab"[^>]*>/g) ?? [];
    assert.equal(triggers.length, 3);
    for (const trigger of triggers.slice(0, 2)) assert.doesNotMatch(trigger, /\sdisabled=|aria-disabled="true"/);
    assert.ok(html.includes(translate("postman-to-send")) && html.includes(translate("postman-received")));
    assert.match(html, /ipostar-test/);
    assert.ok(html.includes(translate("postman-sandbox")));
    const action = active === "send" ? "einvoicing-send-heading" : active === "received" ? "einvoicing-receive" : "postman-change-key";
    assert.ok(html.includes(translate(action)), action);
    assert.ok(!html.includes(translate("postman-connect-first")));
    assert.doesNotMatch(html, />\s*Apply\b|type="password"/);
  }
});
