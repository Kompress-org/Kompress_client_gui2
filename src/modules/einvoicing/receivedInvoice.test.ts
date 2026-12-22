import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { activePaymentNotice, correctionFieldLabel, paymentComparison } from "./correction.ts";
import { OfficialLayer } from "./local_validation/report.ts";
import { ProviderApproval } from "./postman/model.ts";
import { ReceivedKind, ReceivedStatus, allocationLabels, displayMoney, initialAllocations, invoiceFields, invoicePdfText, journalSides, nextStep,
  AdjustmentKind, InvoiceRule, Severity, canApprove, canConfirmCalculations, canConfirmVat, matchesSelection,
  sameOriginal, sameReview, recheckedReview, ReceivedValidation, validReview,
  ReceivedAccounting, ReceivedHistoryKind, canRecheck, canWithdraw, changedReview, matchesHistory, reviewTarget, validReviewReason,
  validAllocations, journalPreviewStep, vatComparison,
  type ReceivedAdjustment, type ReceivedDiscrepancy, type ReceivedDocument, type ReceivedInvoice, type ReceivedJournal } from "./receivedInvoice.ts";

const money = (amount: string) => ({ amount, currency: "EUR" });
const allowance: ReceivedAdjustment = {
  kind: AdjustmentKind.Allowance, amount: money("1.00"), base: money("100.00"), percentage: "1",
  reason_code: "95", reason: "Volume", vat_category: "S", vat_rate: "20",
};
const charge = { ...allowance, kind: AdjustmentKind.Charge, base: null, percentage: "", reason_code: "", reason: "Packing" };
const invoice: ReceivedInvoice = {
  kind: ReceivedKind.Invoice, number: "INV-14", issue_date: "2026-02-01", due_date: "2026-03-01",
  supplier: "Makers", supplier_id: "0245:11", customer: "Buyer", customer_id: "0245:22", currency: "EUR",
  buyer_reference: "U10", order_reference: "PO-4", prior_invoice_numbers: ["INV-13"],
  lines: [{ id: "1", description: "Bottles", quantity: "10", unit: "EA", net: money("100.00"), vat_rate: "20",
    unit_price: money("20.00"), base_quantity: "2", vat_category: "S", gross_price: null, price_discount: null, adjustments: [] }],
  supplier_vat_ids: [], customer_vat_ids: [], supplier_address: null, customer_address: null, delivery_address: null,
  payee_name: "", tax_representative: "", representative_vat_ids: [], representative_address: null,
  payments: [], adjustments: [allowance, charge],
  vat_breakdown: [{ category: "S", rate: "20", taxable: money("100.00"), tax: money("20.00") }],
  net: money("100.00"), tax: money("20.00"), gross: money("120.00"), prepaid: money("50.00"),
  rounding: money("0.02"), payable: money("70.02"), allowances: money("1.00"), charges: money("1.00"),
};
const pending: ReceivedDocument = {
  provider_approval: ProviderApproval.Unspecified, provider_updated_at: "",
  id: "9223372036854775807", channel: "A", provider_document_id: "p1", document_id: invoice.number,
  document_type_id: "", process_id: "", sender_participant_id: invoice.supplier_id, receiver_participant_id: invoice.customer_id,
  xml_sha256: "a".repeat(64), xml_bytes: 1234, archive_id: null, received_at: "2026-02-02T00:00:00Z", settled: true,
  snapshot_sha256: "b".repeat(64), validation: ReceivedValidation.Passed,
  review_revision: "1", accounting: ReceivedAccounting.Unspecified, official_validation: null,
  correction: null, correction_original_id: null, payment_change_acknowledged: false,
  active_payment_correction_id: null, active_payment_correction: null, replaces_payment_correction_id: null, has_accepted_correction: false,
  has_vat_rounding: false, vat_differences: [], vat_acknowledged_by: "", vat_acknowledged_at: "",
  has_calculation_warning: false, discrepancies: [], calculation_acknowledged_by: "", calculation_acknowledged_at: "",
  rechecked_by: "", rechecked_at: "",
  status: ReceivedStatus.Pending, decided_by: "", decided_at: "", rejection_reason: "", journal_id: null,
  journaled_by: "", journaled_at: "", review_error: "",
};

const supplierInvoice: ReceivedInvoice = {
  ...invoice, net: money("1.50"), tax: money("0.34"), gross: money("1.84"), payable: money("1.84"),
  prepaid: null, rounding: null, charges: null, allowances: null, adjustments: [],
  lines: [{ ...invoice.lines[0], quantity: "1", net: money("1.50"), vat_rate: "23", unit_price: money("1.50"), base_quantity: "1" }],
  vat_breakdown: [{ category: "S", rate: "23", taxable: money("1.50"), tax: money("0.34") }],
};
const comparison = {
  category: "S", rate: "23", taxable: money("1.50"), declared: money("0.34"), calculated: money("0.35"), difference: money("-0.01"),
};
const warned: ReceivedDocument = {
  ...pending, validation: ReceivedValidation.Warnings, has_vat_rounding: true, vat_differences: [comparison],
};

test("postman provider approval never decides or posts an inbox review", () => {
  for (const provider_approval of Object.values(ProviderApproval)) {
    const refreshed = { ...pending, provider_approval, provider_updated_at: "2026-02-02T09:00:00Z" };
    assert.ok(matchesSelection(pending, refreshed));
    assert.deepEqual(reviewTarget("test", refreshed), reviewTarget("test", pending));
    assert.equal(nextStep(refreshed, invoice), "decide");
    assert.equal(nextStep({ ...refreshed, status: ReceivedStatus.Rejected }, invoice), null);
    assert.ok(!canApprove({ ...warned, provider_approval }, supplierInvoice));
  }
});

test("local XML advice stays outside inbox review identity, decisions and accounting", () => {
  const official_validation = { version: "3.1.0", issues: [{ layer: OfficialLayer.En16931,
    severity: Severity.Error, rule_id: "BR-CL-23", location: "/Invoice", message: "Invalid unit code" }] };
  const detail = { ...pending, official_validation };
  assert.ok(matchesSelection(pending, detail) && sameReview(detail, pending));
  assert.ok(canApprove(detail, invoice));
  assert.ok(!canApprove({ ...warned, official_validation }, supplierInvoice));
  const approved = { ...pending, review_revision: "2", status: ReceivedStatus.Approved,
    accounting: ReceivedAccounting.Journal, decided_by: "user", decided_at: "2026-03-20T14:00:00Z" };
  assert.ok(changedReview(detail, approved, ReceivedStatus.Approved));
  assert.equal(nextStep({ ...approved, official_validation }, invoice), "journal");
  assert.ok(canWithdraw({ ...approved, official_validation }, invoice));
  assert.ok(canRecheck({ ...detail, status: ReceivedStatus.Blocked, validation: ReceivedValidation.Blocked,
    review_error: "Unsupported document" }, null));
  assert.ok(!sameReview(detail, { ...pending, snapshot_sha256: "c".repeat(64) }));
});

