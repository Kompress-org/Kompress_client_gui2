import assert from "node:assert/strict";
import test from "node:test";
import { canCreateCreditNote, invoiceAvailability, invoiceChannel, invoiceDeliveryDetails, invoiceRoot, invoiceTarget, issueReviewedInvoice } from "./invoiceXml.ts";
import type { Delivery } from "../../modules/einvoicing/api.ts";
import { DeliveryStatus } from "../../modules/einvoicing/delivery.ts";
import { Protocol, TransferStatus } from "../../modules/einvoicing/postman/model.ts";
import { SendingState, type InvoiceSending } from "../../modules/einvoicing/sending.ts";
import { OfficialLayer } from "../../modules/einvoicing/local_validation/report.ts";
import { ProviderCheck, Severity } from "../../modules/einvoicing/validation.ts";

const target = invoiceTarget("A", "9007199254740993", 7, "Peppol");
const check = { xml: "<Invoice/>", issues: [], due_date: "", can_send: true, already_sent: false, review_sha256: "ab".repeat(32),
  official_validation: null, issued_official_validation: null, requires_provider_validation: true, provider_findings_omitted: 0,
  correction: null, sending_state: 1 as const, provider_check: ProviderCheck.Passed };
const preview = { target, check };

test("suggest a single matching invoice or credit note channel and leave ambiguous routes to the user", () => {
  const channels = [{ name: "A", mapping: "sales", credit_note_mapping: "returns" }, { name: "B", mapping: "returns", credit_note_mapping: "" }];
  const mappings = [
    { name: "sales", table_name: "invoices", root_element: "Invoice" },
    { name: "returns", table_name: "invoices", root_element: "CreditNote" },
  ];
  const choose = (type: string) => invoiceChannel(JSON.stringify({ type }), "invoices", channels, mappings);
  assert.equal(choose("380"), "A");
  assert.equal(choose("384"), "A");
  assert.equal(choose("381"), "A");
  assert.equal(choose(""), "");
  channels.push({ name: "C", mapping: "other", credit_note_mapping: "returns" });
  assert.equal(choose("381"), "");
});

test("only a sent invoice can start a credit note, never a credit note or an open transfer", () => {
  const sent: InvoiceSending = { document_revision: target.document_revision, state: SendingState.Sent,
    delivery_id: "9223372036854775807", delivery_channel: "Peppol", due_date: "", can_send: false, environment: 0 };
  const upload = { id: sent.delivery_id, channel: sent.delivery_channel, protocol: Protocol.Ipostar,
    status: DeliveryStatus.Accepted, tracking: { transfer: TransferStatus.Queued } } as Delivery;
  const invoice = invoiceRoot('{"type":"380"}');
  const confirmed = { ...upload, tracking: { ...upload.tracking!, transfer: TransferStatus.Sent } };
  assert.ok(canCreateCreditNote(invoice, sent, confirmed));
  assert.ok(!canCreateCreditNote(invoice, sent, upload));
  assert.ok(!canCreateCreditNote(invoice, sent, { ...confirmed, id: "123" }));
  assert.ok(!canCreateCreditNote(invoice, null));
  for (const data of ['{"type":"381"}', '{"type":381}', '{}']) {
    assert.ok(!canCreateCreditNote(invoiceRoot(data), sent, confirmed));
  }
  for (const state of Object.values(SendingState)) {
    assert.equal(canCreateCreditNote(invoice, { ...sent, state }, confirmed), state === SendingState.Sent);
  }
});

test("the provider can block issue even without a detailed finding, an outage allows issue", async () => {
  const failed = { ...check, provider_check: ProviderCheck.Failed };
  assert.equal(await issueReviewedInvoice(target, { target, check: failed }, async () => assert.fail()), "stale");
  assert.equal(invoiceAvailability(failed, true).canSend, false);
  const offline = { ...check, provider_check: ProviderCheck.Unavailable, can_send: false };
  assert.equal(await issueReviewedInvoice(target, { target, check: offline }, async () => {}), "issued");
  assert.equal(invoiceAvailability({ ...offline, issues: [{
    severity: Severity.Error, table_name: "Orders", column_name: "Price", path: "Amount", message: "Invalid",
  }] }, false).canIssue, false);
});

