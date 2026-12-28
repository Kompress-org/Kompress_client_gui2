import assert from "node:assert/strict";
import test from "node:test";
import { canAddTestInvoice, ProviderCapability, emptyChannel, ipostarEndpoint, Protocol, ProviderEnvironment, type Channel } from "./model.ts";
import { canGoLive, canTestChannel, Change, currentChannel, saveChannel, storedCredential, Waiting } from "./setup.ts";

const sapi: Channel = {
  ...emptyChannel("global"), name: "test", endpoint: "https://example.invalid/sapi",
  credentials: { client_id: "", client_secret: "" },
};
const native: Channel = { ...sapi, endpoint: ipostarEndpoint, protocol: Protocol.Ipostar, credentials: { api_key: "" } };

test("postman setup requires entered or genuinely stored credentials for both connection tests", () => {
  const missing = { ...native, credentials: {} };
  assert.ok(!canTestChannel(missing));
  assert.ok(!storedCredential(missing, missing, "api_key"));
  assert.ok(!canTestChannel(missing, { ...missing, credentials: { api_key: "  " } }));
  assert.ok(canTestChannel(missing, { ...missing, credentials: { api_key: "example" } }));
  assert.ok(storedCredential(native, missing, "api_key"));
  assert.ok(canTestChannel(native));
  assert.ok(!canTestChannel({ ...native, disabled: false }));
  const discovered = { ...missing, disabled: false, participant_id: "0245:1234567890" };
  assert.ok(canTestChannel(native, discovered));

  const partial = { ...sapi, credentials: { client_id: "" } };
  assert.ok(!canTestChannel(partial));
  assert.ok(canTestChannel(partial, { ...partial, credentials: { client_secret: "test" } }));
  assert.ok(!canTestChannel(sapi, { ...sapi, credentials: {}, endpoint: "https://other.invalid" }));
  assert.ok(!canTestChannel({ ...sapi, endpoint: "" }));
  assert.ok(canTestChannel(sapi));
});

const current = {
  ...native, name: "ipostar-test", disabled: false, participant_id: "0245:1234567890",
  account: { id: "1", environment: ProviderEnvironment.Sandbox, first_document: "", until: "", sent: null, received: null, may_lookup_participant: false, may_read_account: false, activated: false },
};
const previous = { ...current, disabled: true, name: "Former", account: { ...current.account, id: "2" } };

test("one existing sandbox account is current regardless of name or order", () => {
  assert.equal(currentChannel([previous, current]), current);
  assert.equal(currentChannel([current]), current);
  assert.equal(currentChannel([previous]), undefined);
  assert.equal(currentChannel([current, { ...previous, disabled: false }]), undefined);
});

test("an activated sandbox account is connected for real sending only once", () => {
  const activated = { ...previous, account: { ...previous.account, activated: true } };
  const live = { ...current, name: "Real", account: { ...current.account, id: "3", environment: ProviderEnvironment.Production } };
  assert.ok(canGoLive(activated, [activated, current]));
  assert.ok(!canGoLive(activated, [activated, live]));
  assert.ok(canGoLive(activated, [activated, { ...live, participant_id: "0245:2020654321" }]));
  assert.ok(!canGoLive(previous, [previous, current]));
});

test("a failed final receive switches only after an explicit decision and keeps the key", async () => {
  const draft = { ...native, name: "New", credentials: { api_key: "example" } };
  for (const allow of [false, true]) {
    const attempts: Waiting[] = [];
    const result = await saveChannel(draft, Change.Connect, [previous, current], {
      current: () => true,
      put: async (input, change, expected, waiting) => {
        assert.equal(input, draft);
        assert.equal(change, Change.Connect);
        assert.deepEqual(expected, ["1"]);
        attempts.push(waiting);
        return waiting === Waiting.Fetch ? { InboxPending: {} } : { Saved: { channel: native, test: null } };
      },
      confirm: async () => allow,
    });
    assert.deepEqual(attempts, allow ? [Waiting.Fetch, Waiting.SwitchAnyway] : [Waiting.Fetch]);
    assert.equal(result && "Saved" in result, allow ? true : undefined);
  }
});

test("a rejected key never offers to switch anyway", async () => {
  const draft = { ...native, name: "New", credentials: { api_key: "refused" } };
  const rejected = { Rejected: { reason: "Invalid API key." } } as const;
  const result = await saveChannel(draft, Change.Connect, [current], {
    current: () => true,
    put: async () => rejected,
    confirm: async () => assert.fail("A key error is not an inbox failure"),
  });
  assert.equal(result, rejected);
  assert.equal(draft.credentials.api_key, "refused");
});

test("Use again needs no new key and stops when the session changes", async () => {
  let active = true;
  let calls = 0;
  const result = await saveChannel(previous, Change.UseAgain, [current, previous], {
    current: () => active,
    put: async (input, change, expected) => {
      calls++;
      assert.equal(change, Change.UseAgain);
      assert.equal(input.account?.id, "2");
      assert.deepEqual(expected, ["1"]);
      assert.equal(input.credentials.api_key, "");
      return { InboxPending: {} };
    },
    confirm: async () => { active = false; return true; },
  });
  assert.equal(calls, 1);
  assert.equal(result, undefined);
});

test("test invoice controls need an active capable sandbox", () => {
  const channel = { ...current, capabilities: [ProviderCapability.SandboxInbox] };
  assert.ok(canAddTestInvoice(channel));
  assert.ok(!canAddTestInvoice(current));
  assert.ok(!canAddTestInvoice({ ...channel, disabled: true }));
  for (const environment of [ProviderEnvironment.Production, ProviderEnvironment.Unspecified]) {
    assert.ok(!canAddTestInvoice({ ...channel, account: { ...current.account, environment } }));
  }
});