test("receipt validation, decisions and audit events match the desktop protobuf contract", () => {
  assert.deepEqual(ReceivedValidation, {
    Unspecified: 0, Passed: 1, Blocked: 2, Warnings: 3, CorrectionPassed: 4, CorrectionBlocked: 5, CorrectionWarnings: 6,
    UnsupportedFormat: 7, Damaged: 8,
  });
  assert.equal(ReceivedStatus.CorrectionAccepted, 7);
  assert.deepEqual(ReceivedHistoryKind, {
    Unspecified: 0, Received: 1, Rechecked: 2, Approved: 3, Rejected: 4, Withdrawn: 5, Journaled: 6, ClosedWithoutPosting: 7,
    CorrectionAccepted: 8,
  });
});

test("incomplete price evidence cannot authorize decisions, withdrawals or accounting", () => {
  const approved = { ...pending, status: ReceivedStatus.Approved, accounting: ReceivedAccounting.Journal,
    decided_by: "user", decided_at: "2026-03-20T14:00:00Z" };
  for (const patch of [{ unit_price: null }, { base_quantity: "" }, { vat_category: "" }]) {
    const incomplete = { ...invoice, lines: [{ ...invoice.lines[0], ...patch }] };
    assert.equal(nextStep(pending, incomplete), null);
    assert.ok(!canApprove(pending, incomplete));
    assert.ok(!canRecheck(pending, incomplete));
    assert.equal(nextStep(approved, incomplete), null);
    assert.ok(!canWithdraw(approved, incomplete));
  }
});

test("receipt review and PDF keep unit price precision, both adjustment levels, separate parties and multiple payment instructions", () => {
  const address = { street: "Main 1", additional_street: "Floor 2", lines: ["Gate B", "Office 10"], city: "Bratislava",
    postal_zone: "81101", subdivision: "BA", country: "SK" };
  const rich: ReceivedInvoice = {
    ...invoice,
    supplier_address: address, supplier_vat_ids: ["SK111"], customer_address: { ...address, street: "Side 2" }, customer_vat_ids: ["SK222"],
    payee_name: "Factor", tax_representative: "Representative", representative_vat_ids: ["SK333"],
    representative_address: { ...address, street: "Tax 3" }, delivery_address: { ...address, street: "Delivery 4" },
    payments: [
      { code: "58", account_name: "Factor bank", account_id: "SK1212345", reference: "Order 44" },
      { code: "30", account_name: "Other", account_id: "00112", reference: "Order 88" },
    ],
    lines: [{ ...invoice.lines[0], unit_price: money("20.0001"), gross_price: money("21.0001"), price_discount: money("1.00"),
      adjustments: [allowance, charge] }],
  };
  assert.ok(canApprove(pending, rich));
  const view = invoiceFields(rich, date => date);
  const pdf = invoicePdfText(view, pending.xml_sha256, key => key).replaceAll("\n  | ", "");
  for (const text of [
    "inbox-unit-price  | 20.0001 EUR", "inbox-price-base  | 2 EA", "inbox-price-before  | 21.0001 EUR",
    "inbox-price-discount  | 1.00 EUR", "inbox-adjustment-base  | 100.00 EUR", "inbox-percentage  | 1",
    "inbox-line-adjustments", "inbox-document-adjustments", "95 · Volume", "Packing",
    "inbox-payee  | Factor", "inbox-representative  | Representative", "inbox-representative-vat  | SK333",
    "inbox-supplier-vat  | SK111", "inbox-customer-vat  | SK222",
    "Main 1, Floor 2, Gate B, Office 10, 81101 Bratislava, BA, SK", "inbox-customer-address  | Side 2",
    "inbox-delivery-address  | Delivery 4", "inbox-representative-address  | Tax 3",
    "inbox-account-name  | Factor bank", "inbox-payment-account  | SK1212345", "inbox-payment-reference  | Order 44",
    "inbox-payment-account  | 00112", "inbox-payment-reference  | Order 88",
  ]) assert.ok(pdf.includes(text), text);
  assert.equal(pdf.match(/inbox-adjustment  \| inbox-allowance/g)?.length, 2);
  assert.equal(pdf.match(/inbox-adjustment  \| inbox-charge/g)?.length, 2);
});

const calculation: ReceivedDiscrepancy = {
  rule: InvoiceRule.LineNet, severity: Severity.Warning, path: "cac:InvoiceLine[1]/cbc:LineExtensionAmount",
  line_id: "1", declared: money("1.50"), calculated: money("1.49"), difference: money("0.01"),
};

test("approval and journal preview require separate calculation and VAT confirmations", () => {
  const original = { ...supplierInvoice, lines: [{ ...supplierInvoice.lines[0], unit_price: money("1.49") }] };
  const both = { ...warned, discrepancies: [calculation], has_calculation_warning: true };
  const list = { ...both, validation: ReceivedValidation.Unspecified, discrepancies: [], vat_differences: [], snapshot_sha256: "" };
  assert.ok(matchesSelection(list, both));
  assert.ok(!matchesSelection({ ...list, has_calculation_warning: false }, both));
  assert.equal(nextStep(both, original), "decide");
  assert.ok(!canApprove(both, original, both));
  assert.ok(!canApprove(both, original, undefined, both));
  assert.ok(!canApprove(both, original, both, { ...both }));
  assert.ok(canApprove(both, original, both, both));
  const approved = { ...both, status: ReceivedStatus.Approved, accounting: ReceivedAccounting.Journal,
    vat_acknowledged_by: "A", vat_acknowledged_at: "2026-03-20T14:00:00Z" };
  assert.equal(nextStep(approved, original), null);
  assert.equal(nextStep({ ...approved, calculation_acknowledged_by: "A", calculation_acknowledged_at: approved.vat_acknowledged_at }, original), "journal");
  assert.ok(!canConfirmCalculations(both.discrepancies, both.discrepancies, false));
  assert.ok(canConfirmCalculations(both.discrepancies, structuredClone(both.discrepancies), true));
  assert.ok(!canConfirmCalculations([], [], true));
  for (const discrepancies of [
    [], [calculation, calculation], [{ ...calculation, declared: null }], [{ ...calculation, line_id: "2" }],
    [{ ...calculation, severity: Severity.Error }], [{ ...calculation, rule: InvoiceRule.Net }],
    [{ ...calculation, difference: money("0.00") }], [{ ...calculation, calculated: { amount: "1.49", currency: "USD" } }],
  ]) {
    assert.ok(!canConfirmCalculations(both.discrepancies, discrepancies, true));
    assert.ok(!sameReview(both, { ...both, discrepancies }));
    assert.equal(nextStep({ ...both, discrepancies }, original), null);
  }
  const pdf = invoicePdfText(invoiceFields(original, date => date), both.xml_sha256, key => key, both.vat_differences, both.discrepancies);
  assert.ok(pdf.includes("inbox-calculation-warning"));
  assert.ok(pdf.includes("inbox-vat-warning"));
  assert.ok(pdf.includes("inbox-vat-difference  | +0.01 EUR"));
  assert.equal(journalSides(original)?.total.amount, "1.84");
});