test("sending tells the user about a second provider check only for sendable issues", () => {
  for (const issued of [false, true]) {
    const checked = issued ? { ...check, review_sha256: "" } : check;
    assert.equal(invoiceAvailability(checked, issued).showProviderCheck, issued);
    assert.equal(invoiceAvailability(checked, issued).canSend, issued);
    assert.equal(invoiceAvailability(checked, issued, false).showProviderCheck, false);
    for (const change of [{ requires_provider_validation: false }, { already_sent: true }, { can_send: false }]) {
      assert.equal(invoiceAvailability({ ...checked, ...change }, issued).showProviderCheck, false);
    }
  }
});

test("delivery details keep findings without XML or reports", () => {
  const warning = { severity: Severity.Warning, table_name: "", column_name: "", path: "SAPI /Invoice", message: "Missing reference" };
  const complete = { issues: [warning], provider_findings_omitted: 0 };
  const limited = { issues: Array(100).fill(warning), provider_findings_omitted: 7 };
  const response = { ...check, issued_official_validation: { version: "3.0.22", issues: [] } };
  assert.deepEqual(invoiceDeliveryDetails({ ...response, ...complete }, null),
    { error: null, findings: complete });
  assert.deepEqual(invoiceDeliveryDetails({ ...response, ...limited }, "blocked"),
    { error: "blocked", findings: limited });
  assert.equal(invoiceDeliveryDetails(check, null), null);
  assert.equal(invoiceDeliveryDetails(null, "pending"), null);
});

test("local XML advice is optional even when the previous and current reports disagree", async () => {
  const saved = { version: "3.0.22", issues: [] };
  const issue = { layer: OfficialLayer.Peppol, severity: Severity.Warning, rule_id: "SK-R-004",
    location: "/Invoice/AccountingSupplierParty", message: "Missing postal code" };
  const warning = { version: "3.1.0", issues: [issue] };
  const fatal = { version: "3.1.0", issues: [{ ...issue, severity: Severity.Error }] };
  assert.ok(invoiceAvailability({ ...check, official_validation: warning }, false).canIssue);
  const issued = { ...check, issued_official_validation: saved };
  assert.ok(invoiceAvailability({ ...issued, official_validation: warning }, true).canSend);
  assert.ok(invoiceAvailability(issued, true).canSend);
  for (const official_validation of [null, fatal, { ...warning, version: "" }, { ...warning, issues: [{ ...issue, rule_id: "" }] }]) {
    assert.ok(invoiceAvailability({ ...issued, issued_official_validation: fatal, official_validation }, true).canSend);
    const response = { check: { ...check, can_send: false,
      issues: [{ severity: Severity.Error, table_name: "", column_name: "", path: "SAPI SK-04 /Invoice", message: "Missing VAT ID" }] },
      delivery: null, archive_id: null };
    const result = await issueReviewedInvoice(target, { target, check: { ...check, official_validation } },
      async () => {});
    assert.equal(result, "issued");
    assert.equal(invoiceAvailability(response.check, true).canSend, false);
  }
  const mandatoryError = { ...check, official_validation: saved,
    issues: [{ severity: Severity.Error, table_name: "", column_name: "", path: "/Invoice", message: "Total mismatch" }] };
  assert.equal(invoiceAvailability(mandatoryError, false).canIssue, false);
  assert.equal(invoiceAvailability(mandatoryError, true).canSend, false);
});

test("reviews cannot follow the user to another profile, invoice, revision or channel", async () => {
  for (const other of [
    invoiceTarget("B", "9007199254740993", 7, "Peppol"),
    invoiceTarget("A", "9007199254740992", 7, "Peppol"),
    invoiceTarget("A", "9007199254740993", 8, "Peppol"),
    invoiceTarget("A", "9007199254740993", 7, "Other"),
  ]) {
    const result = await issueReviewedInvoice(other, preview, async () => assert.fail());
    assert.equal(result, "stale");
  }
});

test("missing XML or a missing review prevents issuance", async () => {
  for (const change of [{ review_sha256: "" }, { xml: "" }]) {
    const result = await issueReviewedInvoice(target, { target, check: { ...check, ...change } },
      async () => assert.fail());
    assert.equal(result, "stale");
  }
});

