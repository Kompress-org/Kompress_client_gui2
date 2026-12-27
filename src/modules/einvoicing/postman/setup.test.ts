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

function scenario(failAt?: number, cancelAt?: number) {
  const calls: string[] = [];
  const writes: Channel[] = [];
  let saved = native;
  let active = true;
  const step = (name: string) => {
    calls.push(name);
    if (cancelAt === calls.length) active = false;
    if (failAt === calls.length) throw new Error("failed");
  };
  const actions: ChannelActions = {
    current: () => active,
    put: async draft => {
      step(draft.participant_id ? "save ID" : "save key");
      writes.push(draft);
      saved = { ...draft, credentials: { api_key: "" } };
      return saved;
    },
    onSaved: channel => assert.deepEqual(channel.credentials, { api_key: "" }),
    reload: async name => {
      assert.equal(name, saved.name);
      step("reload");
      return { ...saved };
    },
    test: async (profile, name) => {
      assert.equal(profile, "global");
      assert.equal(name, saved.name);
      step(saved.participant_id ? "test ID" : "test key");
      return { environment: ProviderEnvironment.Sandbox, company_name: "Example", company_id: "123",
        participant_id: id, token_seconds: 0, inbox_readable: !!saved.participant_id };
    },
  };
  return { calls, actions, writes };
}

const order = ["save key", "reload", "test key", "save ID", "reload", "test ID"];

test("Connect saves and tests twice, sending the key only once", async () => {
  const { calls, actions, writes } = scenario();
  const checked = await connectChannel(entered, actions);
  assert.deepEqual(calls, order);
  assert.deepEqual(writes, [entered, { ...native, participant_id: id }]);
  assert.ok(checked?.result.inbox_readable);
  assert.ok(checked.channel.disabled);
  assert.equal(checked.channel.participant_id, id);
  assert.equal(checked.result.company_name, "Example");
});

test("Connect stops at the first failure or session change", async () => {
  for (let i = 1; i <= order.length; i++) {
    const failure = scenario(i);
    await assert.rejects(connectChannel(entered, failure.actions), /failed/);
    assert.deepEqual(failure.calls, order.slice(0, i));
    const cancelled = scenario(undefined, i);
    assert.equal(await connectChannel(entered, cancelled.actions), undefined);
    assert.deepEqual(cancelled.calls, order.slice(0, i));
    await testConnection(native, cancelled.actions);
    assert.deepEqual(cancelled.calls, order.slice(0, i));
  }
});

test("a saved key survives ID discovery, correction, reload and switching on and off", async () => {
  const { calls, actions, writes } = scenario();
  const discovered = await connectChannel(entered, actions);
  assert.ok(discovered);
  calls.length = 0;
  let channel = discovered.channel;
  for (const disabled of [true, false, true]) {
    const draft = { ...channel, disabled, participant_id: "0245:1234567891", credentials: {} };
    assert.ok(storedCredential(channel, draft, "api_key"));
    assert.ok(canTestChannel(channel, draft));
    const loaded = await saveChannel(draft, actions);
    assert.ok(loaded && canTestChannel(loaded));
    channel = loaded;
  }
  assert.equal(writes.filter(item => item.credentials.api_key).length, 1);
  assert.deepEqual(calls, ["save ID", "reload", "save ID", "reload", "save ID", "reload"]);
});

test("Connect leaves a missing ID for manual entry and rejects a different account", async () => {
  const { calls, actions } = scenario();
  const account = await connectChannel(entered, { ...actions, test: async (...args) =>
    ({ ...await actions.test(...args), participant_id: "" }) });
  assert.ok(account && !account.channel.participant_id && canTestChannel(account.channel));
  assert.deepEqual(calls, order.slice(0, 3));
  for (const change of [{ company_id: "other" }, { environment: ProviderEnvironment.Production }, { participant_id: "0245:9999999999" }]) {
    const attempt = scenario();
    const result = await connectChannel(entered, { ...attempt.actions, test: async (...args) =>
      ({ ...await attempt.actions.test(...args), ...(attempt.writes.length === 2 ? change : {}) }) });
    assert.equal(result, undefined);
  }
});

test("postman setup tests only the reloaded saved route and leaves plain saves offline", async () => {
  for (const changes of [{ profile_name: "other" }, { name: "other" }, { participant_id: "changed" },
    { protocol: Protocol.SapiSk }, { endpoint: "https://other.invalid" }, { credentials: {} }]) {
    const { calls, actions } = scenario();
    const checked = await connectChannel(entered, { ...actions, reload: async () => ({ ...native, ...changes }) });
    assert.equal(checked, undefined);
    assert.deepEqual(calls, ["save key"]);
  }
  const { calls, actions } = scenario();
  await saveChannel(native, actions);
  assert.deepEqual(calls, ["save key", "reload"]);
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
    const previous = { environment, company_id: "123", company_name: "Example", participant_id: id,
      token_seconds: 0, inbox_readable: true };
    const changed = await changeKey({ ...active, credentials: entered.credentials }, active, previous, actions);
    const same = environment === ProviderEnvironment.Sandbox;
    assert.equal(changed?.channel.disabled, !same);
    assert.ok(writes[0].disabled);
    assert.equal(writes.length, same ? 2 : 1);
    if (same) assert.deepEqual(writes[1], active);
  }
});