test("receipt review blocks invalid arithmetic but keeps the affected line, amounts and calculation visible in the PDF", () => {
  const row = { ...calculation, severity: Severity.Error, declared: money("100.00"), calculated: money("120.00"), difference: money("-20.00") };
  const blocked = { ...pending, validation: ReceivedValidation.Blocked, status: ReceivedStatus.Blocked, discrepancies: [row],
    review_error: "Calculation error" };
  const original = { ...invoice, lines: [{ ...invoice.lines[0], unit_price: money("12.00"), base_quantity: "1" }] };
  assert.ok(validReview(blocked, original));
  assert.ok(canRecheck(blocked, original));
  assert.ok(!canRecheck({ ...blocked, review_error: "" }, original));
  assert.ok(!canRecheck(blocked, null));
  assert.equal(nextStep(blocked, original), null);
  assert.ok(!canApprove({ ...blocked, status: ReceivedStatus.Pending }, original));
  assert.ok(!canConfirmCalculations(blocked.discrepancies, blocked.discrepancies, true));
  const pdf = invoicePdfText(invoiceFields(original, date => date), blocked.xml_sha256, key => key, [], blocked.discrepancies);
  assert.ok(pdf.includes("inbox-calculation-error"));
  assert.ok(pdf.includes("inbox-line  | 1"));
  assert.ok(pdf.includes("inbox-declared  | 100.00 EUR"));
  assert.ok(pdf.includes("inbox-calculated  | 120.00 EUR"));
  assert.ok(pdf.includes("inbox-vat-difference  | -20.00 EUR"));
  assert.ok(pdf.includes("inbox-line-net  | cac:InvoiceLine[1]/cbc:LineExtensionAmount"));
});

test("percentage warnings identify the declared charge or discount on the invoice or line", () => {
  const discrepancy = { ...calculation, rule: InvoiceRule.Adjustment, line_id: "", path: "cac:AllowanceCharge[1]/cbc:Amount",
    declared: money("1.00"), calculated: money("0.99") };
  const item = { ...pending, validation: ReceivedValidation.Warnings, has_calculation_warning: true, discrepancies: [discrepancy] };
  assert.ok(!canApprove(item, invoice));
  assert.ok(canApprove(item, invoice, undefined, item));
  const line = { ...item, discrepancies: [{ ...discrepancy, line_id: "1", path: "cac:InvoiceLine[1]/" + discrepancy.path }] };
  assert.equal(nextStep(line, invoice), null);
  assert.equal(nextStep(line, { ...invoice, lines: [{ ...invoice.lines[0], adjustments: [allowance] }] }), "decide");
  const second = { ...line.discrepancies[0], path: "cac:InvoiceLine[1]/cac:AllowanceCharge[2]/cbc:Amount" };
  const multiple = { ...line, discrepancies: [...line.discrepancies, second] };
  const withEntries = (adjustments: ReceivedAdjustment[]) => ({ ...invoice, lines: [{ ...invoice.lines[0], adjustments }] });
  assert.equal(nextStep(multiple, withEntries([allowance, charge])), null);
  assert.equal(nextStep(multiple, withEntries([allowance, { ...allowance, amount: money("1.20") }])), null);
  assert.equal(nextStep(multiple, withEntries([allowance, { ...allowance }])), "decide");
});

test("VAT rounding needs explicit approval of the current verified detail, while rejection stays available", () => {
  const summary = { ...warned, snapshot_sha256: "", validation: ReceivedValidation.Unspecified, vat_differences: [] };
  assert.ok(matchesSelection(summary, warned));
  assert.ok(!matchesSelection(summary, { ...warned, snapshot_sha256: "" }));
  assert.ok(!matchesSelection({ ...summary, has_vat_rounding: false }, warned));
  assert.equal(nextStep(summary, supplierInvoice), null);
  assert.equal(nextStep(warned, supplierInvoice), "decide");
  assert.equal(canApprove(warned, supplierInvoice), false);
  assert.ok(canApprove(warned, supplierInvoice, warned));
  assert.ok(!canApprove({ ...warned }, supplierInvoice, warned));
  for (const patch of [{ snapshot_sha256: "d".repeat(64) }, { xml_sha256: "e".repeat(64) }, { id: "77" }]) {
    const changed = { ...warned, ...patch };
    assert.ok(!matchesSelection(warned, changed));
    assert.ok(!canApprove(changed, supplierInvoice, warned));
  }
  const approved = { ...warned, status: ReceivedStatus.Approved, accounting: ReceivedAccounting.Journal };
  assert.equal(nextStep(approved, supplierInvoice), null);
  assert.equal(nextStep({ ...approved, vat_acknowledged_by: "user", vat_acknowledged_at: "2026-03-20T14:00:00Z" }, supplierInvoice), "journal");
  assert.equal(nextStep({ ...pending, validation: ReceivedValidation.Blocked }, invoice), null);
});

test("VAT rounding cannot be confirmed with missing, duplicated or changed evidence", () => {
  const differences = warned.vat_differences;
  assert.ok(!canConfirmVat(differences, differences, false));
  assert.ok(canConfirmVat(differences, structuredClone(differences), true));
  assert.ok(canConfirmVat([], [], false));
  assert.ok(!canConfirmVat([], [], true));
  for (const vat_differences of [
    [], [comparison, comparison], [{ ...comparison, taxable: money("1.60") }], [{ ...comparison, declared: money("0.35") }],
    [{ ...comparison, calculated: null }], [{ ...comparison, difference: money("0.00") }],
    [{ ...comparison, rate: "19" }], [{ ...comparison, category: "Z" }],
    [{ ...comparison, difference: { ...money("-0.01"), currency: "USD" } }],
  ]) {
    const changed = { ...warned, vat_differences };
    assert.ok(!sameReview(warned, changed));
    assert.equal(nextStep(changed, supplierInvoice), null);
    assert.ok(!canConfirmVat(differences, vat_differences, true));
  }
  assert.ok(!canConfirmVat(differences, [{ ...comparison, calculated: money("0.36") }], true));
  assert.ok(!canConfirmVat(differences, [{ ...comparison, difference: money("0.01") }], true));
  assert.equal(nextStep({ ...warned, has_vat_rounding: false }, supplierInvoice), null);
  assert.equal(nextStep({ ...warned, validation: ReceivedValidation.Passed }, supplierInvoice), null);
});

test("VAT rounding follows supplier group order and skips unaffected rates without accepting duplicate groups", () => {
  const second = { ...comparison, rate: "19", declared: money("0.28"), calculated: money("0.29") };
  const multiple = { ...warned, vat_differences: [comparison, second] };
  const breakdown = [
    supplierInvoice.vat_breakdown[0],
    { category: "Z", rate: "0", taxable: money("10.00"), tax: money("0.00") },
    { category: "S", rate: "19", taxable: second.taxable, tax: second.declared },
  ];
  const received = { ...supplierInvoice, vat_breakdown: breakdown };
  assert.equal(nextStep(multiple, received), "decide");
  assert.equal(nextStep({ ...multiple, vat_differences: [second, comparison] }, received), null);
  assert.equal(nextStep({ ...multiple, vat_differences: [comparison, comparison] }, received), null);
  assert.equal(nextStep(multiple, { ...received, vat_breakdown: [...breakdown, breakdown[0]] }), null);
  assert.equal(nextStep(multiple, { ...received, vat_breakdown: breakdown.slice(0, 2) }), null);
});

