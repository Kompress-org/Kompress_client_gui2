import { test } from "node:test";
import assert from "node:assert/strict";
import { generatedRateFields, invalidRateReference, rateDeclaration, rateDraft, rates, ratesByOwner, stageRate } from "./rateGroups.ts";
import { physicalColumnDefinition } from "./physicalDefinition.ts";

const day = { name: "Issued", field_type: "date", required: true };
const definition = { ...rateDraft("EUR", "Issued").definition, source_currency: "CZK" };
const invoice = rateDeclaration("Invoice", definition);
const vat = { name: "VAT", conversion: { column: "", rate_column: "Invoice", ledger_postings: [] } };

test("a standalone rate does not need Net or any amount", () => {
  const draft = { ...rateDraft("EUR"), definition };
  assert.deepEqual(stageRate(draft, true, "Invoice", "", "", [day], [], ["Issued"]),
    { rate: invoice, conversion: null, issue: undefined });
  assert.equal(physicalColumnDefinition(invoice).exchange_rate, definition);
  assert.equal(invalidRateReference([day, invoice], []), undefined);
  assert.equal(invalidRateReference([day, invoice, vat], []), undefined);
  assert.equal(invalidRateReference([day, vat], []), "builder-rate-missing");
  assert.deepEqual(generatedRateFields(invoice, rates([invoice])).map(c => c.source), ["Invoice rate mode", "Invoice rate date", "Invoice rate"]);
  assert.deepEqual(generatedRateFields(vat, rates([invoice])).map(c => c.source), ["VAT in EUR", "VAT in EUR conversion"]);
});

test("Convert stages an independent rate and subsequent amounts reference it", () => {
  const added = stageRate(rateDraft("EUR", "Issued"), false, "Net", "CZK", "", [day], [], ["Issued"]);
  assert.equal(added.rate?.name, "Net FX");
  assert.equal(added.conversion?.rate_column, "Net FX");
  const existing = { ...rateDraft("EUR"), existing: "Net FX" };
  const next = stageRate(existing, false, "VAT", "CZK", "", [day, added.rate!], [], ["Issued"]);
  assert.equal(next.rate, null);
  assert.equal(next.conversion?.rate_column, "Net FX");
  assert.equal(stageRate(existing, false, "Tax", "GBP", "", [added.rate!], [], ["Issued"]).issue, "builder-rate-currency");
  assert.equal(stageRate(existing, false, "Tax", "CZK", "", [], [], []).issue, "builder-rate-missing");
});

test("an inherited line can select the owner's rate without a local date", () => {
  const owners = ratesByOwner({ tables: [{ name: "orders", columns: [invoice] }] }).get("orders")!;
  const draft = rateDraft("EUR", "", owners[0]);
  const result = stageRate(draft, false, "VAT", "CZK", "", [], owners, []);
  assert.equal(result.issue, undefined);
  assert.equal(result.rate?.exchange_rate.owner_rate_column, "Invoice");
  assert.equal(result.rate?.exchange_rate.date_column, "");
  assert.equal(invalidRateReference([result.rate!], []), "builder-rate-owner-missing");
  assert.equal(invalidRateReference([result.rate!], owners), undefined);
});

test("a standalone inherited rate asks for a local currency source", () => {
  const owner = { name: "Invoice", definition: { ...definition, source_currency: "", source_currency_column: "Header currency" } };
  const draft = rateDraft("EUR", "", owner);
  assert.equal(draft.definition.source_currency_column, "");
  assert.equal(stageRate(draft, true, "Line rate", "", "", [], [owner], []).issue, "builder-rate-currency");
  draft.definition.source_currency = "CZK";
  assert.equal(stageRate(draft, true, "Line rate", "", "", [], [owner], []).issue, undefined);
});

test("the exchange rate type is independent of links and inherited lines have no selectors", () => {
  const parent = physicalColumnDefinition(invoice);
  assert.equal(parent.field_type, "exchange_rate");
  assert.equal(Object.hasOwn(parent, "link_mode"), false);
  const child = rateDeclaration("Line rate", { ...definition, owner_rate_column: "Invoice", date_column: "" });
  assert.deepEqual(generatedRateFields(child, rates([invoice])), []);
});

test("converted money posts through a different declaration than original money", () => {
  const conversion = stageRate({ ...rateDraft("EUR"), existing: "Invoice" }, false, "Net", "CZK", "", [day, invoice], [], ["Issued"]).conversion!;
  assert.deepEqual(conversion.ledger_postings, []);
  const destination = { link_column: "Vendor", target_column: "Due EUR", date_column: "" };
  const definition = physicalColumnDefinition({
    ...invoice, name: "Net", field_type: "money", exchange_rate: null, currency: "CZK",
    ledger_postings: [{ ...destination, target_column: "Due CZK" }],
    conversion: { ...conversion, ledger_postings: [destination] },
  });
  assert.equal(definition.ledger_postings?.[0].target_column, "Due CZK");
  assert.deepEqual(definition.conversion?.ledger_postings, [destination]);
});
