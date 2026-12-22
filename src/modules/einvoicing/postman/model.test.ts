import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DeliveryStatus } from "../delivery.ts";
import {
  archivePending, awaitsUpdate, canReuseSecrets, canSync, channelForSave, credentialFields, discovering, emptyChannel,
  ipostarEndpoint, isPostman, knownProvider, MlsStatus, Protocol, ProviderCapability, ProviderEnvironment,
  selectProvider, transferConfirmed, TransferStatus, type DeliveryTracking, type Provider,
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
const draft = { ...emptyChannel("profile", Protocol.SapiSk), name: "test", mapping: "mapping", format: "format" };

test("postman setup fills available Slovak preset defaults and respects edited mappings", () => {
  const format = "Peppol BIS Billing 3.0 (SK eFaktúra)";
  const mapping = "Peppol invoice";
  const channel = emptyChannel("profile", Protocol.SapiSk, [{ name: format }], [{ name: mapping }]);
  assert.equal(channel.format, format);
  assert.equal(channel.mapping, mapping);
  assert.ok(channel.disabled);
  assert.equal(emptyChannel("different", Protocol.SapiSk).mapping, "");
  assert.equal(selectProvider(draft, native).mapping, draft.mapping);
  assert.equal(selectProvider(draft, sapi).format, draft.format);
});

test("postman switching providers clears secrets, pins native URL and keeps HTTP POST separate", () => {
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
  const http = channelForSave({ ...saved, protocol: Protocol.HttpPost }, "X-Mode: a:b\nX-Token:");
  assert.equal(isPostman(http.protocol), false);
  assert.deepEqual(http.credentials, {});
  assert.deepEqual(http.headers, { "X-Mode": "a:b", "X-Token": "" });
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

test("postman status refresh is bound to the active channel and an accepted native submission", () => {
  const channel = { ...selectProvider(draft, native), disabled: false, participant_id: "0245:1234567890" };
  const submission = { protocol: Protocol.Ipostar, status: DeliveryStatus.Accepted, channel: channel.name, provider_document_id: "123",
    reconciliation: null };
  assert.ok(canSync(channel, submission));
  assert.ok(!canSync({ ...channel, disabled: true }, submission));
  assert.ok(!canSync({ ...channel, name: "changed" }, submission));
  assert.ok(!canSync(channel, { ...submission, provider_document_id: "" }));
  for (const protocol of [Protocol.SapiSk, Protocol.HttpPost]) {
    assert.ok(!canSync(channel, { ...submission, protocol }));
    assert.ok(!canSync({ ...channel, protocol }, submission));
  }
  for (const status of [DeliveryStatus.Pending, DeliveryStatus.Rejected, DeliveryStatus.Unconfirmed, DeliveryStatus.Failed]) {
    assert.ok(!canSync(channel, { ...submission, status }));
  }
  const decided = { evidence: "ticket", decided_at: "", decided_by: "", contradicted: false };
  const released = { ...submission, status: DeliveryStatus.Rejected,
    reconciliation: { ...decided, previous_status: DeliveryStatus.Accepted } };
  assert.ok(canSync(channel, released));
  assert.ok(!canSync(channel, { ...released, reconciliation: { ...decided, previous_status: DeliveryStatus.Unconfirmed } }));
});

test("only a confirmed transfer can be waiting for automatic archiving", () => {
  const accepted = { status: DeliveryStatus.Accepted, archive_requested: true, archive_id: null,
    protocol: Protocol.SapiSk, tracking: null };
  assert.ok(archivePending(accepted));
  assert.ok(!archivePending({ ...accepted, archive_id: "9223372036854775807" }));
  assert.ok(!archivePending({ ...accepted, archive_requested: false }));
  for (const status of [DeliveryStatus.Pending, DeliveryStatus.Rejected, DeliveryStatus.Unconfirmed, DeliveryStatus.Failed]) {
    assert.ok(!archivePending({ ...accepted, status }));
  }
  const native = { ...accepted, protocol: Protocol.Ipostar };
  assert.ok(!archivePending(native));
  for (const transfer of Object.values(TransferStatus)) {
    const delivery = { ...native, tracking: { transfer } as DeliveryTracking };
    assert.equal(transferConfirmed(delivery), transfer === TransferStatus.Sent);
    assert.equal(archivePending(delivery), transfer === TransferStatus.Sent);
  }
});

test("postman transfer completion does not imply an MLS response or recorded evidence", () => {
  const sent: DeliveryTracking = {
    transfer: TransferStatus.Sent, environment: ProviderEnvironment.Production, mls: MlsStatus.Unspecified,
    failure: "", mls_reason: "", mls_at: "", synced_at: "2026-02-02T09:00:00Z",
    receipt_received: true, has_evidence: true, has_receipt: true,
  };
  assert.ok(awaitsUpdate(sent));
  for (const mls of [MlsStatus.Rejected, MlsStatus.Accepted, MlsStatus.Simulated]) {
    assert.ok(!awaitsUpdate({ ...sent, mls }));
    assert.ok(awaitsUpdate({ ...sent, mls, has_evidence: false }));
  }
  assert.ok(awaitsUpdate({ ...sent, transfer: TransferStatus.Queued }));
  assert.ok(!awaitsUpdate({ ...sent, transfer: TransferStatus.Failed }));
  assert.ok(!awaitsUpdate({ ...sent, transfer: TransferStatus.Issued }));
});

test("postman locales cover every feature label and preserve Fluent arguments", () => {
  const keys = new Set<string>();
  for (const path of ["model.ts", "ChannelSettings.tsx", "DeliveryTracking.tsx", "../DeliveryRecovery.tsx",
    "../ReceivedInbox.tsx", "../EinvoicingPage.tsx", "../../../documents/components/InvoiceXmlDialog.tsx"]) {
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
