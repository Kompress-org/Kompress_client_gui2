import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DeliveryStatus } from "../delivery.ts";
import {
  transferLabel, canReuseSecrets, canSync, channelForSave, credentialFields, discovering, emptyChannel,
  ipostarEndpoint, knownProvider, MlsStatus, Protocol, ProviderCapability, ProviderEnvironment,
  selectProvider, TransferStatus, type DeliveryTracking, type Provider,
} from "./model.ts";

const native: Provider = {
  protocol: Protocol.Ipostar, name: "iPoštár", endpoint: ipostarEndpoint, documentation_url: "", description: "",
  capabilities: [ProviderCapability.Receive, ProviderCapability.Send], credential_names: ["api_key"],
  test_credentials: {}, test_participant_id: "",
};
const sapi: Provider = {
  ...native, name: "SAPI test", protocol: Protocol.SapiSk, endpoint: "https://example.invalid/sapi",
  credential_names: ["client_id", "client_secret"], test_participant_id: "0245:1000000000",
  test_credentials: { client_id: "public", client_secret: "test" },
};
const draft = { ...emptyChannel("profile"), name: "test", mapping: "mapping", format: "format" };

test("postman setup fills available Slovak preset defaults and respects edited mappings", () => {
  const format = "Peppol BIS Billing 3.0 (SK eFaktúra)";
  const mapping = "Peppol invoice";
  const channel = emptyChannel("profile", [{ name: format }], [{ name: mapping }]);
  assert.equal(channel.format, format);
  assert.equal(channel.mapping, mapping);
  assert.ok(channel.disabled);
  assert.equal(emptyChannel("different").mapping, "");
  assert.equal(selectProvider(draft, native).mapping, draft.mapping);
  assert.equal(selectProvider(draft, sapi).format, draft.format);
});

test("postman switching providers clears secrets and pins native URL", () => {
  const sample = selectProvider(draft, sapi);
  assert.deepEqual(sample.credentials, sapi.test_credentials);
  const other = selectProvider(sample, { ...native, test_credentials: sapi.test_credentials, endpoint: sapi.endpoint });
  assert.equal(other.endpoint, "https://ipostar.app/api/v1");
  assert.deepEqual(other.credentials, {});
  assert.equal(other.participant_id, "");
  assert.deepEqual(credentialFields(Protocol.Ipostar, { ...native, credential_names: ["client_id", "api_key"] }), ["api_key"]);
  const saved = channelForSave({ ...other, credentials: { api_key: "example", ...sapi.test_credentials } }, "Authorization: test");
  assert.deepEqual(saved.credentials, { api_key: "example" });
  assert.deepEqual(saved.headers, {});
  assert.equal(knownProvider([sapi, native], saved), native);
  assert.deepEqual(selectProvider(saved).credentials, {});
  assert.deepEqual(channelForSave(selectProvider(saved), "").credentials, { client_id: "", client_secret: "" });
  const custom = channelForSave(sample, "X-Mode: a:b\nX-Token:");
  assert.deepEqual(custom.headers, { "X-Mode": "a:b", "X-Token": "" });
});

test("postman discovery retains the masked key for the tested identity and no other account", () => {
  const blank = selectProvider(draft, native);
  const id = "0245:1234567890";
  const confirmed = { ...blank, participant_id: id, disabled: false };
  assert.ok(discovering(blank));
  assert.ok(!discovering(confirmed));
  assert.ok(!discovering(draft));
  assert.ok(canReuseSecrets(blank, confirmed, id));
  assert.ok(!canReuseSecrets(blank, confirmed, "0245:0000000000"));
  assert.ok(!canReuseSecrets(blank, confirmed));
  assert.deepEqual(channelForSave(confirmed, "").credentials, { api_key: "" });
  assert.ok(canReuseSecrets(confirmed, { ...confirmed, disabled: true }));
  for (const change of [{ profile_name: "other" }, { name: "other" }, { endpoint: "https://other.invalid" },
    { protocol: Protocol.SapiSk }, { participant_id: "0245:0000000000" }]) {
    assert.ok(!canReuseSecrets(confirmed, { ...confirmed, ...change }));
  }
});