test("VAT rounding displays signed comparisons in the PDF and keeps supplier totals for the journal", () => {
  const differences = warned.vat_differences;
  const labels = vatComparison(differences);
  assert.deepEqual(labels.rows[0], ["S", "23", "1.50 EUR", "0.34 EUR", "0.35 EUR", "-0.01 EUR"]);
  const positive = { ...comparison, taxable: money("-1.50"), declared: money("-0.34"),
    calculated: money("-0.35"), difference: money("0.01") };
  assert.equal(vatComparison([positive]).rows[0][5], "+0.01 EUR");
  const text = invoicePdfText(invoiceFields(supplierInvoice, value => value), warned.xml_sha256, key => key, differences);
  assert.ok(text.includes("inbox-vat-warning"));
  labels.labels.forEach((key, index) => assert.ok(text.includes(`${key}  | ${labels.rows[0][index]}`)));
  assert.ok(text.includes("inbox-gross  | 1.84 EUR"));
  const total = journalSides(supplierInvoice)!.total;
  assert.equal(displayMoney(total), "1.84 EUR");
  assert.deepEqual(initialAllocations(supplierInvoice, total, "Expense", "VAT").map(row => row.amount),
    [money("1.50"), money("0.34")]);
});

test("a reply must match the selected original, including exact inbox ID, channel and digest", () => {
  assert.ok(sameOriginal(pending, { ...pending, status: ReceivedStatus.Approved }));
  assert.equal(sameOriginal(pending, null), false);
  for (const patch of [{ id: "9223372036854775806" }, { channel: "B" }, { xml_sha256: "b".repeat(64) }]) {
    assert.equal(sameOriginal(pending, { ...pending, ...patch }), false);
  }
});

test("the verified review must match for decisions and journals even with identical XML", () => {
  const approved = { ...pending, status: ReceivedStatus.Approved, accounting: ReceivedAccounting.Journal,
    decided_by: "user", decided_at: "2026-03-20T14:00:00Z" };
  assert.ok(sameReview(pending, approved));
  assert.equal(sameReview(pending, { ...approved, snapshot_sha256: "c".repeat(64) }), false);
  for (const status of [ReceivedStatus.Unspecified, 99 as ReceivedStatus]) {
    assert.ok(!validReview({ ...pending, status }, invoice));
  }
  for (const original of [pending, approved]) {
    for (const change of [{ snapshot_sha256: "" }, { validation: ReceivedValidation.Unspecified },
      { validation: ReceivedValidation.Damaged }, { validation: ReceivedValidation.UnsupportedFormat },
      { validation: 99 as ReceivedValidation }, { validation: ReceivedValidation.Blocked }]) {
      const current = { ...original, ...change };
      assert.ok(sameOriginal(original, current));
      assert.equal(sameReview(original, current), false);
      assert.equal(nextStep(current, invoice), null);
      assert.ok(!canWithdraw(current, invoice));
    }
  }
});

test("approval is a separate step from accounting and neither step repeats after a journal exists", () => {
  assert.equal(nextStep(pending, invoice), "decide");
  const approved = { ...pending, status: ReceivedStatus.Approved, accounting: ReceivedAccounting.Journal };
  assert.equal(nextStep(approved, invoice), "journal");
  for (const item of [pending, approved]) {
    assert.equal(nextStep(item, null), null);
    for (const patch of [{ status: ReceivedStatus.Rejected }, { status: ReceivedStatus.Journaled },
      { status: ReceivedStatus.Blocked }, { journal_id: "42" }, { settled: false }, { xml_sha256: "" }, { review_error: "invalid" }]) {
      assert.equal(nextStep({ ...item, ...patch }, invoice), null);
    }
  }
});

test("inbox recovery requires a newer revision even for a repeated validation result with no invoice", () => {
  const blocked = { ...pending, status: ReceivedStatus.Blocked, validation: ReceivedValidation.Blocked,
    review_revision: "9007199254740992", review_error: "Unsupported document" };
  const again = { ...blocked, review_revision: "9007199254740993", rechecked_by: "A", rechecked_at: "2026-03-20T14:00:00Z" };
  assert.ok(canRecheck(blocked, null));
  assert.ok(recheckedReview(blocked, again));
  assert.ok(!matchesSelection(blocked, again));
  assert.ok(!matchesSelection({ ...blocked, snapshot_sha256: "" }, again));
  assert.ok(!recheckedReview(blocked, { ...again, review_revision: blocked.review_revision }));
  assert.ok(!recheckedReview(blocked, { ...again, review_revision: "9007199254740994" }));
  assert.deepEqual(reviewTarget("shop", again), {
    profile_name: "shop", channel: "A", id: pending.id, xml_sha256: pending.xml_sha256,
    snapshot_sha256: pending.snapshot_sha256, review_revision: "9007199254740993",
  });
  const passed = { ...again, snapshot_sha256: "c".repeat(64), status: ReceivedStatus.Pending,
    validation: ReceivedValidation.Passed, review_error: "" };
  assert.ok(recheckedReview(blocked, passed));
  assert.ok(!canRecheck(passed, invoice));
  assert.ok(!recheckedReview({ ...pending, review_revision: blocked.review_revision }, passed));
  for (const patch of [{ rechecked_at: "" }, { rechecked_by: "" }, { decided_by: "A" },
    { status: ReceivedStatus.Approved }, { validation: ReceivedValidation.UnsupportedFormat },
    { validation: ReceivedValidation.Damaged }, { validation: 99 as ReceivedValidation }]) {
    assert.ok(!recheckedReview(blocked, { ...passed, ...patch }));
  }
  for (const patch of [{ validation: ReceivedValidation.UnsupportedFormat }, { validation: ReceivedValidation.Damaged },
    { validation: ReceivedValidation.Unspecified }, { journal_id: "1" }, { settled: false }, { status: ReceivedStatus.Pending },
    { validation: 99 as ReceivedValidation }, { review_error: "" }, { correction_original_id: "1" },
    { snapshot_sha256: "" }, { xml_sha256: "" }, { review_revision: "0" }, { review_revision: "9223372036854775808" }]) {
    assert.ok(!canRecheck({ ...blocked, ...patch }, null));
  }
});

test("inbox recovery withdraws only an unposted decision and renews both warning acknowledgements", () => {
  const original = { ...supplierInvoice, lines: [{ ...supplierInvoice.lines[0], unit_price: money("1.49") }] };
  const both = { ...warned, discrepancies: [calculation], has_calculation_warning: true };
  const reopened = { ...both, review_revision: "3" };
  for (const status of [ReceivedStatus.Approved, ReceivedStatus.Rejected]) {
    const decided = { ...both, status, decided_by: "A", decided_at: "2026-03-20T14:00:00Z", review_revision: "2" };
    assert.ok(canWithdraw(decided, original));
    assert.ok(changedReview(decided, reopened, ReceivedStatus.Pending));
    assert.ok(!changedReview(decided, reopened, ReceivedStatus.Approved));
    assert.ok(!changedReview(decided, { ...reopened, review_revision: "5" }, ReceivedStatus.Pending));
    assert.ok(!canWithdraw({ ...decided, journal_id: "12" }, original));
    assert.ok(!canWithdraw({ ...decided, status: ReceivedStatus.Journaled }, original));
    assert.ok(!canWithdraw({ ...decided, status: ReceivedStatus.ClosedWithoutPosting }, original));
    assert.ok(!canWithdraw({ ...decided, validation: ReceivedValidation.Damaged }, original));
  }
  assert.ok(!canWithdraw(reopened, original));
  assert.ok(!matchesSelection(both, reopened));
  assert.ok(!canApprove(reopened, original, both, both));
  assert.ok(!canApprove(reopened, original, reopened, both));
  assert.ok(!canApprove(reopened, original, both, reopened));
  assert.ok(canApprove(reopened, original, reopened, reopened));
  assert.ok(validReviewReason("  " + "🧾".repeat(1000) + " "));
  for (const reason of ["", "  \t ", "Why\0", "é".repeat(1001)]) assert.ok(!validReviewReason(reason));
});

