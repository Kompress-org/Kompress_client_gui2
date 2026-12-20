import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { OfficialLayer, type OfficialValidation } from "./officialValidation.ts";
import { ReceivedKind, ReceivedStatus, allocationLabels, displayMoney, initialAllocations, invoiceFields, invoicePdfText, journalSides, nextStep,
  AdjustmentKind, InvoiceRule, Severity, canApprove, canConfirmCalculations, canConfirmVat, matchesSelection,
  sameOriginal, sameReview, refreshedReview, ReceivedValidation, validReview,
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
  id: "9223372036854775807", channel: "A", provider_document_id: "p1", document_id: invoice.number,
  document_type_id: "", process_id: "", sender_participant_id: invoice.supplier_id, receiver_participant_id: invoice.customer_id,
  xml_sha256: "a".repeat(64), xml_bytes: 1234, archive_id: null, received_at: "2026-02-02T00:00:00Z", settled: true,
  snapshot_sha256: "b".repeat(64), validation: ReceivedValidation.V4Passed,
  official_validation: { version: "3.0.22", issues: [] }, validation_refresh_required: false,
  correction: null, correction_original_id: null, payment_change_acknowledged: false,
  has_vat_rounding: false, vat_differences: [], vat_acknowledged_by: "", vat_acknowledged_at: "",
  has_calculation_warning: false, discrepancies: [], calculation_acknowledged_by: "", calculation_acknowledged_at: "",
  refreshed_by: "", refreshed_at: "",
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
  ...pending, validation: ReceivedValidation.V4Warnings, has_vat_rounding: true, vat_differences: [comparison],
};

test("pending V1 and V2 need a current report but approved historical invoices still reach accounting", () => {
  const oldInvoice = { ...invoice, adjustments: [], lines: [{ ...invoice.lines[0], unit_price: null, base_quantity: "", vat_category: "" }] };
  const refreshed = { ...pending, snapshot_sha256: "c".repeat(64), refreshed_by: "user", refreshed_at: "2026-03-20T14:00:00Z" };
  for (const validation of [ReceivedValidation.V1Passed, ReceivedValidation.V2Passed]) {
    const old = { ...pending, validation, official_validation: null, validation_refresh_required: true };
    assert.equal(nextStep(old, oldInvoice), "refresh");
    assert.ok(!canApprove(old, oldInvoice));
    assert.equal(nextStep({ ...old, status: ReceivedStatus.Approved, validation_refresh_required: false }, oldInvoice), "journal");
    assert.ok(refreshedReview(old, refreshed));
    assert.ok(!sameReview(old, refreshed));
    assert.ok(!refreshedReview(old, { ...refreshed, xml_sha256: "x" }));
    assert.ok(!refreshedReview(old, { ...refreshed, snapshot_sha256: old.snapshot_sha256 }));
    assert.ok(!refreshedReview(old, { ...refreshed, status: ReceivedStatus.Approved }));
    assert.ok(refreshedReview(old, { ...refreshed, status: ReceivedStatus.Blocked, validation: ReceivedValidation.V4Blocked,
      review_error: "Invalid amount" }));
    assert.ok(!invoicePdfText(invoiceFields(oldInvoice, date => date), old.xml_sha256, key => key).includes("inbox-unit-price"));
  }
  const oldWarning = { ...warned, validation: ReceivedValidation.V2VatRounding, official_validation: null, validation_refresh_required: true };
  assert.equal(nextStep(oldWarning, supplierInvoice), "refresh");
  assert.ok(!canApprove(oldWarning, supplierInvoice, oldWarning));
  assert.equal(nextStep({ ...oldWarning, status: ReceivedStatus.Approved, validation_refresh_required: false,
    vat_acknowledged_by: "user", vat_acknowledged_at: refreshed.refreshed_at }, supplierInvoice), "journal");
  assert.ok(!canApprove(refreshed, oldInvoice));
  assert.ok(canApprove(refreshed, invoice));
});