test("postman status refresh is bound to the active channel and a trackable native submission", () => {
  const channel = { ...selectProvider(draft, native), disabled: false, participant_id: "0245:1234567890" };
  const submission = { protocol: Protocol.Ipostar, status: DeliveryStatus.Accepted, channel: channel.name, provider_document_id: "123" };
  for (const status of [DeliveryStatus.Submitted, DeliveryStatus.Accepted, DeliveryStatus.Tested]) {
    assert.ok(canSync(channel, { ...submission, status }));
  }
  assert.ok(!canSync({ ...channel, disabled: true }, submission));
  assert.ok(!canSync({ ...channel, name: "changed" }, submission));
  assert.ok(!canSync(channel, { ...submission, provider_document_id: "" }));
  assert.ok(!canSync(channel, { ...submission, protocol: Protocol.SapiSk }));
  assert.ok(!canSync({ ...channel, protocol: Protocol.SapiSk }, submission));
  for (const status of [DeliveryStatus.Pending, DeliveryStatus.Rejected, DeliveryStatus.Unconfirmed, DeliveryStatus.Failed]) {
    assert.ok(!canSync(channel, { ...submission, status }));
  }
});

test("postman transfer labels distinguish issuance from delivery and sandbox tests", () => {
  const sent: DeliveryTracking = {
    transfer: TransferStatus.Sent, environment: ProviderEnvironment.Production, mls: MlsStatus.Unspecified,
    failure: "", mls_reason: "", mls_at: "", synced_at: "2026-02-02T09:00:00Z",
    receipt_received: true, has_evidence: true, has_receipt: true,
  };
  const delivery = { status: DeliveryStatus.Accepted, tracking: sent };
  assert.equal(transferLabel(delivery), "einvoicing-delivered");
  assert.equal(transferLabel({ ...delivery, tracking: { ...sent, mls: MlsStatus.Rejected } }), "einvoicing-receiver-refused");
  const failed = { ...sent, transfer: TransferStatus.Failed };
  assert.equal(transferLabel({ ...delivery, tracking: failed }), "einvoicing-undelivered");
  assert.equal(transferLabel({ status: DeliveryStatus.Tested, tracking: failed }), "einvoicing-tested");
  assert.equal(transferLabel({ status: DeliveryStatus.Submitted, tracking: null }), "einvoicing-waiting");
  assert.equal(transferLabel({ status: DeliveryStatus.Accepted, tracking: null }), "einvoicing-accepted");
});

test("postman locales cover every feature label and preserve Fluent arguments", () => {
  const keys = new Set<string>();
  for (const path of ["model.ts", "ChannelSettings.tsx", "DeliveryTracking.tsx", "../DeliveryRecovery.tsx",
    "../ReceivedInbox.tsx", "../EinvoicingPage.tsx"]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    for (const match of source.matchAll(/"(postman-[a-z0-9-]+)"/g)) keys.add(match[1]);
  }
  const variables = new Map<string, string[]>();
  for (const locale of ["en", "sk", "cs", "hu"]) {
    const source = readFileSync(new URL(`./locales/${locale}.ftl`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /[;—–]/);
    const lines = [...source.matchAll(/^(postman-[a-z0-9-]+) = (.+)$/gm)];
    assert.equal(lines.length, keys.size, locale);
    assert.deepEqual(new Set(lines.map(match => match[1])), keys, locale);
    for (const [, key, value] of lines) {
      const args = [...value.matchAll(/\$[a-z]+/g)].map(match => match[0]).sort();
      if (locale === "en") variables.set(key, args);
      else assert.deepEqual(args, variables.get(key), `${locale}.${key}`);
    }
  }
});
