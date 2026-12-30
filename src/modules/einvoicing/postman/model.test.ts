import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FluentBundle, FluentResource } from "@fluent/bundle";
import { loadSource } from "../../../shared/test/loadSource.ts";
import { deliveryInfo } from "../../../records/lib/lifecycle.ts";
import { DeliveryStatus } from "../delivery.ts";
import {
  capabilityLabels, transferState, canReuseSecrets, channelForSave, credentialFields, emptyChannel,
  ipostarEndpoint, knownProvider, MlsStatus, Protocol, ProviderCapability, ProviderEnvironment,
  selectProvider, TransferStatus, type DeliveryTracking, type Provider,
} from "./model.ts";
import type { Delivery } from "../api";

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

test("provider selection preserves the route supplied by the preset", () => {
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

test("a changed provider or endpoint cannot reuse the saved key", () => {
  const blank = selectProvider(draft, native);
  const id = "0245:1234567890";
  const confirmed = { ...blank, participant_id: id, disabled: false };
  assert.ok(canReuseSecrets(blank, confirmed));
  assert.ok(canReuseSecrets(confirmed, { ...confirmed, participant_id: "0245:0000000000" }));
  assert.deepEqual(channelForSave(confirmed, "").credentials, { api_key: "" });
  assert.ok(canReuseSecrets(confirmed, { ...confirmed, disabled: true }));
  for (const change of [{ profile_name: "other" }, { name: "other" }, { endpoint: "https://other.invalid" },
    { protocol: Protocol.SapiSk }]) {
    assert.ok(!canReuseSecrets(confirmed, { ...confirmed, ...change }));
  }
});

test("postman transfer labels distinguish issuance from delivery and sandbox tests", () => {
  const sent: DeliveryTracking = {
    transfer: TransferStatus.Sent, environment: ProviderEnvironment.Production, mls: MlsStatus.Unspecified,
    failure: "", mls_reason: "", mls_at: "", synced_at: "2026-02-02T09:00:00Z",
    receipt_received: true, has_evidence: true, has_receipt: true,
  };
  const delivery = { status: DeliveryStatus.Accepted, tracking: sent };
  const transferLabel = (item: Parameters<typeof transferState>[0]) => deliveryInfo(transferState(item))?.label;
  assert.equal(transferLabel(delivery), "einvoicing-delivered");
  assert.equal(transferLabel({ ...delivery, tracking: { ...sent, mls: MlsStatus.Rejected } }), "einvoicing-receiver-refused");
  const failed = { ...sent, transfer: TransferStatus.Failed };
  assert.equal(transferLabel({ ...delivery, tracking: failed }), "einvoicing-undelivered");
  assert.equal(transferLabel({ status: DeliveryStatus.Tested, tracking: failed }), "einvoicing-undelivered");
  assert.equal(transferLabel({ status: DeliveryStatus.Tested, tracking: sent }), "einvoicing-delivered");
  assert.equal(transferLabel({ status: DeliveryStatus.Tested, tracking: { ...sent, mls: MlsStatus.Rejected } }), "einvoicing-receiver-refused");
  assert.equal(transferLabel({ status: DeliveryStatus.Submitted, tracking: null }), "einvoicing-waiting");
  assert.equal(transferLabel({ status: DeliveryStatus.Accepted, tracking: null }), "einvoicing-accepted");
});

test("delivery results show the Peppol warning and both failure reasons without opening details", () => {
  const { DeliveryResult } = loadSource("modules/einvoicing/postman/DeliveryTracking.tsx") as typeof import("./DeliveryTracking");
  const { translate } = loadSource("i18n") as typeof import("../../../i18n");
  for (const sandbox of [true, false]) {
    const status = sandbox ? DeliveryStatus.Tested : DeliveryStatus.Accepted;
    const tracking: DeliveryTracking = {
      transfer: TransferStatus.Sent, environment: sandbox ? ProviderEnvironment.Sandbox : ProviderEnvironment.Production,
      mls: MlsStatus.Unspecified, failure: "", mls_reason: "", mls_at: "", synced_at: "2026-02-02T09:00:00Z",
      receipt_received: null, has_evidence: false, has_receipt: false,
    };
    const delivery = { status, tracking, receiver_not_in_peppol: false, submission_advice: "", response: "" };
    const render = (row: typeof delivery) => renderToStaticMarkup(createElement(DeliveryResult, { delivery: row }));
    assert.ok(render(delivery).includes(translate("einvoicing-delivered")));
    const refused = render({ ...delivery, tracking: { ...tracking, mls: MlsStatus.Rejected, mls_reason: "Unsupported document" } });
    assert.ok(refused.includes(translate("einvoicing-receiver-refused")) && refused.includes("Unsupported document"));
    const failed = render({ ...delivery, receiver_not_in_peppol: true,
      tracking: { ...tracking, transfer: TransferStatus.Failed, failure: "Unknown recipient" } });
    // Nothing is ever issued in the sandbox.
    const missing = translate(sandbox ? "postman-receiver-not-registered-test" : "postman-receiver-not-registered");
    assert.ok(failed.includes(missing) && failed.includes("Unknown recipient"));
    assert.ok(failed.includes(translate(sandbox ? "einvoicing-not-delivered" : "einvoicing-undelivered")));
    if (sandbox) assert.doesNotMatch(failed, /issued/i);
    assert.doesNotMatch(failed + refused, /<details/);
    const queued = renderToStaticMarkup(createElement(DeliveryResult, { delivery: { ...delivery,
      status: DeliveryStatus.Submitted, tracking: { ...tracking, transfer: TransferStatus.Queued }, receiver_not_in_peppol: true,
    } }));
    assert.ok(queued.includes(missing));
    // A customer who registered within the last hour gets the invoice in spite of the warning.
    const arrived = render({ ...delivery, receiver_not_in_peppol: true });
    assert.ok(arrived.includes(translate("einvoicing-delivered")) && !arrived.includes(missing));
  }
});

test("a registered customer goes from waiting to delivered and is only refused by an answer", () => {
  const { DeliveryResult, DeliveryTrackingPanel } = loadSource("modules/einvoicing/postman/DeliveryTracking.tsx") as typeof import("./DeliveryTracking");
  const { translate } = loadSource("i18n") as typeof import("../../../i18n");
  // Real sending. The other fields are those of the sandbox of 28 December 2026.
  const step = (status: Delivery["status"], changes: Partial<DeliveryTracking>) => {
    const tracking: DeliveryTracking = {
      transfer: TransferStatus.Queued, environment: ProviderEnvironment.Production, mls: MlsStatus.Unspecified,
      failure: "", mls_reason: "", mls_at: "", synced_at: "2027-01-05T10:00:07Z",
      receipt_received: false, has_evidence: true, has_receipt: false, ...changes,
    };
    const delivery = { id: "3", protocol: Protocol.Ipostar, status, tracking, receiver_not_in_peppol: false,
      submission_advice: "", response: "", http_status: 202, provider_document_id: "812" } as Delivery;
    return renderToStaticMarkup(createElement(DeliveryResult, { delivery })) + renderToStaticMarkup(createElement(DeliveryTrackingPanel, {
      profile: "global", delivery, open: true, toggle() {}, mayReadAccount: false,
    }));
  };
  const labels = ["einvoicing-waiting", "einvoicing-delivered", "einvoicing-receiver-refused", "einvoicing-undelivered"];
  const shows = (html: string, label: string, ...details: string[]) => {
    assert.deepEqual(labels.filter(key => html.includes(">" + translate(key) + "<")), [label]);
    for (const key of details) assert.ok(html.includes(translate(key)), key);
    assert.doesNotMatch(html, /undefined|null/);
  };
  const { Submitted, Accepted } = DeliveryStatus;
  shows(step(Submitted, {}), "einvoicing-waiting", "postman-queued", "postman-no-mls", "postman-as4-missing");
  shows(step(Submitted, { transfer: TransferStatus.Sending }), "einvoicing-waiting", "postman-sending");
  const sent = { transfer: TransferStatus.Sent, receipt_received: true, has_receipt: true };
  // Some access points answer only when they refuse, so this can stay for good.
  shows(step(Accepted, sent), "einvoicing-delivered", "postman-sent", "postman-no-mls", "postman-as4-received", "postman-scope");
  shows(step(Accepted, { ...sent, mls: MlsStatus.Accepted, mls_at: "2027-01-08T10:00:06Z" }), "einvoicing-delivered", "postman-mls-accepted");
  const refused = step(Accepted, { ...sent, mls: MlsStatus.Rejected, mls_reason: "Unknown buyer", mls_at: "2027-01-30T10:00:06Z" });
  shows(refused, "einvoicing-receiver-refused", "einvoicing-correct-issued", "postman-as4-received");
  const failed = step(Accepted, { transfer: TransferStatus.Failed, failure: "The access point did not answer" });
  shows(failed, "einvoicing-undelivered", "einvoicing-give-xml", "postman-as4-missing");
  assert.ok(refused.includes("Unknown buyer") && failed.includes("The access point did not answer"));
});

test("historical submissions direct uncertain outcomes to reconciliation and refusals to manual issue", () => {
  const { DeliveryResult } = loadSource("modules/einvoicing/postman/DeliveryTracking.tsx") as typeof import("./DeliveryTracking");
  const { translate } = loadSource("i18n") as typeof import("../../../i18n");
  const oldAdvice = "Send it again";
  const render = (status: Delivery["status"], submission_advice = oldAdvice) => renderToStaticMarkup(createElement(DeliveryResult, { delivery: {
    status, tracking: null, receiver_not_in_peppol: false, submission_advice, response: "Provider unavailable", can_reconcile: true,
  } }));
  for (const status of [DeliveryStatus.Failed, DeliveryStatus.Unconfirmed, DeliveryStatus.Pending]) {
    const html = render(status);
    assert.ok(html.includes(translate("einvoicing-verify-outcome")));
    assert.ok(!html.includes(oldAdvice));
    assert.ok(!html.includes(translate("einvoicing-failed")) && !html.includes("Provider unavailable"));
  }
  assert.ok(render(DeliveryStatus.Failed, "").includes(translate("einvoicing-uncertain")));
  const refused = render(DeliveryStatus.Rejected);
  assert.ok(refused.includes(translate("einvoicing-fix-refused")));
  assert.ok(!refused.includes(oldAdvice));
  assert.ok(render(DeliveryStatus.Rejected, "").includes("Provider unavailable"));
});

test("postman locales cover every feature label and preserve Fluent arguments", () => {
  assert.deepEqual(Object.keys(capabilityLabels).map(Number), Object.values(ProviderCapability));
  const keys = new Set<string>();
  for (const path of ["model.ts", "saveOriginal.ts", "CreditThreshold.tsx", "InvoicePdf.tsx", "../AttachFile.tsx", "../prepared/PreparedInvoices.tsx",
    "../answers/AnswerFrame.tsx", "../answers/AnswerHistory.tsx", "../answers/RejectInvoice.tsx", "../answers/model.ts", "../answers/outcome.ts", "../received/BulkActions.tsx", "../received/ReceivedLine.tsx", "../received/ReceivedFiles.tsx", "../received/page/SupportDetails.tsx", "../received/page/NotReceived.tsx", "../received/page/InvoicePage.tsx", "../received/page/DecisionCard.tsx", "../received/useReceivedList.ts",
    "../../../shared/record-warnings/RecordWarnings.tsx", "ChannelEditor.tsx", "ChannelSettings.tsx", "ProblemNotice.tsx", "DeliveryTracking.tsx", "../DeliveryRecovery.tsx",
    "../Advanced.tsx", "../ChannelPicker.tsx", "../outgoing/OutgoingInvoices.tsx", "../outgoing/FileActions.tsx", "../outgoing/DraftInvoice.tsx", "../outgoing/History.tsx", "../DigitalPostmanTab.tsx", "../InvoiceTablesTab.tsx", "../useInvoiceSetup.ts",
    "../attachments.ts", "../confirmations.ts", "../ReceivedInbox.tsx", "../EinvoicingPage.tsx", "../../../../src-tauri/src/commands/einvoicing.rs", "../../../../src-tauri/src/commands/einvoicing/postman/mod.rs"]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    for (const match of source.matchAll(/"((?:server-)?postman-[a-z0-9-]+)"/g)) keys.add(match[1]);
  }
  const variables = new Map<string, string[]>();
  for (const locale of ["en", "sk", "cs", "hu"]) {
    const desktop = readFileSync(new URL(`./locales/${locale}.ftl`, import.meta.url), "utf8");
    const server = readFileSync(new URL(`../../../../../server/locales/${locale}/main.ftl`, import.meta.url), "utf8");
    const messages = [...server.matchAll(/^(server-(?:postman-[a-z0-9-]+|invoice-answer-[a-z0-9-]+|template-7d4b1e8a3c62)) = (.+(?:\r?\n[ \t]+.*)*)/gm)];
    if (locale === "en") for (const [, key] of messages) keys.add(key);
    const source = [desktop, ...messages.map(match => match[0])].join("\n");
    assert.doesNotMatch(source, /[;—–]/);
    const lines = [...source.matchAll(/^([a-z0-9-]+) = (.+(?:\r?\n[ \t]+.*)*)/gm)];
    const bundle = new FluentBundle(locale, { useIsolating: false });
    assert.ok(messages.length > 0, locale);
    assert.deepEqual(bundle.addResource(new FluentResource(source)), [], locale);
    assert.equal(lines.length, keys.size, locale);
    assert.deepEqual(new Set(lines.map(match => match[1])), keys, locale);
    for (const [, key, value] of lines) {
      const args = [...new Set(value.match(/\$[a-zA-Z0-9_-]+/g))].sort();
      const pattern = bundle.getMessage(key)?.value;
      assert.ok(pattern, `${locale}.${key}`);
      for (const count of [1, 3, 10]) {
        const errors: Error[] = [];
        bundle.formatPattern(pattern, Object.fromEntries(args.map(arg => [arg.slice(1), count])), errors);
        assert.deepEqual(errors, [], `${locale}.${key}`);
      }
      if (locale === "en") variables.set(key, args);
      else assert.deepEqual(args, variables.get(key), `${locale}.${key}`);
    }
  }
});

test("choosing a provider preserves all document layouts of one account", () => {
  const layouts = [{ type_codes: ["381", "396"], mapping: "Credit", format: "Credit note" }];
  const saved = channelForSave(selectProvider({ ...draft, layouts }, native), "");
  assert.deepEqual(saved.layouts, layouts);
  assert.equal(saved.mapping, draft.mapping);
});

test("provider guidance and routing errors use the selected language", () => {
  const i18n = loadSource("i18n") as typeof import("../../../i18n");
  const document = Object.getOwnPropertyDescriptor(globalThis, "document");
  const language = i18n.getLanguage();
  Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: {} } });
  try {
    for (const locale of ["sk", "cs", "hu"]) {
      i18n.initializeLanguage(locale);
      for (const source of ["SAPI-SK test service", "Submission timed out",
        "The provider rejected the invoice during validation.",
        "Create a separate SAPI client for Kompress in your company's MRP portal.",
        "The invoice is addressed to 0245:1234567890, but this connection receives invoices for 0245:1111111111.",
        "The sender reported by the digital postman differs from the sender on the invoice."]) {
        const rendered = i18n.translateSystemMessage(source);
        assert.notEqual(rendered, source, locale + " " + source);
        if (source.includes("0245:")) {
          assert.ok(rendered.includes("0245:1234567890") && rendered.includes("0245:1111111111"));
        }
      }
    }
  } finally {
    i18n.initializeLanguage(language);
    if (document) Object.defineProperty(globalThis, "document", document);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
