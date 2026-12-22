import assert from "node:assert/strict";
import test from "node:test";
import { invoiceAvailability, invoiceDeliveryDetails, invoiceTarget, issueReviewedInvoice } from "./invoiceXml.ts";
import { correctionFieldLabel, standaloneReviewToken } from "../../modules/einvoicing/correction.ts";
import { OfficialLayer } from "../../modules/einvoicing/local_validation/report.ts";
import { Severity } from "../../modules/einvoicing/validation.ts";

const target = invoiceTarget("A", "9007199254740993", 7, "Peppol");
const check = { xml: "<Invoice/>", issues: [], due_date: "", can_send: true, already_sent: false, review_sha256: "ab".repeat(32),
  official_validation: null, issued_official_validation: null, requires_provider_validation: true, provider_findings_omitted: 0,
  correction: null };
const preview = { target, check };

test("payment provider identifiers are labelled separately from account IDs", () => {
  const path = "Invoice/cac:PaymentMeans/cac:PayeeFinancialAccount/cac:FinancialInstitutionBranch/cbc:ID";
  assert.equal(correctionFieldLabel(path.replace("cac:FinancialInstitutionBranch/", "")), null);
  assert.equal(correctionFieldLabel(path), "einvoicing-correction-provider-id");
  assert.equal(correctionFieldLabel(path.replace("PaymentMeans", "PaymentMeans[2]")), "einvoicing-correction-provider-id");
});

test("provider validation hint follows the checked channel for sendable drafts and issued XML", () => {
  for (const issued of [false, true]) {
    const checked = issued ? { ...check, review_sha256: "" } : check;
    assert.equal(invoiceAvailability(checked, issued).showProviderCheck, true);
    assert.equal(invoiceAvailability(checked, issued, false).showProviderCheck, false);
    for (const change of [{ requires_provider_validation: false }, { already_sent: true }, { can_send: false }]) {
      assert.equal(invoiceAvailability({ ...checked, ...change }, issued).showProviderCheck, false);
    }
  }
});

test("delivery details label each send action and keep findings without XML or reports", () => {
  const warning = { severity: Severity.Warning, path: "SAPI /Invoice", message: "Missing reference" };
  const complete = { issues: [warning], provider_findings_omitted: 0 };
  const limited = { issues: Array(100).fill(warning), provider_findings_omitted: 7 };
  const response = { ...check, issued_official_validation: { version: "3.0.22", issues: [] } };
  for (const issued of [false, true]) {
    const title = issued ? "documents-xml-delivery-details" : "documents-xml-send-result";
    assert.deepEqual(invoiceDeliveryDetails(issued, { ...response, ...complete }, null),
      { title, error: null, findings: complete });
    assert.deepEqual(invoiceDeliveryDetails(issued, { ...response, ...limited }, "blocked"),
      { title, error: "blocked", findings: limited });
    assert.equal(invoiceDeliveryDetails(issued, check, null), null);
  }
  assert.equal(invoiceDeliveryDetails(true, null, "pending"), null);
  assert.deepEqual(invoiceDeliveryDetails(false, null, "pending"),
    { title: "documents-xml-send-result", error: "pending", findings: null });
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
      issues: [{ severity: Severity.Error, path: "SAPI SK-04 /Invoice", message: "Missing VAT ID" }] },
      delivery: null, archive_id: null };
    const result = await issueReviewedInvoice(target, { target, check: { ...check, official_validation } },
      async () => {}, async () => response);
    assert.deepEqual(result, { kind: "submitted", response });
    assert.equal(invoiceAvailability(response.check, true).canSend, false);
  }
  const mandatoryError = { ...check, official_validation: saved,
    issues: [{ severity: Severity.Error, path: "/Invoice", message: "Total mismatch" }] };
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
  assert.deepEqual(invoiceAvailability(unavailable, false),
    { canConfirm: false, canIssue: true, canSend: false, showProviderCheck: false, localOnly: true });
  assert.deepEqual(invoiceAvailability({ ...unavailable, review_sha256: "" }, false),
    { canConfirm: false, canIssue: false, canSend: false, showProviderCheck: false, localOnly: false });
  assert.deepEqual(invoiceAvailability({ ...check, review_sha256: "" }, true),
    { canConfirm: false, canIssue: false, canSend: true, showProviderCheck: true, localOnly: false });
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
  assert.equal(invoiceAvailability(empty, false, true, empty).canIssue, false);
  const blocked = { ...current, issues: [{ severity: Severity.Error, path: "/Invoice", message: "Invalid data" }] };
  for (const draft of [empty, missing, blocked, { ...current, xml: "" }]) {
    assert.equal(invoiceAvailability(draft, false).canConfirm, false);
  }
  const local = { ...current, can_send: false,
    issues: [{ severity: Severity.Warning, path: "Channel", message: "Provider required" }] };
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
  assert.equal(invoiceAvailability(current, false).showProviderCheck, true);
  assert.equal(invoiceAvailability(current, false, false, current).canSend, false);
  assert.equal(invoiceAvailability(current, false, true, current).canSend, true);
  assert.equal(invoiceAvailability(missing, true).canSend, false);
  assert.equal(invoiceAvailability(missing, true, true, missing).canSend, true);
  assert.equal((await issueReviewedInvoice(target, reviewed, async () => assert.fail())).kind, "stale");
  const result = await issueReviewedInvoice(target, reviewed, async review => {
    assert.equal(review.review_sha256, check.review_sha256);
  }, undefined, current);
  assert.equal(result.kind, "issued");
});