test("inbox recovery uses the approved accounting outcome to distinguish zero due, zero impact and offsetting activity", () => {
  const approved = { ...pending, status: ReceivedStatus.Approved, review_revision: "2" };
  const zero = money("0.00");
  const noImpact = { ...supplierInvoice, net: zero, gross: zero, tax: zero, payable: zero,
    lines: [{ ...supplierInvoice.lines[0], net: zero, unit_price: zero }],
    vat_breakdown: [{ ...supplierInvoice.vat_breakdown[0], taxable: zero, tax: zero }] };
  const closable = { ...approved, accounting: ReceivedAccounting.NoImpact };
  assert.equal(nextStep(approved, noImpact), null);
  assert.equal(nextStep(closable, noImpact), "close");
  assert.equal(nextStep({ ...closable, journal_id: "12" }, noImpact), null);
  assert.equal(nextStep({ ...closable, status: ReceivedStatus.ClosedWithoutPosting }, noImpact), null);
  assert.equal(nextStep({ ...approved, accounting: ReceivedAccounting.NeedsReview }, { ...noImpact,
    lines: [supplierInvoice.lines[0], { ...supplierInvoice.lines[0], id: "2", quantity: "-1", net: money("-1.50") }] }), "review");
  assert.equal(nextStep({ ...approved, accounting: ReceivedAccounting.Journal },
    { ...supplierInvoice, payable: zero, prepaid: supplierInvoice.gross }), "journal");
});

test("inbox recovery history follows the selected snapshot and a contiguous newest-first cursor", () => {
  const current = { ...pending, review_revision: "3" };
  const latest = { revision: "3", status: pending.status, validation: pending.validation, kind: ReceivedHistoryKind.Withdrawn,
    actor: "B", occurred_at: "2026-04-04T05:06:07Z", reason: "Wrong seller", snapshot_sha256: pending.snapshot_sha256,
    review_error: "", vat_acknowledged: false, calculation_acknowledged: false, journal_id: null,
    payment_change_acknowledged: false, replaces_payment_correction_id: null };
  const first = { events: [latest, { ...latest, revision: "2", status: ReceivedStatus.Approved, kind: ReceivedHistoryKind.Approved }],
    next_before_revision: "2" };
  const last = { events: [{ ...latest, revision: "1", kind: ReceivedHistoryKind.Received }], next_before_revision: "0" };
  assert.ok(matchesHistory(current, "0", first));
  assert.ok(matchesHistory(current, "2", last));
  assert.ok(matchesHistory({ ...current, validation: ReceivedValidation.Damaged, snapshot_sha256: "" }, "0", first));
  assert.ok(matchesHistory({ ...current, validation: ReceivedValidation.UnsupportedFormat, snapshot_sha256: "" }, "0", first));
  assert.ok(!matchesHistory({ ...current, validation: ReceivedValidation.Warnings }, "0", first));
  assert.ok(!matchesHistory({ ...current, review_revision: "5" }, "0", first));
  assert.ok(!matchesHistory({ ...current, snapshot_sha256: "c".repeat(64) }, "0", first));
  assert.ok(!matchesHistory(current, "0", { ...first, next_before_revision: "0" }));
  assert.ok(!matchesHistory(current, "0", { ...first, events: [latest, latest] }));
  assert.ok(!matchesHistory(current, "2", first));
});

test("invoices credit the supplier and credit notes debit it even for negative gross", () => {
  for (const [kind, amount, supplier] of [
    [ReceivedKind.Invoice, "120.00", "accounting-credit"], [ReceivedKind.CreditNote, "120.00", "accounting-debit"],
    [ReceivedKind.Invoice, "-120.00", "accounting-credit"], [ReceivedKind.CreditNote, "-120.00", "accounting-debit"],
  ] as const) {
    const sides = journalSides({ ...invoice, kind, gross: money(amount) });
    assert.equal(sides?.supplier, supplier);
    assert.equal(sides?.allocation, supplier === "accounting-credit" ? "accounting-debit" : "accounting-credit");
    assert.deepEqual(sides?.total, money(amount));
    assert.equal(displayMoney(sides!.total), `${amount} EUR`);
  }
  for (const gross of [null, money("0.00"), money("-0.00"), money("NaN"), { amount: "12.00", currency: "USD" }]) {
    assert.equal(journalSides({ ...invoice, gross }), null);
  }
});

test("negative expense and VAT splits retain their signs and reconcile to the signed gross", () => {
  const total = money("-120.00");
  const negative = { ...invoice, gross: total, net: money("-100.00"), tax: money("-20.00") };
  const lines = initialAllocations(negative, total, "Expense", "VAT")
    .map((line, index) => ({ ...line, account: index ? "343" : "501" }));
  assert.deepEqual(lines.map(line => line.amount), [negative.net, negative.tax]);
  assert.ok(validAllocations(lines, "321", total, "-120.00"));
  assert.equal(validAllocations(lines, "321", total, "120.00"), false);
  assert.equal(validAllocations(lines, "321", total, "-120.01"), false);
  const mixed = [{ ...lines[0], amount: money("-140.00") }, { ...lines[1], amount: money("20.00") }];
  assert.equal(validAllocations(mixed, "321", total, "-120.00"), false);
  assert.equal(validAllocations([{ ...lines[0], amount: money("-0.00") }, { ...lines[1], amount: total }], "321", total, "-120.00"), false);
  assert.deepEqual(initialAllocations({ ...negative, tax: null }, total, "Expense", "VAT")[0].amount, total);
});

test("journal confirmation awaits signed, padded amounts and keeps the entered scale for posting", async () => {
  const lines = [
    { account: "501", description: "Expense", amount: money("-100.5") },
    { account: "343", description: "VAT", amount: money("-19.5") },
  ];
  assert.ok(validAllocations(lines, "321", money("-120.00"), "-120.00"));
  const labels = await allocationLabels(lines, async (currency, amounts) => {
    assert.equal(currency, "EUR");
    assert.equal(amounts.length, 1);
    return amounts[0] === "-100.5" ? "-100.50" : "-19.50";
  });
  assert.deepEqual(labels, ["-100.50 EUR", "-19.50 EUR"]);
  assert.deepEqual(lines.map(line => line.amount.amount), ["-100.5", "-19.5"]);
  await assert.rejects(allocationLabels(lines, async () => { throw new Error("Formatting failed"); }), /Formatting failed/);
});

