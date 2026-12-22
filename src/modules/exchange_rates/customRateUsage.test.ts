import assert from "node:assert/strict";
import test from "node:test";
import type { RecordChangePreview } from "../../records/lib/recordChanges.ts";
import type { RecordBuffer } from "../../workspace/store.ts";
import type { ReviewedConversion } from "./rateReview.ts";
import {
  appendUsagePage, approvedRefresh, canViewRateUsage, refreshDraft, refreshRequest, usageCursor, usageRecords, UsageState,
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
  amount_column: "Net", rate_column: "Sale", custom_rate_version: "9007199254740992",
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
  const all = [{ object: "data:*", action: "read" }, { object: "exchange-rates:*", action: "read" }];
  assert.ok(canViewRateUsage(profile, "custom_rates", rateId, all));
  for (const object of ["data:Books/custom_rates", "exchange-rates:Books"]) {
    assert.ok(!canViewRateUsage(profile, "custom_rates", rateId, [...all, { object, action: "deny_read" }]));
  }
});

test("paging preserves server-authorized child rows even when the login lists only the family grant", () => {
  assert.deepEqual(usageCursor(), { afterTable: "", afterId: "0" });
  const first = appendUsagePage(undefined, page);
  const second = appendUsagePage(first, { ...page, rows: [{
    ...invoice, table_name: "InvoicesLines", state: UsageState.ReadOnly,
    amounts: [{ ...net, inherit_owner_rate: true, refreshable: false }],
  }] });
  assert.deepEqual(usageCursor(second), { afterTable: "InvoicesLines", afterId: invoice.record_id });
  const visible = usageRecords(profile, second);
  assert.equal(visible.length, 2);
  assert.deepEqual(visible[0].target, { profile, table: "Invoices", id: invoice.record_id });
  assert.deepEqual(visible[0].amounts, invoice.amounts);
  assert.equal(visible[0].row_revision, invoice.row_revision);
  assert.deepEqual(visible[1].target, { profile, table: "InvoicesLines", id: invoice.record_id });
  assert.equal(visible[1].state, UsageState.ReadOnly);
  assert.equal(visible[1].refresh.length, 0);
  assert.notEqual(visible[0].key, visible[1].key);
});

test("only outdated, local, server-refreshable amounts are selected, with one public alias per shared rate", () => {
  const amounts = [
    ...invoice.amounts, { ...net, amount_column: "Duty", rate_column: "Duty FX" },
    { ...net, amount_column: "Fees", rate_column: "Fee FX" },
    { ...net, amount_column: "Owner", inherit_owner_rate: true, rate_column: "Parent" },
    { ...net, amount_column: "Posting", rate_column: "", refreshable: false },
    { ...net, amount_column: "Current", rate_column: "Current FX", custom_rate_version: version },
  ];
  const rows = Object.values(UsageState).map(state => ({ ...invoice, record_id: String(state), amounts, state }));
  const [editable, ...restricted] = usageRecords(profile, { ...page, rows });
  assert.deepEqual(editable.refresh.map(amount => amount.amount_column), ["Net", "Tax", "Duty", "Fees"]);
  assert.deepEqual(refreshRequest(editable), {
    owner: null, refreshRateColumns: ["Sale", "Duty FX", "Fee FX"], previewToken: null,
  });
  for (const row of restricted) {
    assert.equal(row.refresh.length, 0);
    assert.throws(() => refreshRequest(row));
  }
});

function quote(customVersion: string): ReviewedConversion {
  return {
    custom_rate_record_id: rateId, custom_rate_version: customVersion, custom_rate_row_revision: "5",
    original: { amount: "12.00", currency: "USD" }, converted: { amount: "10.00", currency: "EUR" },
    conversion_basis_date: "2026-12-01", rate_date: "2026-11-30", accounting_units: "1", foreign_units: "1.2",
    selection_reason: "", source_id: "", official_observation_id: null, evidence_id: "8",
  };
}

