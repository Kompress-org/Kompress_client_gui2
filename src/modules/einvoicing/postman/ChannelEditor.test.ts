import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import { canTestChannel, Change, currentChannel, saveChannel, storedCredential, Waiting } from "./setup.ts";
import { hasInvoiceRoute, SlovakPreset, type TablePreview } from "../presets.ts";
import { ProviderCapability, ProviderEnvironment, channelForSave, emptyChannel, ipostarEndpoint, Protocol, type Provider } from "./model.ts";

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
    presets: [{ name: "Example", route: preset, description: "", blueprint_json: "", withoutChannel: "" }], needsId: false, status: "", submit() {}, ...props,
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

test("Connect requires an explicit setup on first use and selects the matching address book on reload", t => {
  const setup = loadSource("modules/einvoicing/useInvoiceSetup") as typeof import("../useInvoiceSetup");
  const route = { format: preset.format, mapping: preset.mapping, layouts: preset.layouts };
  const presets = [SlovakPreset.Standalone, SlovakPreset.Warehouse].map(name =>
    ({ name, route, description: "", blueprint_json: "", withoutChannel: "" }));
  let previews: TablePreview[] = presets.map(item => ({ preset: item, state: { kind: "missing" } }));
  t.mock.method(setup, "useInvoicePreviews", () => ({ previews, refresh() {} }));
  const fresh = render({ presets });
  assert.match(fresh, /<option value="choose"[^>]*selected=""/);
  assert.ok(fresh.includes(translate("postman-tables-warehouse")) && fresh.includes(translate("einvoicing-sk-title")));
  for (const installed of presets) {
    previews = [{ preset: installed, state: { kind: "ready" } }];
    const html = render({ presets, channels: [preset] });
    assert.ok(html.includes('value="' + installed.name + '" selected=""'));
    assert.ok(!html.includes(translate("postman-tables-choose")));
    assert.ok(html.includes(translate(installed.name === SlovakPreset.Warehouse ? "postman-tables-warehouse-description" : "postman-tables-description")));
  }
  previews = presets.map(item => ({ preset: item, state: { kind: "conflict", items: ["einvoices"] } }));
  const blocked = render({ presets, channels: [{ ...preset, mapping: "Other" }] });
  assert.ok(blocked.includes(translate("einvoicing-preset-blocked")));
  assert.doesNotMatch(blocked, /sk-efaktura-peppol-bis3/);
  const custom = render({ presets, formats: [{ name: "Custom", root_element: "Invoice" }],
    mappings: [{ name: "Other", table_name: "custom", root_element: "Invoice" }] });
  assert.ok(custom.includes(translate("postman-custom")));
  assert.doesNotMatch(custom, /sk-efaktura-peppol-bis3/);
});