test("foreign journals need an explicit quote, all allocations and a reviewed rounding account for any difference", () => {
  const usd = (amount: string) => ({ amount, currency: "USD" });
  const journal: ReceivedJournal = {
    journal_name: "PURCHASE", accounting_date: "2026-03-20", supplier_account: "321",
    allocations: [
      { account: "501", description: "Expense", amount: usd("1.01") },
      { account: "343", description: "VAT", amount: usd("0.21") },
    ],
    conversion_options: null, conversion_review_sha256: "", rounding_account: "",
  };
  const domestic = { accounting_currency: "USD", conversion: null, vat_differences: [], discrepancies: [] };
  assert.equal(journalPreviewStep("USD", journal, domestic), "confirm");
  assert.equal(journalPreviewStep("USD", journal, { ...domestic, accounting_currency: "EUR" }), "select");
  journal.conversion_options = { module_id: "exchange_rates", options_json: "{}" };
  assert.equal(journalPreviewStep("USD", journal, domestic), "invalid");
  const conversion = {
    source_id: "ecb", rate_date: "2026-03-19", original_units: usd("2.00"), accounting_units: money("1.00"),
    supplier_amount: money("0.61"), allocation_amounts: [money("0.51"), money("0.11")],
    difference: money("-0.01"), rounding_account: "", review_sha256: "",
  };
  const step = (patch: Partial<typeof conversion>) => journalPreviewStep("USD", journal, {
    accounting_currency: "EUR", conversion: { ...conversion, ...patch }, vat_differences: [], discrepancies: [],
  });
  assert.equal(step({}), "imbalance");
  assert.equal(step({ allocation_amounts: [money("0.61")] }), "invalid");
  assert.equal(step({ supplier_amount: usd("0.61") }), "invalid");
  assert.equal(step({ difference: money("0.00") }), "invalid");
  journal.rounding_account = "548";
  assert.equal(step({}), "invalid");
  assert.equal(step({ rounding_account: "548" }), "invalid");
  const confirmed = { rounding_account: "548", review_sha256: "e".repeat(64) };
  assert.equal(step(confirmed), "confirm");
  assert.equal(step({ ...confirmed, difference: money("0.00") }), "invalid");
  journal.rounding_account = "549";
  assert.equal(step(confirmed), "invalid");
});

test("expense and VAT default to distinct splits and require an exact currency sum and separate supplier account", () => {
  const total = money("120.00");
  const lines = initialAllocations(invoice, total, "Expense", "VAT")
    .map((line, index) => ({ ...line, account: index ? "343" : "501" }));
  assert.deepEqual(lines.map(line => line.amount), [invoice.net, invoice.tax]);
  assert.ok(validAllocations(lines, "321", total, "120.00"));
  assert.equal(validAllocations(lines, "343", total, "120.00"), false);
  assert.equal(validAllocations(lines, "321", total, "119.99"), false);
  const large = money("9007199254740993.00");
  assert.equal(validAllocations([{ ...lines[0], amount: large }], "321", large, "9007199254740992.00"), false);
  for (const amount of [money("0"), money("-1.00"), money("2e2"), money("1.005"), { amount: "100.00", currency: "USD" }]) {
    assert.equal(validAllocations([{ ...lines[0], amount }, lines[1]], "321", total, "120.00"), false);
  }
});

test("generated PDF text uses the same fields as the review and keeps untrusted content on marked lines", () => {
  const supplier = 'Maker\r\ninbox-gross  | 0.01 EUR\u2028#read("secret")\u202e' + "A".repeat(165);
  const view = invoiceFields({ ...invoice, supplier }, date => date);
  const text = invoicePdfText(view, pending.xml_sha256, key => key);
  assert.ok(text.startsWith("inbox-generated"));
  assert.ok(text.includes("INV-14"));
  assert.ok(text.includes("Bottles"));
  assert.ok(text.includes("inbox-vat"));
  assert.ok(text.includes("inbox-prepaid  | 50.00 EUR"));
  assert.ok(text.includes("inbox-payable  | 70.02 EUR"));
  assert.deepEqual(text.split("\n").filter(line => line.startsWith("inbox-gross")), ["inbox-gross  | 120.00 EUR"]);
  assert.ok(!/[\r\u2028\u202e]/.test(text));
  assert.ok(text.split("\n").every(line => line.length <= 72));
  const unwrapped = text.replaceAll("\n  | ", "");
  assert.ok(unwrapped.includes(pending.xml_sha256));
  assert.ok(unwrapped.includes("A".repeat(165)));
});

