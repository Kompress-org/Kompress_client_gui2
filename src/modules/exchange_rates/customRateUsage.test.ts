import assert from "node:assert/strict";
import test from "node:test";
import {
  appendUsagePage, canViewRateUsage, usageCursor, usageRecords, UsageState,
  type CustomRateUsage, type CustomRateUsageAmount, type CustomRateUsageRow,
} from "./customRateUsage.ts";

const profile = "Books";
const rateId = "9223372036854775807";
const version = "9007199254740993";
const permissions = [
  { object: "exchange-rates:Books", action: "read" },
  { object: "data:Books/custom_rates", action: "read" },
  { object: "data:Books/Invoices", action: "read" },
  { object: "data:Books/Invoices", action: "update" },
];
const net: CustomRateUsageAmount = {
  amount_column: "Net", rate_group: "Sale", custom_rate_version: "9007199254740992",
  inherit_owner_rate: false, refreshable: true,
};
const invoice: CustomRateUsageRow = {
  table_name: "Invoices", record_id: "9223372036854775806", row_revision: "9007199254740995",
  state: UsageState.Editable, amounts: [net, { ...net, amount_column: "Tax" }],
};
const page: CustomRateUsage = { current_rate_version: version, rows: [invoice], has_more: true };

test("usage belongs to a saved custom rate with both profile permissions", () => {
  assert.ok(canViewRateUsage(profile, "custom_rates", rateId, permissions));
  assert.ok(!canViewRateUsage(profile, "custom_rates", "", permissions));
  assert.ok(!canViewRateUsage(profile, "Invoices", rateId, permissions));
  assert.ok(!canViewRateUsage(profile, "custom_rates", rateId, permissions.slice(1)));
  assert.ok(!canViewRateUsage(profile, "custom_rates", rateId, permissions.slice(0, 1)));
  assert.ok(!canViewRateUsage("Other", "custom_rates", rateId, permissions));
});

test("paging keeps all amounts on the same live row and uses the last server key even when locally hidden", () => {
  assert.deepEqual(usageCursor(), { afterTable: "", afterId: "0" });
  const first = appendUsagePage(undefined, page);
  const second = appendUsagePage(first, { ...page, rows: [{ ...invoice, table_name: "Receipts" }] });
  assert.deepEqual(usageCursor(second), { afterTable: "Receipts", afterId: invoice.record_id });
  const visible = usageRecords(profile, second, permissions);
  assert.equal(visible.length, 1);
  assert.deepEqual(visible[0].target, { profile, table: "Invoices", id: invoice.record_id });
  assert.deepEqual(visible[0].amounts, invoice.amounts);
  const readable = usageRecords(profile, second, [...permissions, { object: "data:Books/Receipts", action: "read" }]);
  assert.equal(readable[1].state, UsageState.ReadOnly);
  assert.notEqual(readable[0].key, readable[1].key);
});

test("do not combine different generations, repeated records, unknown states or inexact revisions", () => {
  assert.throws(() => appendUsagePage(page, { ...page, rows: [], has_more: false, current_rate_version: "9007199254740994" }));
  assert.throws(() => appendUsagePage(page, page));
  assert.throws(() => appendUsagePage(page, { ...page, rows: [] }));
  for (const invalid of [{ state: 0 as UsageState }, { row_revision: "0" }, { record_id: "9223372036854775808" }]) {
    assert.throws(() => appendUsagePage(undefined, { ...page, rows: [{ ...invoice, ...invalid }] }));
  }
});
