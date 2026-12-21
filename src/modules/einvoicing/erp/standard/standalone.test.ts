import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { calculate, type Invoice, type Row } from "../draft.ts";
import { invoiceBlueprint } from "../setup.ts";

function input(category = "S"): Invoice {
  const taxed = category !== "O";
  return {
    header: { Number: "VF-2026-1", "Buyer reference": "PO-8", "Currency code": "EUR",
      "Issue date": "2026-12-10", "Due date": "2026-12-24" },
    seller: { Name: "Dodávateľ", "Tax ID": "2020123456", "Registration ID": "12345678",
      "VAT ID": taxed ? "SK2020123456" : "", Street: "Hlavná 1", City: "Bratislava", "Postal code": "81101", Country: "SK" },
    buyer: { Name: "Odberateľ", "Tax ID": "2020654321", "Registration ID": "87654321",
      Street: "Dlhá 2", City: "Košice", "Postal code": "04001", Country: "SK" },
    lines: [{ Item: "Stolička", Quantity: "2", Unit: "H87", "Unit price": "10.00",
      "VAT category": category, "VAT rate": category === "S" ? "23" : taxed ? "0" : "" }],
    payments: [], references: [], adjustments: [],
  };
}

test("line and price allowances are independent, with an explicit price basis", () => {
  const draft = input();
  Object.assign(draft.lines[0], { "Gross price": "12.00", "Price discount": "2.00", "Base quantity": "2" });
  draft.lineAdjustments = [[{ Charge: "false", Amount: "1.00", "Reason code": "95", "Base amount": "10.00", Percentage: "10" },
    { Charge: "true", Amount: "0.50", Reason: "Balenie" }]];
  assert.equal(calculate(draft).totals["Line total"], 950n);
  assert.equal(calculate(draft).totals["Payable amount"], 1169n);
  draft.lineAdjustments[0][0].Percentage = "20";
  assert.throws(() => calculate(draft), /erp-invalid/);
  draft.lineAdjustments[0][0].Percentage = "10";
  draft.lines[0]["Gross price"] = "11.00";
  assert.throws(() => calculate(draft), /erp-invalid/);
});

test("exemption, reverse charge and outside-scope tax treatments are distinct", () => {
  const exempt = input("E");
  assert.throws(() => calculate(exempt), /erp-missing/);
  exempt.exemptionReason = "Dodanie je oslobodené od dane";
  assert.equal(calculate(exempt).vat[0].cents, 0n);
  const reverse = input("AE");
  assert.deepEqual(calculate(reverse).vat.map(v => v.code), ["VATEX-EU-AE"]);
  delete reverse.buyer["Registration ID"];
  assert.throws(() => calculate(reverse), /erp-missing/);
  const outside = input("O");
  assert.equal(calculate(outside).vat[0].rate, "");
  outside.lines.push(input("Z").lines[0]);
  assert.throws(() => calculate(outside), /erp-invalid/);
});

// Model an independent writer supplying rows, including declared totals.
// Expected values are deliberately independent of the desktop calculator.
function records(category: string, net: string, tax: string, gross: string, reason = "", code = "") {
  const { header, seller, buyer, lines } = input(category);
  const totals: Row = { ...header, "Type code": "380", "Line total": net, "Tax exclusive total": net,
    "Tax total": tax, "Tax inclusive total": gross, "Payable amount": gross };
  return {
    einvoices: [{ ...totals, Seller: seller, Buyer: buyer }],
    einvoice_lines: [{ ...lines[0], "Line ID": "1", "Line amount": net, Invoice: totals }],
    einvoice_line_adjustments: [] as Row[], einvoice_adjustments: [] as Row[],
    einvoice_references: [] as Row[], einvoice_payments: [] as Row[],
    einvoice_vat: [{ "VAT category": category, "VAT rate": lines[0]["VAT rate"], "Taxable amount": net,
      "Tax amount": tax, "Exemption reason": reason, "Exemption reason code": code, Invoice: totals }],
  };
}

