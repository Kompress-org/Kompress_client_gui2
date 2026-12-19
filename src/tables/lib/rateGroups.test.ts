import assert from "node:assert/strict";
import test from "node:test";
import { generatedRateFields, rateDefinition, rateGroupIssue, rateGroups, ratesByOwner, reuseRate } from "./rateGroups.ts";

const invoice = { column: "Net EUR", date_column: "Invoice date", target_currency: "EUR", rate_group: "Invoice", inherit_owner_rate: false };
const separate = { ...invoice, column: "VAT EUR", date_column: "Day", rate_group: "" };
const groups = rateGroups([{ conversion: invoice, currency: "CZK" }]);

test("each named rate has one selector set and individual results, independently of other dates", () => {
  const vat = reuseRate(separate, groups[0], false);
  assert.deepEqual(vat, { ...invoice, column: "VAT EUR" });
  assert.deepEqual(rateGroups([{ conversion: separate }, { conversion: vat }, { conversion: invoice }]).map((g) => g.conversion.rate_group), ["Invoice"]);
  const names = new Set([...generatedRateFields("Net", invoice), ...generatedRateFields("VAT", vat)].map((field) => field.source));
  assert.deepEqual([...names], ["Net EUR", "Net EUR conversion", "Invoice rate mode", "Invoice rate date", "Invoice rate", "VAT EUR", "VAT EUR conversion"]);
  assert.equal(rateDefinition({ ...invoice, rate_group: " Settlement " }, "EUR")?.rate_group, "Settlement");
  assert.equal(rateDefinition(null, "EUR"), null);
});

test("inheriting a rate keeps the child's date binding and requires the actual owner group", () => {
  const owners = ratesByOwner({ tables: [
    { name: "orders", columns: [{ currency: "CZK", conversion: invoice }] },
    { name: "shared", global: true, columns: [{ conversion: invoice }] },
  ] });
  assert.equal(owners.has("shared"), false);
  const available = owners.get("orders")!;
  const conversion = reuseRate(separate, available[0], true);
  assert.deepEqual(conversion, { ...separate, rate_group: "Invoice", inherit_owner_rate: true });
  assert.equal(rateGroupIssue({ currency: "CZK", conversion }, [], available), undefined);
  assert.equal(rateGroupIssue({ currency: "CZK", conversion }, [], []), "builder-rate-owner-missing");
});

test("dates, target and source currencies must agree within a named rate", () => {
  assert.equal(rateGroupIssue({ conversion: { ...invoice, date_column: "Paid" } }, groups, []), "builder-rate-mismatch");
  assert.equal(rateGroupIssue({ conversion: { ...invoice, target_currency: "GBP" } }, groups, []), "builder-rate-mismatch");
  assert.equal(rateGroupIssue({ currency: "GBP", conversion: invoice }, groups, []), "builder-rate-currency");
  assert.equal(rateGroupIssue({ currency: "GBP", conversion: separate }, groups, []), undefined);
  const row = { column: "Currency", fill: 1, source_column: "", source_link_column: "" };
  const variable = rateGroups([{ conversion: invoice, row_currency: row }]);
  assert.equal(rateGroupIssue({ conversion: invoice, row_currency: row }, variable, []), undefined);
  assert.equal(rateGroupIssue({ conversion: invoice, row_currency: { ...row, column: "FX" } }, variable, []), "builder-rate-currency");
});