test("V4 warning-only reports need no monetary acknowledgement and cannot be substituted", () => {
  const warning = { layer: OfficialLayer.Peppol, severity: Severity.Warning, rule_id: "SK-R-004",
    location: "/Invoice/AccountingSupplierParty", message: "Missing postal code" };
  const report: OfficialValidation = { version: "3.1.0", issues: [warning] };
  const item = { ...pending, validation: ReceivedValidation.V4Warnings, official_validation: report };
  assert.ok(canApprove(item, invoice));
  assert.ok(sameReview(item, structuredClone(item)));
  assert.ok(!sameReview(item, { ...item, official_validation: { ...report, version: "3.0.22" } }));
  assert.ok(!sameReview(item, { ...item, official_validation: { ...report, issues: [{ ...warning, location: "/other" }] } }));
  const fatal = { ...report, issues: [{ ...warning, severity: Severity.Error }] };
  for (const official_validation of [null, fatal, { ...report, version: "" }, { ...report, issues: [] },
    { ...report, issues: [{ ...warning, message: "" }] }, { ...report, issues: Array(101).fill(warning) }]) {
    assert.equal(nextStep({ ...item, official_validation }, invoice), null);
    assert.equal(nextStep({ ...item, official_validation, status: ReceivedStatus.Approved }, invoice), null);
  }
  const blocked = { ...item, official_validation: fatal, review_error: "Blocked", status: ReceivedStatus.Blocked,
    validation: ReceivedValidation.V4Blocked };
  assert.ok(validReview(blocked, invoice));
  assert.equal(nextStep(blocked, invoice), null);
  assert.ok(!canApprove(blocked, invoice));
  assert.ok(!canApprove({ ...pending, official_validation: report }, invoice));
  assert.ok(!canApprove({ ...warned, official_validation: report }, supplierInvoice));
});

test("V4 review requires refreshing older reports before approval, including blocked receipts without a projection", () => {
  const stale = { ...pending, validation_refresh_required: true };
  const legacy = { ...stale, validation: ReceivedValidation.V3Passed, official_validation: null };
  const fresh = { ...pending, official_validation: { version: "3.1.0", issues: [] },
    snapshot_sha256: "c".repeat(64), refreshed_by: "user", refreshed_at: "2027-03-20T14:00:00Z" };
  for (const previous of [legacy, stale]) {
    assert.equal(nextStep(previous, invoice), "refresh");
    assert.ok(!canApprove(previous, invoice));
    assert.ok(refreshedReview(previous, fresh));
    assert.ok(!refreshedReview(previous, { ...fresh, validation_refresh_required: true }));
    assert.ok(!refreshedReview(previous, { ...fresh, official_validation: null }));
    assert.equal(nextStep({ ...previous, status: ReceivedStatus.Approved, validation_refresh_required: false }, invoice), "journal");
  }
  assert.ok(!canApprove({ ...legacy, validation_refresh_required: false }, invoice));
  const legacyWarnings = { ...warned, validation: ReceivedValidation.V3Warnings, official_validation: null,
    status: ReceivedStatus.Approved, vat_acknowledged_by: "user", vat_acknowledged_at: fresh.refreshed_at };
  assert.equal(nextStep(legacyWarnings, supplierInvoice), "journal");
  for (const validation of [ReceivedValidation.V1Blocked, ReceivedValidation.V2Blocked,
    ReceivedValidation.V3Blocked, ReceivedValidation.V4Blocked]) {
    const blocked = { ...(validation === ReceivedValidation.V4Blocked ? stale : legacy), validation,
      status: ReceivedStatus.Blocked, review_error: "Unreadable invoice" };
    assert.equal(nextStep(blocked, null), "refresh");
    assert.ok(refreshedReview(blocked, fresh));
    assert.equal(nextStep({ ...blocked, validation_refresh_required: false }, null), null);
    assert.equal(nextStep({ ...blocked, validation: ReceivedValidation.Damaged }, null), null);
    assert.equal(nextStep({ ...blocked, snapshot_sha256: "" }, null), null);
    assert.equal(nextStep({ ...blocked, status: ReceivedStatus.Pending }, null), null);
  }
});