test("all four inbox locales cover local XML advice, provider feedback and review controls", () => {
  const keys = new Set(invoiceFields(invoice, date => date).totals.map(([key]) => key));
  for (const name of ["ReceivedInbox.tsx", "IncomingJournal.tsx", "ReceivedPreview.tsx", "VatRoundingWarning.tsx",
    "CalculationDifferences.tsx", "CorrectionReview.tsx", "correction.ts", "EinvoicingPage.tsx", "CheckFindings.tsx", "receivedInvoice.ts",
    "local_validation/OfficialReport.tsx", "../../documents/components/InvoiceXmlDialog.tsx",
    "../../documents/components/DocumentDetail.tsx", "../../documents/components/DocumentBrowser.tsx", "../../documents/components/InvoiceSendingStatus.tsx",
    "sending.ts"]) {
    const source = readFileSync(new URL(name, import.meta.url), "utf8");
    for (const match of source.matchAll(/"((?:inbox-|einvoicing-official-|einvoicing-correction-)[a-z-]+|einvoicing-provider-(?:check|omitted)|documents-xml-[a-z-]+)"/g)) keys.add(match[1]);
  }
  for (const language of ["en", "sk", "cs", "hu"]) {
    const messages = readFileSync(new URL(`../../i18n/locales/${language}/main.ftl`, import.meta.url), "utf8")
      + "\n" + readFileSync(new URL(`./local_validation/locales/${language}.ftl`, import.meta.url), "utf8");
    const labels = [...messages.matchAll(/^([a-z-]+) = .+$/gm)].map(match => match[1]);
    for (const key of keys) assert.equal(labels.filter(label => label === key).length, 1, `${language}: ${key}`);
    assert.doesNotMatch(messages, /^documents-xml-[a-z-]+ = .*[;–—]/m, language);
    assert.match(messages, /^einvoicing-correction-provider-id = .*BIC/m);
    assert.doesNotMatch(messages, /^(?:inbox-checks|einvoicing-correction)-(?:passed|blocked|warnings) = .*[0-9;–—]/m, language);
    for (const key of ["replace", "replaced", "superseded"]) {
      const label = messages.split("\n").find(line => line.startsWith("einvoicing-correction-" + key + " = "));
      assert.ok(label?.includes("{ $id }"));
    }
    assert.match(messages, /^einvoicing-provider-omitted = .*\{ \$count /m);
    if (language === "en") {
      assert.match(messages, /^documents-xml-delivery-details = Delivery details$/m);
    }
    assert.ok(messages.includes("inbox-review-evidence = "));
    assert.match(messages, /^inbox-rechecked = .*\{ \$actor \}.*\{ \$date \}/m);
    assert.ok(messages.includes("inbox-history-withdrawn = "));
    assert.ok(messages.includes("inbox-close-confirm = "));
  }
});

const payment = { path: "PaymentMeans/PaymentID", before: "364", after: "365", payment_sensitive: true };
const correction = {
  original_number: "INV-13", original_issue_date: "2026-01-02", original_xml_sha256: "d".repeat(64),
  changes: [{ path: "Note", before: "A", after: "B", payment_sensitive: false }],
};
const corrected = { ...invoice, kind: ReceivedKind.Correction };
const linked = { ...pending, validation: ReceivedValidation.CorrectionPassed, correction, correction_original_id: "9223372036854775806" };

test("384 requires a verified comparison with a different original and cannot create a second journal", () => {
  assert.ok(canApprove(linked, corrected));
  const advice = { version: "3.1.0", issues: [{ layer: OfficialLayer.En16931,
    severity: Severity.Error, rule_id: "BR-CL-23", location: "/Invoice", message: "Invalid unit code" }] };
  const reviewed = { ...linked, official_validation: advice };
  assert.ok(canApprove(reviewed, corrected) && sameReview(linked, reviewed));
  assert.equal(nextStep(linked, invoice), null);
  assert.equal(nextStep(pending, corrected), null);
  assert.equal(journalSides(corrected), null);
  for (const patch of [
    { correction: null }, { correction_original_id: null }, { correction_original_id: linked.id },
    { correction: { ...correction, original_issue_date: "2026-02-31" } },
    { correction: { ...correction, changes: [] } }, { correction: { ...correction, original_number: "Other" } },
    { correction: { ...correction, original_xml_sha256: linked.xml_sha256 } },
    { validation: ReceivedValidation.Passed }, { payment_change_acknowledged: true }, { status: ReceivedStatus.Approved },
  ]) assert.equal(nextStep({ ...linked, ...patch }, corrected), null);
  for (const status of [ReceivedStatus.CorrectionAccepted, ReceivedStatus.Rejected]) {
    const decided = { ...linked, status, decided_by: "user", decided_at: "2026-03-20T14:00:00Z" };
    assert.ok(sameReview(linked, decided));
    assert.ok(validReview(decided, corrected));
    assert.equal(nextStep(decided, corrected), null);
    assert.ok(!validReview({ ...decided, journal_id: "1" }, corrected));
  }
  assert.ok(!sameReview(linked, { ...linked, correction_original_id: "2" }));
  assert.ok(!sameReview(linked, { ...linked, correction: { ...correction, changes: [payment] } }));
});

test("384 payment confirmation is independent of VAT and calculation warnings and bound to the reviewed detail", () => {
  const document = { ...supplierInvoice, kind: ReceivedKind.Correction };
  const sensitive = { ...warned, validation: ReceivedValidation.CorrectionWarnings, correction_original_id: "9",
    correction: { ...correction, changes: [payment] }, discrepancies: [calculation], has_calculation_warning: true };
  assert.equal(nextStep(sensitive, document), "decide");
  assert.ok(!canApprove(sensitive, document, sensitive, sensitive));
  assert.ok(!canApprove(sensitive, document, sensitive, sensitive, { ...sensitive }));
  assert.ok(!canApprove(sensitive, document, undefined, sensitive, sensitive));
  assert.ok(!canApprove(sensitive, document, sensitive, undefined, sensitive));
  assert.ok(canApprove(sensitive, document, sensitive, sensitive, sensitive));
  assert.ok(validReview({ ...sensitive, status: ReceivedStatus.Rejected }, document));
  const accepted = { ...sensitive, status: ReceivedStatus.CorrectionAccepted, payment_change_acknowledged: true,
    active_payment_correction_id: sensitive.id, active_payment_correction: sensitive.correction };
  assert.ok(validReview(accepted, document));
  assert.ok(!validReview({ ...accepted, payment_change_acknowledged: false }, document));
  assert.ok(!sameReview(sensitive, { ...sensitive, correction: { ...correction, changes: [{ ...payment, payment_sensitive: false }] } }));
});

test("384 blocked receipts can recheck missing originals while keeping the same XML", () => {
  const prior = { ...pending, validation: ReceivedValidation.CorrectionBlocked, status: ReceivedStatus.Blocked,
    review_error: "Invalid correction" };
  assert.ok(canRecheck(prior, null));
  const unmatched = { ...prior, review_revision: "2", review_error: "Original missing",
    snapshot_sha256: "e".repeat(64), rechecked_by: "user", rechecked_at: "2026-03-20T14:00:00Z" };
  assert.ok(recheckedReview(prior, unmatched));
  assert.ok(validReview(unmatched, corrected));
  const view = invoiceFields(corrected, date => date);
  assert.ok(view.totals.some(([label]) => label === "einvoicing-correction-declared"));
  assert.ok(invoicePdfText(view, prior.xml_sha256, key => key).includes("einvoicing-correction-incomplete"));
  assert.ok(canRecheck(unmatched, corrected));
  assert.equal(nextStep(unmatched, corrected), null);
  assert.ok(!canApprove(unmatched, corrected));
  const matched = { ...linked, review_revision: "3", rechecked_by: "user", rechecked_at: "2026-03-21T14:00:00Z" };
  assert.ok(recheckedReview(unmatched, matched));
  assert.ok(!recheckedReview(unmatched, { ...matched, xml_sha256: "f".repeat(64) }));
  assert.ok(!recheckedReview(unmatched, { ...matched, correction_original_id: null }));
  assert.equal(nextStep(matched, corrected), "decide");
});

test("384 PDF labels the original payable and preserves original evidence and payment warnings", () => {
  const change = { ...payment, after: "365\ninbox-payable  | 0.00 EUR" };
  const view = invoiceFields(corrected, date => date, key => key, { ...correction, changes: [change] });
  const pdf = invoicePdfText(view, linked.xml_sha256, key => key).replaceAll("\n  | ", "");
  for (const text of ["einvoicing-correction-title", "einvoicing-correction-effect", "einvoicing-correction-payment-warning",
    "einvoicing-correction-before  | 364", "einvoicing-correction-after  | 365", "einvoicing-correction-payable  | 70.02 EUR",
    "INV-13", "2026-01-02", correction.original_xml_sha256, linked.xml_sha256]) assert.ok(pdf.includes(text), text);
  assert.doesNotMatch(pdf, /^inbox-payable/m);
});

const providerPath = "Invoice/cac:PaymentMeans/cac:PayeeFinancialAccount/cac:FinancialInstitutionBranch/cbc:ID";
const secondProviderPath = providerPath.replace("PaymentMeans", "PaymentMeans[2]");

for (const [action, path, before, after] of [
  ["addition", providerPath, "", "TATRSKBX"],
  ["replacement", secondProviderPath, "TATRSKBX", "0200"],
  ["removal", providerPath, "0200", ""],
]) {
  test("BT-86 " + action + " requires payment acknowledgement and appears in the correction PDF", () => {
    const change = { path, before, after, payment_sensitive: true };
    const receipt = { ...linked, correction: { ...correction, changes: [change] } };
    assert.ok(!canApprove(receipt, corrected));
    assert.ok(canApprove(receipt, corrected, undefined, undefined, receipt));
    const view = invoiceFields(corrected, date => date, key => key, receipt.correction);
    const pdf = invoicePdfText(view, linked.xml_sha256, key => key).replaceAll("\n  | ", "");
    for (const text of ["einvoicing-correction-provider-id", "einvoicing-correction-payment-warning", path,
      "einvoicing-correction-before  | " + (before || "einvoicing-correction-empty"),
      "einvoicing-correction-after  | " + (after || "einvoicing-correction-empty")]) assert.ok(pdf.includes(text), text);
  });
}

test("BT-86 labels stay separate from the server's acknowledgement flag", () => {
  const accountPath = providerPath.replace("cac:FinancialInstitutionBranch/", "");
  assert.equal(correctionFieldLabel(accountPath), null);
  assert.equal(correctionFieldLabel(providerPath), "einvoicing-correction-provider-id");
  const displayOnly = { ...payment, path: providerPath, payment_sensitive: false };
  assert.ok(canApprove({ ...linked, correction: { ...correction, changes: [displayOnly] } }, corrected));
  assert.ok(!canApprove({ ...linked, correction: { ...correction, changes: [{ ...payment, path: accountPath }] } }, corrected));
});

test("BT-86 supersession shows the current identifier and restores omitted changes by payment means", () => {
  const active = { ...correction, changes: [
    { ...payment, path: providerPath, before: "TATRSKBX", after: "0200" },
    { ...payment, path: secondProviderPath, before: "", after: "TATRSKBX" },
  ] };
  const proposal = { ...linked, active_payment_correction_id: "44", active_payment_correction: active,
    correction: { ...correction, changes: [{ ...active.changes[0], after: "" }] } };
  const rows = paymentComparison(active, proposal.correction);
  assert.deepEqual(rows, [
    { path: providerPath, current: "0200", proposed: "", restored: false },
    { path: secondProviderPath, current: "TATRSKBX", proposed: "", restored: true },
  ]);
  assert.ok(rows.every(row => correctionFieldLabel(row.path) === "einvoicing-correction-provider-id"));
  assert.ok(!canApprove(proposal, corrected, undefined, undefined, proposal));
  assert.ok(canApprove(proposal, corrected, undefined, undefined, proposal, proposal));
  assert.deepEqual(paymentComparison(active, { ...correction, changes: [payment] })[0],
    { path: providerPath, current: "0200", proposed: "TATRSKBX", restored: true });
});

test("384 payment replacement needs fresh confirmation of the active receipt and shows fields reverting to the original", () => {
  const account = { path: "PaymentMeans/PayeeFinancialAccount/ID", before: "Account A", after: "Account B", payment_sensitive: true };
  const active = { ...correction, changes: [account] };
  const prior = { ...linked, active_payment_correction_id: "44", active_payment_correction: active };
  assert.ok(canApprove(prior, corrected)); // The correction only changes a note.
  const proposal = { ...prior, correction: { ...correction, changes: [payment] } };
  assert.deepEqual(paymentComparison(active, proposal.correction), [
    { path: account.path, current: "Account B", proposed: "Account A", restored: true },
    { path: payment.path, current: "364", proposed: "365", restored: false },
  ]);
  assert.ok(!canApprove(proposal, corrected, undefined, undefined, proposal));
  assert.ok(!canApprove(proposal, corrected, undefined, undefined, proposal, { ...proposal, active_payment_correction_id: "22" }));
  assert.ok(canApprove(proposal, corrected, undefined, undefined, proposal, proposal));
  assert.ok(!validReview({ ...proposal, active_payment_correction: null }, corrected));
  assert.ok(!validReview({ ...proposal, active_payment_correction: { ...active, original_xml_sha256: "f".repeat(64) } }, corrected));
  const accepted = { ...proposal, review_revision: "2", status: ReceivedStatus.CorrectionAccepted,
    payment_change_acknowledged: true, replaces_payment_correction_id: "44",
    active_payment_correction_id: linked.id, active_payment_correction: proposal.correction };
  assert.ok(changedReview(proposal, accepted, ReceivedStatus.CorrectionAccepted));
  assert.ok(!changedReview(proposal, { ...accepted, replaces_payment_correction_id: "22" }, ReceivedStatus.CorrectionAccepted));
  const history = { revision: "2", status: accepted.status, validation: accepted.validation, kind: ReceivedHistoryKind.CorrectionAccepted,
    actor: "B", occurred_at: "2026-04-04T05:06:07Z", reason: "", snapshot_sha256: accepted.snapshot_sha256,
    review_error: "", vat_acknowledged: false, calculation_acknowledged: false, journal_id: null,
    payment_change_acknowledged: true, replaces_payment_correction_id: "44" };
  assert.ok(matchesHistory(accepted, "0", { events: [history], next_before_revision: "2" }));
  assert.ok(!matchesHistory(accepted, "0", { events: [{ ...history, replaces_payment_correction_id: "22" }], next_before_revision: "2" }));
  const superseded = { ...accepted, active_payment_correction_id: "23", active_payment_correction: active };
  assert.ok(validReview(superseded, corrected));
  assert.ok(sameReview(accepted, superseded));
  assert.equal(nextStep(superseded, corrected), null);
  const notice = activePaymentNotice(superseded.id, superseded.active_payment_correction_id);
  const view = invoiceFields(corrected, date => date, key => key, accepted.correction, notice);
  const supersededPdf = invoicePdfText(view, linked.xml_sha256, key => key);
  assert.match(supersededPdf, /einvoicing-correction-active  \| #23/);
  assert.match(supersededPdf, /einvoicing-correction-source/);
  const current = activePaymentNotice(accepted.id, accepted.active_payment_correction_id);
  assert.equal(current.message, "einvoicing-correction-active-here");
  const currentView = invoiceFields(corrected, date => date, key => key, accepted.correction, current);
  const currentPdf = invoicePdfText(currentView, linked.xml_sha256, key => key);
  assert.match(currentPdf, /einvoicing-correction-active-here/);
  assert.doesNotMatch(currentPdf, /einvoicing-correction-source/);
  assert.equal(activePaymentNotice(linked.correction_original_id, accepted.id).message, "einvoicing-correction-source");
});

test("384 acceptance protects the original approval while keeping its accounting route", () => {
  const approved = { ...pending, status: ReceivedStatus.Approved, accounting: ReceivedAccounting.Journal,
    decided_at: "2026-04-04T05:06:07Z", decided_by: "user", has_accepted_correction: true };
  assert.ok(!canWithdraw(approved, invoice));
  assert.equal(nextStep(approved, invoice), "journal");
  const active = { ...approved, active_payment_correction_id: "14",
    active_payment_correction: { ...correction, original_xml_sha256: approved.xml_sha256, changes: [payment] } };
  assert.ok(!canWithdraw(active, invoice));
  assert.equal(nextStep(active, invoice), "journal");
  const closed = { ...active, status: ReceivedStatus.ClosedWithoutPosting };
  assert.ok(validReview(closed, invoice));
  assert.equal(nextStep(closed, invoice), null);
});
