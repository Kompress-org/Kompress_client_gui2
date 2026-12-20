import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ReceivedKind, ReceivedStatus, allocationLabels, displayMoney, initialAllocations, invoiceFields, invoicePdfText, journalSides, nextStep,
  canApprove, canConfirmVat, matchesSelection, sameOriginal, sameReview, ReceivedValidation,
  validAllocations, journalPreviewStep, vatComparison,
  type ReceivedDocument, type ReceivedInvoice, type ReceivedJournal } from "./receivedInvoice.ts";

const money = (amount: string) => ({ amount, currency: "EUR" });
const invoice: ReceivedInvoice = {
  kind: ReceivedKind.Invoice, number: "INV-14", issue_date: "2026-02-01", due_date: "2026-03-01",
  supplier: "Makers", supplier_id: "0245:11", customer: "Buyer", customer_id: "0245:22", currency: "EUR",
  buyer_reference: "U10", order_reference: "PO-4", prior_invoice_numbers: ["INV-13"],
  lines: [{ id: "1", description: "Bottles", quantity: "10", unit: "EA", net: money("100.00"), vat_rate: "20" }],
  vat_breakdown: [{ category: "S", rate: "20", taxable: money("100.00"), tax: money("20.00") }],
  net: money("100.00"), tax: money("20.00"), gross: money("120.00"), prepaid: money("50.00"),
  rounding: money("0.02"), payable: money("70.02"), allowances: money("1.00"), charges: money("1.00"),
};
const pending: ReceivedDocument = {
  id: "9223372036854775807", channel: "A", provider_document_id: "p1", document_id: invoice.number,
  document_type_id: "", process_id: "", sender_participant_id: invoice.supplier_id, receiver_participant_id: invoice.customer_id,
  xml_sha256: "a".repeat(64), xml_bytes: 1234, archive_id: null, received_at: "2026-02-02T00:00:00Z", settled: true,
  snapshot_sha256: "b".repeat(64), validation: ReceivedValidation.V1Passed,
  has_vat_rounding: false, vat_differences: [], vat_acknowledged_by: "", vat_acknowledged_at: "",
  status: ReceivedStatus.Pending, decided_by: "", decided_at: "", rejection_reason: "", journal_id: null,
  journaled_by: "", journaled_at: "", review_error: "",
};

const supplierInvoice: ReceivedInvoice = {
  ...invoice, net: money("1.50"), tax: money("0.34"), gross: money("1.84"), payable: money("1.84"),
  prepaid: null, rounding: null, charges: null, allowances: null,
  lines: [{ ...invoice.lines[0], quantity: "1", net: money("1.50"), vat_rate: "23" }],
  vat_breakdown: [{ category: "S", rate: "23", taxable: money("1.50"), tax: money("0.34") }],
};
const comparison = {
  category: "S", rate: "23", taxable: money("1.50"), declared: money("0.34"), calculated: money("0.35"), difference: money("-0.01"),
};
const warned: ReceivedDocument = {
  ...pending, validation: ReceivedValidation.V2VatRounding, has_vat_rounding: true, vat_differences: [comparison],
};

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
  const approved = { ...warned, status: ReceivedStatus.Approved };
  assert.equal(nextStep(approved, supplierInvoice), null);
  assert.equal(nextStep({ ...approved, vat_acknowledged_by: "user", vat_acknowledged_at: "2026-03-20T14:00:00Z" }, supplierInvoice), "journal");
  assert.ok(canApprove({ ...pending, validation: ReceivedValidation.V2Passed }, invoice));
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
  const domestic = { accounting_currency: "USD", conversion: null, vat_differences: [] };
  assert.equal(journalPreviewStep("USD", journal, domestic), "confirm");
  assert.equal(journalPreviewStep("USD", journal, { accounting_currency: "EUR", conversion: null, vat_differences: [] }), "select");
  journal.conversion_options = { module_id: "exchange_rates", options_json: "{}" };
  assert.equal(journalPreviewStep("USD", journal, domestic), "invalid");
  const conversion = {
    source_id: "ecb", rate_date: "2026-03-19", original_units: usd("2.00"), accounting_units: money("1.00"),
    supplier_amount: money("0.61"), allocation_amounts: [money("0.51"), money("0.11")],
    difference: money("-0.01"), rounding_account: "", review_sha256: "",
  };
  const step = (patch: Partial<typeof conversion>) => journalPreviewStep("USD", journal, {
    accounting_currency: "EUR", conversion: { ...conversion, ...patch }, vat_differences: [],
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
  for (const name of ["ReceivedInbox.tsx", "IncomingJournal.tsx", "ReceivedPreview.tsx", "VatRoundingWarning.tsx", "EinvoicingPage.tsx", "receivedInvoice.ts"]) {
    const source = readFileSync(new URL(name, import.meta.url), "utf8");
    for (const match of source.matchAll(/"(inbox-[a-z-]+)"/g)) keys.add(match[1]);
  }
  for (const language of ["en", "sk", "cs", "hu"]) {
    const messages = readFileSync(new URL(`../../i18n/locales/${language}/main.ftl`, import.meta.url), "utf8");
    const labels = [...messages.matchAll(/^(inbox-[a-z-]+) = .+$/gm)].map(match => match[1]);
    for (const key of keys) assert.equal(labels.filter(label => label === key).length, 1, `${language}: ${key}`);
    assert.ok(messages.includes("inbox-review-evidence = "));
    assert.ok(messages.includes("inbox-checks-passed = "));
    assert.ok(messages.includes("inbox-checks-blocked = "));
  }
});