test("V4 review and PDF keep unit price precision, both adjustment levels, separate parties and multiple payment instructions", () => {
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

test("V4 requires separate calculation and VAT confirmations for the verified approval and journal preview", () => {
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
  const approved = { ...both, status: ReceivedStatus.Approved, vat_acknowledged_by: "A", vat_acknowledged_at: "2026-03-20T14:00:00Z" };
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

test("V4 blocks invalid arithmetic but keeps the affected line, amounts and calculation visible in the PDF", () => {
  const row = { ...calculation, severity: Severity.Error, declared: money("100.00"), calculated: money("120.00"), difference: money("-20.00") };
  const blocked = { ...pending, validation: ReceivedValidation.V4Blocked, status: ReceivedStatus.Blocked, discrepancies: [row] };
  const original = { ...invoice, lines: [{ ...invoice.lines[0], unit_price: money("12.00"), base_quantity: "1" }] };
  assert.ok(validReview(blocked, original));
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

test("V4 percentage warnings identify the declared charge or discount on the invoice or line", () => {
  const discrepancy = { ...calculation, rule: InvoiceRule.Adjustment, line_id: "", path: "cac:AllowanceCharge[1]/cbc:Amount",
    declared: money("1.00"), calculated: money("0.99") };
  const item = { ...pending, validation: ReceivedValidation.V4Warnings, has_calculation_warning: true, discrepancies: [discrepancy] };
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

test("V4 VAT rounding needs explicit approval of the current verified detail, while rejection stays available", () => {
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
  const approved = { ...warned, status: ReceivedStatus.Approved };
  assert.equal(nextStep(approved, supplierInvoice), null);
  assert.equal(nextStep({ ...approved, vat_acknowledged_by: "user", vat_acknowledged_at: "2026-03-20T14:00:00Z" }, supplierInvoice), "journal");
  assert.ok(!canApprove({ ...pending, validation: ReceivedValidation.V2Passed }, invoice));
  assert.equal(nextStep({ ...pending, validation: ReceivedValidation.V2Blocked }, invoice), null);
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
  assert.equal(nextStep({ ...warned, validation: ReceivedValidation.V2Passed }, supplierInvoice), null);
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
  const approved = { ...pending, status: ReceivedStatus.Approved };
  assert.ok(sameReview(pending, approved));
  assert.equal(sameReview(pending, { ...approved, snapshot_sha256: "c".repeat(64) }), false);
  for (const original of [pending, approved]) {
    for (const change of [{ snapshot_sha256: "" }, { validation: ReceivedValidation.Unspecified },
      { validation: ReceivedValidation.Damaged }, { validation: ReceivedValidation.UnsupportedVersion },
      { validation: ReceivedValidation.V1Blocked }]) {
      const current = { ...original, ...change };
      assert.ok(sameOriginal(original, current));
      assert.equal(sameReview(original, current), false);
      assert.equal(nextStep(current, invoice), null);
    }
  }
});

test("approval is a separate step from accounting and neither step repeats after a journal exists", () => {
  assert.equal(nextStep(pending, invoice), "decide");
  const approved = { ...pending, status: ReceivedStatus.Approved };
  assert.equal(nextStep(approved, invoice), "journal");
  for (const item of [pending, approved]) {
    assert.equal(nextStep(item, null), null);
    for (const patch of [{ status: ReceivedStatus.Rejected }, { status: ReceivedStatus.Journaled },
      { status: ReceivedStatus.Blocked }, { journal_id: "42" }, { settled: false }, { xml_sha256: "" }, { review_error: "invalid" }]) {
      assert.equal(nextStep({ ...item, ...patch }, invoice), null);
    }
  }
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

test("all four inbox locales cover the evidence, review and journal labels", () => {
  const keys = new Set(invoiceFields(invoice, date => date).totals.map(([key]) => key));
  for (const name of ["ReceivedInbox.tsx", "IncomingJournal.tsx", "ReceivedPreview.tsx", "VatRoundingWarning.tsx",
    "CorrectionReview.tsx", "CalculationDifferences.tsx", "EinvoicingPage.tsx", "receivedInvoice.ts", "OfficialReport.tsx", "../../documents/components/InvoiceXmlDialog.tsx"]) {
    const source = readFileSync(new URL(name, import.meta.url), "utf8");
    for (const match of source.matchAll(/"((?:inbox-|einvoicing-official-|einvoicing-correction-)[a-z-]+)"/g)) keys.add(match[1]);
  }
  for (const language of ["en", "sk", "cs", "hu"]) {
    const messages = readFileSync(new URL(`../../i18n/locales/${language}/main.ftl`, import.meta.url), "utf8");
    const labels = [...messages.matchAll(/^((?:inbox-|einvoicing-official-|einvoicing-correction-)[a-z-]+) = .+$/gm)].map(match => match[1]);
    for (const key of keys) assert.equal(labels.filter(label => label === key).length, 1, `${language}: ${key}`);
    assert.ok(messages.includes("inbox-review-evidence = "));
    assert.ok(messages.includes("inbox-checks-passed = "));
    assert.ok(messages.includes("inbox-checks-blocked = "));
  }
});

const payment = { path: "PaymentMeans/PaymentID", before: "364", after: "365", payment_sensitive: true };
const correction = {
  original_number: "INV-13", original_issue_date: "2026-01-02", original_xml_sha256: "d".repeat(64),
  changes: [{ path: "Note", before: "A", after: "B", payment_sensitive: false }],
};
const corrected = { ...invoice, kind: ReceivedKind.Correction };
const linked = { ...pending, validation: ReceivedValidation.V5Passed, correction, correction_original_id: "9223372036854775806" };

test("384 requires the verified V5 comparison with a different original and cannot create a second journal", () => {
  assert.ok(canApprove(linked, corrected));
  assert.equal(nextStep(linked, invoice), null);
  assert.equal(nextStep(pending, corrected), null);
  assert.equal(journalSides(corrected), null);
  for (const patch of [
    { correction: null }, { correction_original_id: null }, { correction_original_id: linked.id },
    { correction: { ...correction, original_issue_date: "2026-02-31" } },
    { correction: { ...correction, changes: [] } }, { correction: { ...correction, original_number: "Other" } },
    { correction: { ...correction, original_xml_sha256: linked.xml_sha256 } }, { official_validation: null },
    { validation: ReceivedValidation.V4Passed }, { payment_change_acknowledged: true }, { status: ReceivedStatus.Approved },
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
  const sensitive = { ...warned, validation: ReceivedValidation.V5Warnings, correction_original_id: "9",
    correction: { ...correction, changes: [payment] }, discrepancies: [calculation], has_calculation_warning: true };
  assert.equal(nextStep(sensitive, document), "decide");
  assert.ok(!canApprove(sensitive, document, sensitive, sensitive));
  assert.ok(!canApprove(sensitive, document, sensitive, sensitive, { ...sensitive }));
  assert.ok(!canApprove(sensitive, document, undefined, sensitive, sensitive));
  assert.ok(!canApprove(sensitive, document, sensitive, undefined, sensitive));
  assert.ok(canApprove(sensitive, document, sensitive, sensitive, sensitive));
  assert.ok(validReview({ ...sensitive, status: ReceivedStatus.Rejected }, document));
  const accepted = { ...sensitive, status: ReceivedStatus.CorrectionAccepted, payment_change_acknowledged: true };
  assert.ok(validReview(accepted, document));
  assert.ok(!validReview({ ...accepted, payment_change_acknowledged: false }, document));
  assert.ok(!sameReview(sensitive, { ...sensitive, correction: { ...correction, changes: [{ ...payment, payment_sensitive: false }] } }));
});

test("384 blocked receipts can recheck missing originals while keeping the same XML", () => {
  const prior = { ...pending, validation: ReceivedValidation.V4Blocked, status: ReceivedStatus.Blocked,
    review_error: "Unsupported type", validation_refresh_required: true };
  assert.equal(nextStep(prior, null), "refresh");
  const unmatched = { ...prior, validation: ReceivedValidation.V5Blocked, review_error: "Original missing",
    snapshot_sha256: "e".repeat(64), refreshed_by: "user", refreshed_at: "2026-03-20T14:00:00Z" };
  assert.ok(refreshedReview(prior, unmatched));
  assert.ok(validReview(unmatched, corrected));
  const view = invoiceFields(corrected, date => date);
  assert.ok(view.totals.some(([label]) => label === "einvoicing-correction-declared"));
  assert.ok(invoicePdfText(view, prior.xml_sha256, key => key).includes("einvoicing-correction-incomplete"));
  assert.equal(nextStep(unmatched, corrected), "refresh");
  assert.equal(nextStep({ ...unmatched, validation_refresh_required: false }, corrected), null);
  assert.ok(!canApprove(unmatched, corrected));
  const matched = { ...linked, refreshed_by: "user", refreshed_at: "2026-03-21T14:00:00Z" };
  assert.ok(refreshedReview(unmatched, matched));
  assert.ok(!refreshedReview(unmatched, { ...matched, xml_sha256: "f".repeat(64) }));
  assert.ok(!refreshedReview(unmatched, { ...matched, correction_original_id: null }));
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