const preview: RecordChangePreview = {
  affected_records: [], unlisted_records: 0, dependencies: [], preview_token: "proof", refreshed_sources: [], changes: [], underlying_copies: [],
  ledgers: [{ table_name: "Accounts", id: "5", blocked_columns: [], changes: [] }],
  conversions: invoice.amounts.map(amount => ({
    table_name: invoice.table_name, id: invoice.record_id, amount_column: amount.amount_column,
    rate_column: amount.rate_column, before_rate: null, after_rate: null, before_waiting: false, before: quote(amount.custom_rate_version), after: quote(version), waiting: false,
  })),
};

test("confirmation requires the reviewed token, all matching before and after proofs, and unblocked balances", () => {
  const [row] = usageRecords(profile, page);
  const confirm = (changes: Partial<RecordChangePreview>) => approvedRefresh(row, rateId, version, { ...preview, ...changes });
  assert.deepEqual(confirm({}), { owner: null, refreshRateColumns: ["Sale"], previewToken: "proof" });
  assert.equal(confirm({ preview_token: "" }), null);
  assert.equal(confirm({ ledgers: [{ ...preview.ledgers[0], blocked_columns: ["Balance"] }] }), null);
  const [first, second] = preview.conversions;
  assert.equal(confirm({ conversions: [first] }), null);
  for (const wrong of [
    { waiting: true }, { id: "1" }, { table_name: "Child" }, { rate_column: "Other" }, { after: null },
    { before: quote(version) }, { before: { ...quote(net.custom_rate_version), custom_rate_record_id: "5" } },
    { after: quote("9007199254740994") }, { after: { ...quote(version), custom_rate_record_id: "7" } },
  ]) assert.equal(confirm({ conversions: [first, { ...second, ...wrong }] }), null);
});

test("a draft on the rate, the row itself, a child conversion or a ledger target blocks refresh in this profile", () => {
  const [row] = usageRecords(profile, page);
  const effects = { ...preview, conversions: [...preview.conversions, { ...preview.conversions[0], table_name: "Child", id: "12" }] };
  for (const [table, id] of [["custom_rates", rateId], ["Invoices", invoice.record_id], ["Child", "12"], ["Accounts", "5"]]) {
    const buffer: RecordBuffer = {
      profile, table, id, key: "4", dirty: true, newRecord: false, saving: false, saveError: "", kept: [],
    };
    assert.equal(refreshDraft([buffer], row, rateId, effects)?.table_name, table);
    assert.equal(refreshDraft([{ ...buffer, profile: "Other" }], row, rateId, effects), undefined);
    assert.equal(refreshDraft([{ ...buffer, dirty: false }], row, rateId, effects), undefined);
  }
});

test("do not combine different generations, repeated records, unknown states or inexact revisions", () => {
  assert.throws(() => appendUsagePage(page, { ...page, rows: [], has_more: false, current_rate_version: "9007199254740994" }));
  assert.throws(() => appendUsagePage(page, page));
  assert.throws(() => appendUsagePage(page, { ...page, rows: [] }));
  for (const invalid of [{ state: 0 as UsageState }, { row_revision: "0" }, { record_id: "9223372036854775808" }]) {
    assert.throws(() => appendUsagePage(undefined, { ...page, rows: [{ ...invoice, ...invalid }] }));
  }
});

test("a header with no amount refreshes by rate and binds both quote generations", () => {
  const header = { ...invoice, amounts: [{ ...net, amount_column: "" }] };
  const [row] = usageRecords(profile, appendUsagePage(undefined, { ...page, rows: [header] }));
  const accepted = {
    original_currency: "USD", target_currency: "EUR", source_units: "1.20", target_units: "1",
    source_id: "custom", rate_date: "2026-11-30", conversion_basis_date: "2026-12-01",
    custom_rate_record_id: rateId, custom_rate_version: net.custom_rate_version,
    custom_rate_table_definition_id: "124", official_observation_id: null,
  };
  const change = {
    ...preview.conversions[0], amount_column: "", before: null, after: null,
    before_rate: accepted, after_rate: { ...accepted, custom_rate_version: version },
  };
  const review = { ...preview, conversions: [change] };
  assert.deepEqual(approvedRefresh(row, rateId, version, review)?.refreshRateColumns, ["Sale"]);
  assert.equal(approvedRefresh(row, rateId, version, { ...review, conversions: [{ ...change, after_rate: null }] }), null);
});