test("standalone profile includes the complete invoice layout without any ERP source", async () => {
  const preset = process.env.KOMPRESS_SK_PRESET ?? new URL("../../../../../../server/src/modules/einvoicing/presets/sk_efaktura_peppol_bis3.json", import.meta.url);
  const blueprint = JSON.parse(await invoiceBlueprint(readFileSync(preset, "utf8"), { kind: "text" }));
  assert.equal(blueprint.tables.length, 8);
  assert.equal(blueprint.tables.some((t: { name: string }) => t.name === "einvoice_sources"), false);
  assert.equal(JSON.stringify(blueprint).includes("Source record"), false);
  const [template] = blueprint.profile.documents_text.templates;
  assert.ok(template.source_code.includes("{{#lines}}"));
  assert.ok(template.source_code.includes("{{#adjustments}}"));
  const regular = records("S", "20.00", "4.60", "24.60");
  const discounted = records("S", "9.50", "2.19", "11.69");
  Object.assign(discounted.einvoice_lines[0], { "Gross price": "12.00", "Price discount": "2.00", "Base quantity": "2" });
  discounted.einvoice_line_adjustments = [
    { Line: "1", Charge: "false", "Reason code": "95", Amount: "1.00", Percentage: "10", "Base amount": "10.00", "Currency code": "EUR" },
    { Line: "1", Charge: "true", Reason: "Balenie", Amount: "0.50", "Currency code": "EUR" },
  ];
  const reverse = records("AE", "20.00", "0.00", "20.00", "prenesenie daňovej povinnosti", "VATEX-EU-AE");
  const exempt = records("E", "20.00", "0.00", "20.00", "Dodanie je oslobodené od dane");
  const outside = records("O", "20.00", "0.00", "20.00", "Nie je predmetom DPH", "VATEX-EU-O");
  const zero = records("Z", "20.00", "0.00", "20.00");
  const prepared = structuredClone(regular);
  Object.assign(prepared.einvoices[0], { "Paid amount": "5.00", Rounding: "-0.01", "Payable amount": "19.59" });
  const foreign = structuredClone(regular);
  Object.assign(foreign.einvoices[0], { "Currency code": "USD", "VAT currency": "EUR", "VAT total in EUR": "4.20" });
  foreign.einvoice_lines[0].Invoice["Currency code"] = "USD";
  foreign.einvoice_vat[0].Invoice["Currency code"] = "USD";
  const cases: { valid: boolean; data: typeof regular; expected?: string }[] = [regular, discounted, reverse, exempt, outside, zero, prepared, foreign].map(data => ({ valid: true, data }));
  const invalid = (original: typeof regular, expected: string, change: (data: typeof regular) => void) => {
    const data = structuredClone(original);
    change(data);
    cases.push({ valid: false, data, expected });
  };
  invalid(regular, "BR-CO-25", data => Object.assign(data.einvoices[0], { "Due date": "" }));
  invalid(regular, "BR-61", data => data.einvoice_payments.push({ "Payment means": "58" }));
  invalid(regular, "R061", data => data.einvoice_payments.push({ "Payment means": "59" }));
  invalid(regular, "cac:LegalMonetaryTotal/cbc:PayableAmount", data => Object.assign(data.einvoices[0], { "Payable amount": "24.61" }));
  invalid(exempt, "BR-E-10", data => data.einvoice_vat[0]["Exemption reason"] = "");
  invalid(reverse, "BR-AE-02", data => data.einvoices[0].Buyer["Registration ID"] = "");
  invalid(discounted, "cac:InvoiceLine[1]/cac:AllowanceCharge[1]/cbc:Amount", data => data.einvoice_line_adjustments[0].Amount = "1.50");
  invalid(discounted, "BR-42", data => data.einvoice_line_adjustments[0]["Reason code"] = "");
  invalid(discounted, "BR-CL-20", data => data.einvoice_line_adjustments[1]["Reason code"] = "95");
  invalid(exempt, "VATEX code does not match", data => data.einvoice_vat[0]["Exemption reason code"] = "VATEX-EU-IC");
  invalid(reverse, "Slovak reverse charge wording", data => data.einvoice_vat[0]["Exemption reason"] = "");
  invalid(regular, "Invalid Slovak IČ DPH", data => data.einvoices[0].Seller["VAT ID"] = "SK12");
  if (process.env.KOMPRESS_INVOICE_CASES) {
    mkdirSync(process.env.KOMPRESS_INVOICE_CASES, { recursive: true });
    writeFileSync(join(process.env.KOMPRESS_INVOICE_CASES, "cases.json"), JSON.stringify({ blueprint, cases }));
  }
});