test("valid XML can be issued for download while sending is unavailable", () => {
  const unavailable = { ...check, can_send: false };
  assert.deepEqual(invoiceAvailability(unavailable, false),
    { canConfirm: false, canIssue: true, canSend: false, showProviderCheck: false, localOnly: true });
  assert.deepEqual(invoiceAvailability({ ...unavailable, review_sha256: "" }, false),
    { canConfirm: false, canIssue: false, canSend: false, showProviderCheck: false, localOnly: false });
  assert.deepEqual(invoiceAvailability({ ...check, review_sha256: "" }, true),
    { canConfirm: false, canIssue: false, canSend: true, showProviderCheck: true, localOnly: false });
  assert.equal(invoiceAvailability({ ...check, already_sent: true }, true).canSend, false);
  assert.equal(invoiceAvailability(unavailable, true).canSend, false);
});

test("issuance only freezes the reviewed XML, even if an earlier edition was sent", async () => {
  await assert.rejects(issueReviewedInvoice(target, preview, async () => { throw new Error("review again"); }), /review again/);
  for (const change of [{}, { can_send: false }, { already_sent: true }]) {
    const draft = { ...check, ...change };
    assert.equal(invoiceAvailability(draft, false).canSend, false);
    let issued = 0;
    const result = await issueReviewedInvoice(target, { target, check: draft }, async review => {
      assert.deepEqual(review, { channel: "Peppol", review_sha256: check.review_sha256 });
      issued++;
    });
    assert.equal(result, "issued");
    assert.equal(issued, 1);
  }
  assert.deepEqual(Object.keys(target).sort(), ["channel", "document_revision", "profile_name"]);
  assert.deepEqual(target.document_revision, {
    profile_name: "A", document_id: "9007199254740993", expected_version_number: 7,
  });
});

test("384 send and issuance require confirmation of the current comparison", async () => {
  const correction = {
    original_number: "INV-13", original_issue_date: "2026-01-02", original_xml_sha256: "d".repeat(64),
    changes: [{ path: "PaymentMeans/PaymentID", before: "364", after: "365", payment_sensitive: true }],
  };
  const current = { ...check, correction };
  const reviewed = { target, check: current };
  const missing = { ...current, review_sha256: "" };
  const empty = { ...current, correction: { ...correction, changes: [] } };
  assert.equal(invoiceAvailability(empty, false, true, empty).canIssue, false);
  const blocked = { ...current, issues: [{ severity: Severity.Error, table_name: "", column_name: "", path: "/Invoice", message: "Invalid data" }] };
  for (const draft of [empty, missing, blocked, { ...current, xml: "" }]) {
    assert.equal(invoiceAvailability(draft, false).canConfirm, false);
  }
  const local = { ...current, can_send: false,
    issues: [{ severity: Severity.Warning, table_name: "", column_name: "", path: "Channel", message: "Provider required" }] };
  assert.equal(invoiceAvailability(local, false, false).canConfirm, true);
  assert.equal(invoiceAvailability(local, false, false, local).canIssue, true);
  assert.equal(invoiceAvailability(local, true).canConfirm, false);
  assert.equal(invoiceAvailability(blocked, true).canConfirm, false);
  assert.equal(invoiceAvailability({ ...current, already_sent: true }, true).canConfirm, false);
  assert.equal(invoiceAvailability(missing, true, false).canConfirm, false);
  assert.equal(invoiceAvailability(missing, true).canConfirm, true);
  assert.equal(invoiceAvailability(current, false).canConfirm, true);
  assert.equal(invoiceAvailability(current, false, true, current).canConfirm, true);
  assert.equal(invoiceAvailability(current, false).canIssue, false);
  assert.equal(invoiceAvailability(current, false).showProviderCheck, false);
  assert.equal(invoiceAvailability(current, false, false, current).canSend, false);
  assert.equal(invoiceAvailability(current, false, true, current).canSend, false);
  assert.equal(invoiceAvailability(missing, true).canSend, false);
  assert.equal(invoiceAvailability(missing, true, true, missing).canSend, true);
  assert.equal(await issueReviewedInvoice(target, reviewed, async () => assert.fail()), "stale");
  const result = await issueReviewedInvoice(target, reviewed, async review => {
    assert.equal(review.review_sha256, check.review_sha256);
  }, current);
  assert.equal(result, "issued");
});
