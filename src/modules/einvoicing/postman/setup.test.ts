import assert from "node:assert/strict";
import test from "node:test";
import { emptyChannel, ipostarEndpoint, Protocol, ProviderEnvironment, type Channel } from "./model.ts";
import { canTestChannel, connectionReadiness, saveChannel, storedCredential, testConnection } from "./setup.ts";

const sapi: Channel = {
  ...emptyChannel("company", Protocol.SapiSk), name: "test", endpoint: "https://example.invalid/sapi",
  credentials: { client_id: "", client_secret: "" },
};
const native: Channel = { ...sapi, endpoint: ipostarEndpoint, protocol: Protocol.Ipostar, credentials: { api_key: "" } };

test("credit notes share the account and require both a format and a mapping or neither", () => {
  const routed = { ...sapi, credit_note_format: "CreditNote", credit_note_mapping: "Returns", credentials: {} };
  assert.deepEqual(connectionReadiness(sapi, routed), { canSave: true, canSaveAndTest: true });
  assert.ok(storedCredential(sapi, routed, "client_secret"));
  for (const change of [{ credit_note_mapping: "" }, { credit_note_format: "" }]) {
    assert.deepEqual(connectionReadiness(sapi, { ...routed, ...change }), { canSave: false, canSaveAndTest: false });
  }
});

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
  assert.ok(canTestChannel(native, discovered, discovered.participant_id));
  assert.ok(!canTestChannel(native, discovered, "0245:0000000000"));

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
  assert.deepEqual(connectionReadiness(native, enabled), blocked);
  assert.deepEqual(connectionReadiness(native, enabled, enabled.participant_id), ready);
  const partial = { ...sapi, credentials: { client_id: "" } };
  const active = { ...partial, disabled: false };
  assert.deepEqual(connectionReadiness(partial, partial), offline);
  assert.deepEqual(connectionReadiness(partial, active), blocked);
  assert.deepEqual(connectionReadiness(partial, { ...active, credentials: { client_secret: "test" } }), ready);
  assert.deepEqual(connectionReadiness(sapi, active), ready);
  const http = emptyChannel("company", Protocol.HttpPost);
  assert.deepEqual(connectionReadiness(http, http), offline);
});

function scenario(cancelAt?: string, loaded = native) {
  const calls: string[] = [];
  let active = true;
  const step = (name: string) => {
    calls.push(name);
    if (cancelAt === name) active = false;
  };
  const actions = {
    current: () => active,
    put: async () => { step("put"); return native; },
    onSaved: () => step("close"),
    reload: async () => { step("reload"); return loaded; },
    test: async (profile: string, name: string) => {
      assert.equal(profile, native.profile_name);
      assert.equal(name, native.name);
      step("test");
      return { environment: ProviderEnvironment.Sandbox, company_name: "", company_id: "",
        participant_id: "0245:1234567890", token_seconds: 0, inbox_readable: false };
    },
    onTested: () => step("display"),
  };
  return { calls, actions };
}

test("postman setup stops on unmount or session change after save, reload or test", async () => {
  for (const [cancelAt, expected] of [
    ["put", ["put"]], ["reload", ["put", "close", "reload"]],
    ["test", ["put", "close", "reload", "test"]],
  ] as const) {
    const { calls, actions } = scenario(cancelAt);
    await saveChannel(native, true, actions);
    assert.deepEqual(calls, expected);
  }
  const { calls, actions } = scenario("test");
  await testConnection(native, actions);
  await saveChannel(native, true, actions);
  assert.deepEqual(calls, ["test"]);
});

test("postman setup tests only the reloaded saved route and leaves plain saves offline", async () => {
  for (const changes of [{ profile_name: "other" }, { name: "other" }, { participant_id: "changed" },
    { protocol: Protocol.SapiSk }, { endpoint: "https://other.invalid" }, { credentials: {} }]) {
    const { calls, actions } = scenario(undefined, { ...native, ...changes });
    await saveChannel(native, true, actions);
    assert.deepEqual(calls, ["put", "close", "reload"]);
  }
  const { calls, actions } = scenario();
  await saveChannel(native, false, actions);
  assert.deepEqual(calls, ["put", "close", "reload"]);
  calls.length = 0;
  await saveChannel(native, true, actions);
  assert.deepEqual(calls, ["put", "close", "reload", "test", "display"]);
});

test("postman setup accepts ASCII case changes for the same participant only", async () => {
  const saved = { ...native, participant_id: "9925:BE123" };
  const draft = { ...saved, participant_id: "9925:be123", credentials: {} };
  assert.ok(storedCredential(saved, draft, "api_key"));
  assert.ok(canTestChannel(saved, draft));
  assert.ok(canTestChannel(native, draft, saved.participant_id));
  const changed = { ...draft, participant_id: "9925:BE124" };
  assert.ok(!canTestChannel(saved, changed));
  assert.ok(!canTestChannel({ ...saved, participant_id: "9925:Á" }, { ...draft, participant_id: "9925:á" }));

  const { calls, actions } = scenario(undefined, { ...saved, participant_id: draft.participant_id });
  const put = async () => { calls.push("put"); return saved; };
  await saveChannel(draft, true, { ...actions, put });
  assert.deepEqual(calls, ["put", "close", "reload", "test", "display"]);
  calls.length = 0;
  await saveChannel(changed, true, { ...actions, put });
  assert.deepEqual(calls, ["put"]);
});