test("Connect and Switch keep a configured invoice route when a table plan conflicts or is denied", t => {
  const setup = loadSource("modules/einvoicing/useInvoiceSetup") as typeof import("../useInvoiceSetup");
  const presets = [SlovakPreset.Standalone, SlovakPreset.Warehouse].map(name =>
    ({ name, route: preset, description: "", blueprint_json: "", withoutChannel: "" }));
  const providers = [{ ...provider, name: "Test", protocol: Protocol.SapiSk, endpoint: "https://example.invalid",
    credential_names: ["client_id", "client_secret"], test_participant_id: "0245:1000000000",
    test_credentials: { client_id: "public", client_secret: "test" } }];
  const current = { ...saved, disabled: false, participant_id: "0245:1234567890" };
  let previews: TablePreview[];
  t.mock.method(setup, "useInvoicePreviews", () => ({ previews, refresh() {} }));
  for (const state of [{ kind: "conflict" as const, items: ["einvoices"] }, { kind: "error" as const, message: "Denied" }]) {
    previews = presets.map(item => ({ preset: item, state }));
    assert.match(render({ providers, presets }), /<button[^>]*type="submit"[^>]*disabled=""/);
    for (const channel of [preset, saved, current]) {
      const html = render({ channels: [channel], providers, presets });
      assert.ok(html.includes(translate(channel === current ? "postman-switch" : "postman-connect")));
      assert.ok(html.includes(translate("postman-tables-existing")));
      assert.ok(!html.includes(translate("einvoicing-preset-blocked")));
      assert.doesNotMatch(html, /Denied|sk-efaktura-peppol-bis3|<button[^>]*type="submit"[^>]*disabled=""/);
    }
  }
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

test("an activated sandbox account is connected once more under a free name with its stored key", () => {
  const sandbox = { ...saved, disabled: false, name: "iPoštár", participant_id: "0245:1234567890" };
  const html = render({ saved: sandbox, channels: [sandbox], mode: Change.GoLive });
  assert.match(html, /<input [^>]*value="iPoštár 2"/);
  assert.ok(html.includes(translate("postman-go-live")) && html.includes(translate("einvoicing-credential-keep")));
  assert.doesNotMatch(html, /<select|<button[^>]*\sdisabled=""/);
  const typed = render({ saved: { ...sandbox, credentials: { api_key: "replacement" } }, channels: [sandbox], mode: Change.GoLive });
  assert.match(typed, /type="password"[^>]*value="replacement"/);
  // The server still has the saved key, so an emptied field is enough.
  const emptied = render({ saved: { ...sandbox, credentials: {} }, channels: [sandbox], mode: Change.GoLive });
  assert.doesNotMatch(emptied, /<button[^>]*\sdisabled=""/);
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

test("ipostar-test alone opens Outgoing invoices and Received without offering Apply or losing the stored key", async t => {
  const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
  const { InvoiceTabs, loadSetup, initialTab } = loadSource("modules/einvoicing/EinvoicingPage") as typeof import("../EinvoicingPage");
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
  const account = { id: "9007199254740993", environment: ProviderEnvironment.Sandbox, first_document: "", until: "", sent: null, received: null,
    may_lookup_participant: true, may_read_account: true, activated: false };
  const blueprint_json = JSON.stringify({ profile: { einvoicing: { channels: [preset] } } });
  let saves = 0;
  t.mock.method(transport, "invoke", async (command: string, args: Record<string, unknown>) => {
    switch (command) {
      case "einvoicing_list_channels":
        assert.deepEqual(args, { payload: { profile_name: "global", include_history: false } });
        return [{ channel: { ...channel }, account: { ...account } }];
      case "einvoicing_list_formats": return { formats: [{ name: preset.format, root_element: "Invoice" }] };
      case "xml_list_mappings": return { mappings: [{ name: preset.mapping, table_name: "issued", root_element: "Invoice" }] };
      case "einvoicing_list_presets": return { presets: [{ name: preset.name, blueprint_json }] };
      case "einvoicing_list_providers": return { providers: [{ ...provider, capabilities: [
        ProviderCapability.ParticipantLookup, ProviderCapability.Credit,
      ] }] };
      case "einvoicing_put_channel": {
        assert.equal(args.change, Change.Rename);
        assert.equal(args.target, account.id);
        assert.deepEqual(args.expected, [account.id]);
        assert.equal(args.waiting, Waiting.Fetch);
        const renamed = args.channel as typeof channel;
        assert.deepEqual(renamed.credentials, { api_key: "" });
        channel.name = renamed.name;
        saves++;
        return { Saved: { channel, test: null } };
      }
      default: assert.fail(command);
    }
  });
  const setup = await loadSetup("global", false);
  const { channels } = setup;
  assert.equal(initialTab(channels), "outgoing");
  assert.equal(initialTab(channels, "received"), "received");
  const activeChannel = currentChannel(channels);
  assert.ok(activeChannel && canTestChannel(activeChannel));
  assert.equal(activeChannel.account?.id, account.id);
  assert.ok(storedCredential(activeChannel, activeChannel, "api_key"));
  assert.ok(hasInvoiceRoute(setup.presets[0], channels));
  const scope = { kind: "profile" as const, profile_name: "global" };
  const panel = (active: "outgoing" | "received" | "postman" | "tables", data = setup, enabled = true) => renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(InvoiceTabs, {
      scope: "global", tab: active, enabled, filter: "", onFilter() {}, onSwitch() {},
      modules: { scope, loading: false, error: "", canInspect: true, refresh() {}, revision: 1,
        configuration: { scope, effective_modules: ["einvoicing"], selected_modules: ["einvoicing"],
          available_modules: ["einvoicing"], modules: [], accounting_currency: "EUR", data_access_requests: [] } },
      postman: { profile: "global", ...data,
        showInvoices() {}, verified() {}, async saved() {} },
    })));
  const empty = await loadSetup("global", true);
  const tabs = panel(initialTab(empty.channels), empty, false).match(/<button[^>]*role="tab"[^>]*>/g) ?? [];
  assert.equal(tabs.length, 4);
  for (const trigger of tabs.slice(0, 2)) assert.match(trigger, /\sdisabled=|aria-disabled="true"/);
  for (const trigger of tabs.slice(2)) assert.doesNotMatch(trigger, /\sdisabled=|aria-disabled="true"/);
  assert.match(tabs[3], /aria-selected="true"/);
  assert.match(panel("postman", empty, false), /type="password"/);
  for (const active of ["outgoing", "received", "postman"] as const) {
    const html = panel(active);
    const triggers = html.match(/<button[^>]*role="tab"[^>]*>/g) ?? [];
    assert.equal(triggers.length, 4);
    for (const trigger of triggers.slice(0, 2)) assert.doesNotMatch(trigger, /\sdisabled=|aria-disabled="true"/);
    assert.ok(html.includes(translate("outgoing-title")) && html.includes(translate("postman-received")));
    if (active === "outgoing") {
      assert.doesNotMatch(html, /ipostar-test/);
      assert.ok(html.includes(translate("outgoing-history")));
    } else {
      assert.match(html, /ipostar-test/);
      assert.ok(html.includes(translate("postman-sandbox")));
    }
    const action = active === "outgoing" ? "outgoing-intro" : active === "received" ? "einvoicing-received" : "postman-change-key";
    assert.ok(html.includes(translate(action)), action);
    assert.ok(!html.includes(translate("postman-setup")));
    assert.ok(!html.includes(">" + translate("postman-connect") + "<"));
    assert.doesNotMatch(html, /type="password"/);
    if (active !== "postman") assert.equal(html.split(">" + translate("common-refresh") + "</button>").length, 2, "one Refresh");
  }
  assert.ok(panel("postman").includes(translate("postman-threshold-label")));
  account.may_lookup_participant = false;
  account.may_read_account = false;
  const limited = await loadSetup("global", false);
  assert.ok(!panel("postman", limited).includes(translate("postman-threshold-label")));
  account.activated = true;
  const activated = panel("postman", await loadSetup("global", false));
  for (const key of ["postman-go-live", "postman-switch"]) assert.ok(activated.includes(translate(key)), key);
  assert.ok(activated.includes(translate("postman-go-live-help", { name: "ipostar-test" })));
  assert.ok(!activated.includes(translate("postman-change-key")));
  account.activated = false;
  const earlier = { ...activeChannel, name: "Former", disabled: true, account: { ...account, id: "2", activated: true } };
  const former = panel("postman", { ...limited, channels: [...limited.channels, earlier] });
  assert.ok(former.includes(translate("postman-go-live")) && former.includes(translate("postman-change-key")));
  assert.ok(!former.includes(translate("postman-reuse")));
  const draft = channelForSave({ ...activeChannel, credentials: {}, name: "Renamed" }, "");
  const outcome = await saveChannel(draft, Change.Rename, channels, {
    current: () => true, put: einvoicingApi.einvoicingPutChannel,
    confirm: async () => assert.fail("A rename never switches accounts"),
  });
  assert.equal(saves, 1);
  assert.ok(outcome && "Saved" in outcome);
  const reloaded = await loadSetup("global", false);
  const renamed = currentChannel(reloaded.channels);
  assert.ok(renamed && renamed.name === "Renamed" && renamed.account?.id === account.id);
  assert.ok(storedCredential(renamed, renamed, "api_key") && canTestChannel(renamed));
  assert.equal(initialTab(reloaded.channels), "outgoing");
  assert.doesNotMatch(panel("postman", reloaded), /type="password"/);
});
