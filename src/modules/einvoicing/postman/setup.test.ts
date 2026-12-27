import assert from "node:assert/strict";
import test from "node:test";
import { emptyChannel, ipostarEndpoint, Protocol, ProviderEnvironment, type Channel } from "./model.ts";
import { canTestChannel, changeKey, connectChannel, connectionReadiness, sameTestTarget, saveChannel, storedCredential, testConnection, type ChannelActions } from "./setup.ts";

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

test("postman setup requires a key to save discovery and credentials to enable SAPI", () => {
  const blocked = { canSave: false, canSaveAndTest: false };
  const ready = { canSave: true, canSaveAndTest: true };
  const offline = { canSave: true, canSaveAndTest: false };
  const copied = { ...native, credentials: {} };
  assert.deepEqual(connectionReadiness(copied, copied), blocked);
  assert.deepEqual(connectionReadiness(copied, { ...copied, credentials: { api_key: "  " } }), blocked);
  assert.deepEqual(connectionReadiness(copied, { ...copied, credentials: { api_key: "example" } }), ready);
  assert.deepEqual(connectionReadiness(native, copied), ready);
  const enabled = { ...copied, disabled: false, participant_id: "9925:BE123" };
  assert.deepEqual(connectionReadiness(native, enabled), ready);
  const partial = { ...sapi, credentials: { client_id: "" } };
  const active = { ...partial, disabled: false };
  assert.deepEqual(connectionReadiness(partial, partial), offline);
  assert.deepEqual(connectionReadiness(partial, active), blocked);
  assert.deepEqual(connectionReadiness(partial, { ...active, credentials: { client_secret: "test" } }), ready);
  assert.deepEqual(connectionReadiness(sapi, active), ready);
});

const id = "0245:1234567890";
const entered = { ...native, credentials: { api_key: "example" } };

const account = { environment: ProviderEnvironment.Sandbox, company_name: "Example", company_id: "123",
  participant_id: id, token_seconds: 0, inbox_readable: true };

function scenario() {
  const writes: Channel[] = [];
  const actions: ChannelActions = {
    current: () => true,
    put: async (draft, connect) => {
      assert.equal(draft.profile_name, "global");
      if (draft.credentials.api_key) assert.ok(connect);
      writes.push(draft);
      const channel = { ...draft, participant_id: draft.participant_id || id, credentials: { api_key: "" } };
      return { channel, result: connect ? { ...account, participant_id: channel.participant_id } : null };
    },
    test: async () => assert.fail("Connect must not retest after committing"),
  };
  return { actions, writes };
}

test("Connect requests verification and sends the key once", async () => {
  const { actions, writes } = scenario();
  const checked = await connectChannel(entered, actions);
  assert.deepEqual(writes, [entered]);
  assert.deepEqual(checked, { channel: { ...native, participant_id: id }, result: account });
});

test("Connect keeps a verified key when the provider omits the ID", async () => {
  const { actions } = scenario();
  const checked = await connectChannel(entered, { ...actions, put: async () => ({
    channel: native, result: { ...account, participant_id: "", inbox_readable: false },
  }) });
  assert.ok(checked && !checked.channel.participant_id);
  assert.ok(storedCredential(checked.channel, { ...checked.channel, participant_id: id }, "api_key"));
});

test("rejected first, replacement and added keys never trigger a fallback write", async () => {
  const { actions } = scenario();
  const attempts: boolean[] = [];
  actions.put = async (_, connect) => {
    attempts.push(connect);
    throw new Error("refused");
  };
  const existing = { ...native, participant_id: id, disabled: false };
  await assert.rejects(connectChannel(entered, actions), /refused/);
  await assert.rejects(changeKey({ ...entered, participant_id: id }, existing, account, actions), /refused/);
  await assert.rejects(connectChannel({ ...entered, name: "New" }, actions), /refused/);
  await assert.rejects(saveChannel(entered, actions), /refused/);
  assert.deepEqual(attempts, [true, true, true, true]);
  assert.deepEqual(existing, { ...native, participant_id: id, disabled: false });
});

test("Connect discards stale replies and stops on a session change", async () => {
  for (const change of [{ profile_name: "other" }, { name: "other" }, { participant_id: "changed" },
    { protocol: Protocol.SapiSk }, { endpoint: "https://other.invalid" }, { credentials: {} }]) {
    const { actions } = scenario();
    const result = await connectChannel(entered, { ...actions, put: async () =>
      ({ channel: { ...native, participant_id: id, ...change }, result: account }) });
    assert.equal(result, undefined);
  }
  const { actions, writes } = scenario();
  let active = true;
  const cancelled = { ...actions, current: () => active, put: async (...args: Parameters<ChannelActions["put"]>) => {
    active = false;
    return actions.put(...args);
  } };
  assert.equal(await connectChannel(entered, cancelled), undefined);
  assert.equal(await connectChannel(entered, cancelled), undefined);
  assert.equal(await testConnection(native, cancelled), undefined);
  assert.equal(writes.length, 1);
});

test("a saved key survives ID discovery, correction, reload and switching on and off", async () => {
  const { actions, writes } = scenario();
  const discovered = await connectChannel(entered, actions);
  assert.ok(discovered);
  let channel = discovered.channel;
  for (const disabled of [true, false, true]) {
    const draft = { ...channel, disabled, participant_id: "0245:1234567891", credentials: {} };
    assert.ok(storedCredential(channel, draft, "api_key"));
    assert.ok(canTestChannel(channel, draft));
    const saved = await saveChannel(draft, actions);
    assert.ok(saved && canTestChannel(saved.channel));
    channel = { ...saved.channel };
  }
  assert.equal(writes.filter(item => item.credentials.api_key).length, 1);
});

test("an unchanged save keeps the verified company and environment", async () => {
  const { actions } = scenario();
  for (const disabled of [true, false]) {
    const channel = { ...native, participant_id: id, disabled };
    const previous = { channel, result: account };
    assert.deepEqual(await saveChannel(channel, actions, previous), previous);
    const updated = await saveChannel({ ...channel, participant_id: "0245:1234567891" }, actions, previous);
    assert.equal(updated?.result, null);
  }
});

test("postman setup accepts ASCII case changes for the same participant only", () => {
  const saved = { ...native, participant_id: "9925:BE123" };
  assert.ok(sameTestTarget(saved, { ...saved, participant_id: "9925:be123" }));
  assert.ok(!sameTestTarget(saved, { ...saved, participant_id: "9925:BE124" }));
  assert.ok(!sameTestTarget({ ...saved, participant_id: "9925:Á" }, { ...saved, participant_id: "9925:á" }));
});

test("Change key restores only an already confirmed active account", async () => {
  const active = { ...native, participant_id: id, disabled: false };
  for (const environment of [ProviderEnvironment.Sandbox, ProviderEnvironment.Production]) {
    const { actions, writes } = scenario();
    const changed = await changeKey({ ...active, credentials: entered.credentials }, active, { ...account, environment }, actions);
    const same = environment === ProviderEnvironment.Sandbox;
    assert.equal(changed?.channel.disabled, !same);
    assert.ok(writes[0].disabled);
    assert.equal(writes.length, same ? 2 : 1);
    if (same) assert.deepEqual(writes[1], active);
  }
});
