import assert from "node:assert/strict";
import test from "node:test";
import type { Delivery } from "../../modules/einvoicing/api.ts";
import { DeliveryStatus } from "../../modules/einvoicing/delivery.ts";
import { MlsStatus, Protocol, ProviderEnvironment, TransferStatus } from "../../modules/einvoicing/postman/model.ts";
import { DocumentState } from "./documentSnapshot.ts";
import { awaitingSubmission, createInvoiceHistory, invoiceDelivery } from "./invoiceDelivery.ts";

const channel = "Peppol";
const edition = {
  state: DocumentState.Finalized, document_id: "9007199254740993", version_number: 11,
  invoice_xml: { channel, xml_sha256: "a".repeat(64) },
};
const revision = { profile_name: "A", document_id: edition.document_id, expected_version_number: edition.version_number };
const delivery: Delivery = {
  id: "91", channel, record_id: "43", document_revision: revision, status: DeliveryStatus.Accepted,
  document_sha256: edition.invoice_xml.xml_sha256, http_status: 200, response: "", created_at: "2026-02-02T10:00:00Z",
  provider_document_id: "provider", archive_requested: false, archive_id: null, retried: false, can_reconcile: false,
  protocol: Protocol.SapiSk, submission_origin: "", submission_key: "", tracking: null, reconciliation: null,
};

test("a single channel read covers the list and the detail, matching only the exact issued revision", async () => {
  let reads = 0;
  const newer = { ...edition, version_number: 15 };
  const history = createInvoiceHistory("A", async (profile, name) => {
    reads++;
    assert.equal(profile, "A");
    assert.equal(name, channel);
    const other = { ...revision, expected_version_number: newer.version_number };
    return [
      delivery,
      { ...delivery, document_revision: null },
      { ...delivery, document_revision: { ...other, profile_name: "B" } },
      { ...delivery, document_revision: { ...other, document_id: "9007199254740992" } },
      { ...delivery, document_revision: other, channel: "Other" },
    ];
  });
  assert.equal(history.lookup({ ...edition, invoice_xml: null }), null);
  assert.equal(history.lookup({ ...edition, state: DocumentState.Draft }), null);
  assert.equal(history.lookup(edition)?.status, "loading");
  assert.ok(!awaitingSubmission(history.lookup(edition)));
  await Promise.all([history.load(channel), history.load(channel)]);
  await history.load(channel.toUpperCase());
  assert.equal(reads, 1);
  history.setDeadline(edition, "2026-03-01");
  assert.equal(history.lookup(edition)?.deadline, "2026-03-01");
  assert.equal(history.lookup(newer)?.deadline, undefined);
  assert.equal(history.lookup(edition)?.status, "sent");
  assert.equal(history.lookup(newer)?.status, "unsent");
  assert.ok(awaitingSubmission(history.lookup(newer)));
  assert.ok(!awaitingSubmission(history.lookup(edition)));
  assert.ok(!awaitingSubmission(history.lookup({ ...edition, invoice_xml: undefined })));
  const otherProfile = createInvoiceHistory("B", async () => [delivery]);
  await otherProfile.load(channel);
  assert.equal(otherProfile.lookup(edition)?.status, "unsent");
});

test("reconciliation replaces a pending result and late reads cannot overwrite the refreshed edition", async () => {
  let resolve!: (deliveries: Delivery[]) => void;
  let latest: Delivery = { ...delivery, status: DeliveryStatus.Pending };
  let first = true;
  const history = createInvoiceHistory("A", () => {
    if (!first) return Promise.resolve([latest, { ...delivery, status: DeliveryStatus.Rejected }]);
    first = false;
    return new Promise<Delivery[]>(done => { resolve = done; });
  });
  const slow = history.load(channel);
  await history.load(channel, true);
  assert.equal(history.lookup(edition)?.status, "sending");
  assert.ok(!history.lookup(edition)?.canSubmit);
  latest = { ...delivery, reconciliation: {
    previous_status: DeliveryStatus.Pending, decided_at: delivery.created_at, decided_by: "operator", evidence: "confirmed",
  } };
  await history.load(channel, true);
  resolve([]);
  await slow;
  assert.equal(history.lookup(edition)?.status, "sent");
  latest = { ...latest, status: DeliveryStatus.Rejected };
  await history.load(channel, true);
  assert.equal(history.lookup(edition)?.status, "rejected");
  assert.ok(history.lookup(edition)?.canSubmit);
});

test("failed history reads cannot turn into an unsent warning or enable sending", async () => {
  const history = createInvoiceHistory("A", async () => { throw new Error("offline"); });
  await history.load(channel);
  assert.equal(history.lookup(edition)?.status, "unavailable");
  assert.ok(!history.lookup(edition)?.canSubmit);
  assert.ok(!awaitingSubmission(history.lookup(edition)));
});

test("a superseded failure does not hide the current attempt", async () => {
  const history = createInvoiceHistory("A", async () => [
    { ...delivery, status: DeliveryStatus.Failed, retried: true },
    { ...delivery, status: DeliveryStatus.Unconfirmed },
  ]);
  await history.load(channel);
  assert.equal(history.lookup(edition)?.status, "unconfirmed");
  assert.ok(!history.lookup(edition)?.canSubmit);
  assert.ok(!awaitingSubmission(history.lookup(edition)));
  assert.deepEqual(invoiceDelivery({ ...delivery, status: DeliveryStatus.Failed }), { status: "failed", canSubmit: true });
});

test("provider acceptance does not hide transfer, rejection or simulation", () => {
  const tracked = (transfer: TransferStatus, mls: MlsStatus = MlsStatus.Unspecified) =>
    invoiceDelivery({ ...delivery, protocol: Protocol.Ipostar, tracking: {
      transfer, mls, environment: ProviderEnvironment.Production, failure: "", mls_reason: "", mls_at: "",
      synced_at: delivery.created_at, has_evidence: false, has_receipt: false, receipt_received: null,
    } });
  assert.equal(invoiceDelivery({ ...delivery, protocol: Protocol.Ipostar }).status, "unconfirmed");
  for (const transfer of [TransferStatus.Queued, TransferStatus.Sending]) {
    assert.equal(tracked(transfer).status, "sending");
    assert.ok(!tracked(transfer).canSubmit);
  }
  assert.equal(tracked(TransferStatus.Unspecified).status, "unconfirmed");
  assert.equal(tracked(TransferStatus.Sent).status, "sent");
  assert.equal(tracked(TransferStatus.Sent, MlsStatus.Rejected).status, "rejected");
  assert.equal(tracked(TransferStatus.Sent, MlsStatus.Simulated).sandbox, true);
  assert.equal(tracked(TransferStatus.Failed).status, "failed");
  assert.ok(!tracked(TransferStatus.Failed).canSubmit);
  assert.ok(awaitingSubmission(tracked(TransferStatus.Issued)));
  assert.ok(!tracked(TransferStatus.Issued).canSubmit);
});
