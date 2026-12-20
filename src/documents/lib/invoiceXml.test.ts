import assert from "node:assert/strict";
import test from "node:test";
import { invoiceAvailability, invoiceTarget, issueReviewedInvoice } from "./invoiceXml.ts";
import { standaloneReviewToken } from "../../modules/einvoicing/correction.ts";
import { OfficialLayer, Severity } from "../../modules/einvoicing/officialValidation.ts";

const target = invoiceTarget("A", "9007199254740993", 7, "Peppol");
const check = { xml: "<Invoice/>", issues: [], due_date: "", can_send: true, already_sent: false, review_sha256: "ab".repeat(32),
  official_validation: null, issued_official_validation: null, correction: null };
const preview = { target, check };

test("official validation errors and incomplete reports prevent issuance and delivery even with an older clean report", async () => {
  const saved = { version: "3.0.22", issues: [] };
  const issue = { layer: OfficialLayer.Peppol, severity: Severity.Warning, rule_id: "SK-R-004",
    location: "/Invoice/AccountingSupplierParty", message: "Missing postal code" };
  const warning = { version: "3.1.0", issues: [issue] };
  const fatal = { version: "3.1.0", issues: [{ ...issue, severity: Severity.Error }] };
  assert.ok(invoiceAvailability({ ...check, official_validation: warning }, false).canIssue);
  const issued = { ...check, issued_official_validation: saved };
  assert.ok(invoiceAvailability({ ...issued, official_validation: warning }, true).canSend);
  assert.ok(!invoiceAvailability(issued, true).canSend);
  for (const official_validation of [fatal, { ...warning, version: "" }, { ...warning, issues: [{ ...issue, rule_id: "" }] }]) {
    assert.ok(!invoiceAvailability({ ...issued, official_validation }, true).canSend);
    const result = await issueReviewedInvoice(target, { target, check: { ...check, official_validation } },
      async () => assert.fail(), async () => assert.fail());
    assert.equal(result.kind, "stale");
  }
});

test("reviews cannot follow the user to another profile, invoice, revision or channel", async () => {
  for (const other of [
    invoiceTarget("B", "9007199254740993", 7, "Peppol"),
    invoiceTarget("A", "9007199254740992", 7, "Peppol"),
    invoiceTarget("A", "9007199254740993", 8, "Peppol"),
    invoiceTarget("A", "9007199254740993", 7, "Other"),
  ]) {
    const result = await issueReviewedInvoice(other, preview, async () => assert.fail(), async () => assert.fail());
    assert.equal(result.kind, "stale");
  }
});

test("missing validation, failed checks and possible duplicate delivery block issue and send", async () => {
  for (const change of [{ review_sha256: "" }, { xml: "" }, { can_send: false }, { already_sent: true }]) {
    const result = await issueReviewedInvoice(target, { target, check: { ...check, ...change } },
      async () => assert.fail(), async () => assert.fail());
    assert.equal(result.kind, "stale");
  }
});

test("valid XML can be issued for download while sending is unavailable", () => {
  const unavailable = { ...check, can_send: false };
  assert.deepEqual(invoiceAvailability(unavailable, false), { canIssue: true, canSend: false, localOnly: true });
  assert.deepEqual(invoiceAvailability({ ...unavailable, review_sha256: "" }, false),
    { canIssue: false, canSend: false, localOnly: false });
  assert.deepEqual(invoiceAvailability({ ...check, review_sha256: "" }, true),
    { canIssue: false, canSend: true, localOnly: false });
  assert.equal(invoiceAvailability({ ...check, already_sent: true }, true).canSend, false);
});

test("delivery starts only after successful issuance, with the original exact revision", async () => {
  let issued = false;
  await assert.rejects(issueReviewedInvoice(target, preview, async () => { throw new Error("review again"); },
    async () => assert.fail()), /review again/);
  const result = await issueReviewedInvoice(target, preview, async (review) => {
    assert.deepEqual(review, { channel: "Peppol", review_sha256: check.review_sha256 });
    issued = true;
  }, async (request) => {
    assert.equal(issued, true);
    assert.equal(request.record_id, 0);
    assert.deepEqual(request.document_revision, {
      profile_name: "A", document_id: "9007199254740993", expected_version_number: 7,
    });
    return { check, delivery: null, archive_id: null };
  });
  assert.equal(result.kind, "submitted");
});

test("issuing without a send stays local and a failed send never repeats issuance", async () => {
  let issues = 0;
  const issue = async () => { issues++; };
  const local = await issueReviewedInvoice(target, { target, check: { ...check, can_send: false } }, issue);
  assert.equal(local.kind, "issued");
  assert.equal(issues, 1);
  const cause = new Error("provider unavailable");
  const failed = await issueReviewedInvoice(target, preview, issue, async () => { throw cause; });
  assert.deepEqual(failed, { kind: "send_error", cause });
  assert.equal(issues, 2);
});

test("384 send and issuance require confirmation of the current comparison", async () => {
  const correction = {
    original_number: "INV-13", original_issue_date: "2026-01-02", original_xml_sha256: "d".repeat(64),
    changes: [{ path: "PaymentMeans/PaymentID", before: "364", after: "365", payment_sensitive: true }],
  };
  const current = { ...check, correction };
  const reviewed = { target, check: current };
  assert.equal(standaloneReviewToken({ ...check, review_sha256: "" }), "");
  assert.equal(standaloneReviewToken(current), null);
  assert.equal(standaloneReviewToken(current, { ...current }), null);
  assert.equal(standaloneReviewToken(current, current), check.review_sha256);
  const missing = { ...current, review_sha256: "" };
  assert.equal(standaloneReviewToken(missing, missing), null);
  const empty = { ...current, correction: { ...correction, changes: [] } };
  assert.equal(standaloneReviewToken(empty, empty), null);
  assert.equal(invoiceAvailability(empty, false, empty).canIssue, false);
  assert.equal(invoiceAvailability(current, false).canIssue, false);
  assert.equal(invoiceAvailability(missing, true).canSend, false);
  assert.equal(invoiceAvailability(missing, true, missing).canSend, true);
  assert.equal((await issueReviewedInvoice(target, reviewed, async () => assert.fail())).kind, "stale");
  const result = await issueReviewedInvoice(target, reviewed, async review => {
    assert.equal(review.review_sha256, check.review_sha256);
  }, undefined, current);
  assert.equal(result.kind, "issued");
});
