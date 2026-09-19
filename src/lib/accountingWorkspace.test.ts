import assert from "node:assert/strict";
import test from "node:test";
import { loadAccountingPredecessors, accountingLocation, accountingPeriodEnd, accountingRangeLabel, accountingRecordScope, accountingTables, accountingView, accountContains, isBalanced, journalSources, profilePeriod, postingDateIssue, transferBlock } from "./accountingWorkspace.ts";
import { PERIOD_CLOSED, PERIOD_OPEN, PERIOD_YEAR, PERIOD_MONTH, PERIOD_PARTIAL, type AccountingPeriod } from "./accounting.ts";

const period = (id: string, profile: string, status: number, previous = "0"): AccountingPeriod => ({ id, profile_name: profile, status, previous_period_id: previous, period_type: PERIOD_YEAR, period_start: "2027-01-01", period_end: "2027-12-31", closed_at: "", closed_by_user_id: "" });

test("roles come from definitions and bindings, including the concrete posting-table shape", () => {
  assert.deepEqual(accountingTables({ tables: [
    { name: "Uc_Osnova", columns: [{ name: "C.Uctu", field_type: "account" }, { name: "APNV", field_type: "account_statement_class" }] },
    { name: "Uctovnictvo", columns: [{ name: "C.Dokladu", field_type: "text" }, { name: "C.Uctu", field_type: "link(ledger_accounts)" }], column_behaviors: { "C.Dokladu": { generated_from: "accounting" }, "C.Uctu": { generated_from: "accounting" } } },
    { name: "Renamed transfers", columns: [{ name: "Destination period", field_type: "accounting_transfer_target_period" }] },
    { name: "Wrong profile", profile_name: "other", columns: [{ name: "account", field_type: "ACCOUNT" }] },
    { name: "accounting", columns: [{ name: "note", field_type: "text" }] },
  ] }, "rok"), [
    { name: "Renamed transfers", profile: "rok", kind: "transfer", targetPeriodColumn: "Destination period" },
    { name: "Uc_Osnova", profile: "rok", kind: "catalog", accountColumn: "C.Uctu" },
    { name: "Uctovnictvo", profile: "rok", kind: "posting", accountColumn: "C.Uctu" },
  ]);
});

test("alternate public column names and camel-case metadata keep their roles", () => {
  assert.deepEqual(accountingTables({ tables: [{ name: "Entries & adjustments", profileName: "2027", columns: [{ name: "Account number", fieldType: "LINK(ledger_accounts)" }], columnBehaviors: { "Account number": { generatedFrom: "accounting" } } }] }, "2027"), [{ name: "Entries & adjustments", profile: "2027", kind: "posting", accountColumn: "Account number" }]);
  assert.deepEqual(accountingTables(null, "2027"), []);
});

test("a document preserves distinct source records across tables without rounding IDs", () => {
  assert.deepEqual(journalSources([
    { sourceTableName: "Posting A", sourceRecordId: "9007199254740993" },
    { sourceTableName: "Posting A", sourceRecordId: "9007199254740993" },
    { sourceTableName: "Posting B", sourceRecordId: "9007199254740993" },
    { sourceTableName: "Posting A", sourceRecordId: "9007199254740994" },
    { sourceTableName: "", sourceRecordId: "7" },
    { sourceTableName: "Generated", sourceRecordId: "0" },
    { sourceTableName: "Overflow", sourceRecordId: "9223372036854775808" },
  ]), [
    { table: "Posting A", id: "9007199254740993" },
    { table: "Posting B", id: "9007199254740993" },
    { table: "Posting A", id: "9007199254740994" },
  ]);
});

test("return navigation keeps accounting scope and filters without interpreting names as URL syntax", () => {
  const url = new URL(accountingLocation("Company & 2027", "9007199254740993", "journal", "221/A&B", true, "9007199254740994"), "https://local.invalid");
  assert.equal(url.pathname, "/accounting");
  assert.equal(url.searchParams.get("profile"), "Company & 2027");
  assert.equal(url.searchParams.get("period"), "9007199254740993");
  assert.equal(url.searchParams.get("account"), "221/A&B");
  assert.equal(url.searchParams.get("closing"), "1");
  assert.equal(url.searchParams.get("journal"), "9007199254740994");
  assert.equal(accountingView("unknown"), "balances");
  assert.equal(accountingView("opening"), "opening");
});

test("account drill-down follows hierarchy boundaries, not matching sibling prefixes", () => {
  assert.equal(accountContains("221", "221"), true);
  assert.equal(accountContains("221", "221/001"), true);
  assert.equal(accountContains("221", "2210"), false);
  assert.equal(accountContains("221/1", "221/10"), false);
});

test("transfer preparation resolves a predecessor in another profile and fails closed without it", () => {
  const source = period("10", "old profile", PERIOD_CLOSED);
  const target = period("20", "new profile", PERIOD_OPEN, source.id);
  assert.equal(transferBlock(target, source, false, true), null);
  assert.equal(transferBlock(target, undefined, false, true), "source-unavailable");
  assert.equal(transferBlock(target, { ...source, id: "11" }, false, true), "source-unavailable");
  assert.equal(transferBlock(target, { ...source, status: PERIOD_OPEN }, false, true), "source-open");
  assert.equal(transferBlock(target, source, true, true), "already-generated");
  assert.equal(transferBlock(target, source, false, false), "permission");
  assert.equal(transferBlock({ ...target, status: PERIOD_CLOSED }, source, false, true), "target-closed");
  assert.equal(transferBlock({ ...target, previous_period_id: "0" }, source, false, true), "no-predecessor");
});

test("readiness never rounds a small nonzero difference to zero", () => {
  assert.equal(isBalanced("-0.0000"), true);
  assert.equal(isBalanced("0.00000000000000000001"), false);
  assert.equal(isBalanced(""), false);
});

test("accounting record tabs keep different target periods separate from ordinary Records", () => {
  const context = { kind: "transfer" as const, returnProfile: "2027", periodId: "20", view: "opening" as const };
  assert.notEqual(accountingRecordScope(context), accountingRecordScope());
  assert.notEqual(accountingRecordScope(context), accountingRecordScope({ ...context, periodId: "21" }));
  assert.equal(accountingRecordScope(context), accountingRecordScope({ ...context, view: "periods" }));
});

test("a profile resolves one period without selecting a newest period or guessing a range", () => {
  const january = { ...period("1", "January books", PERIOD_OPEN), period_end: "2027-01-31" };
  assert.deepEqual(profilePeriod([]), { kind: "missing" });
  assert.deepEqual(profilePeriod([january]), { kind: "configured", period: january });
  assert.deepEqual(profilePeriod([january, period("2", "January books", PERIOD_CLOSED)]), { kind: "conflict" });
});

test("posting dates use the profile range independently of when work is entered", () => {
  const january = { ...period("1", "January", PERIOD_OPEN), period_start: "2001-01-01", period_end: "2001-01-31" };
  assert.equal(postingDateIssue("2001-01-01", january), null);
  assert.equal(postingDateIssue("2001-01-20", january), null);
  assert.equal(postingDateIssue("2001-01-31", january), null);
  assert.equal(postingDateIssue("2001-05-20", january), "outside");
  assert.equal(postingDateIssue("2000-12-31", january), "outside");
  assert.equal(postingDateIssue("", january), "required");
  assert.equal(postingDateIssue("2001-02-29", january), "invalid");
  assert.equal(postingDateIssue("20/01/2001", january), "invalid");
});

test("the accounting date is identified by its binding, leaving other document dates alone", () => {
  const tables = accountingTables({ tables: [{ name: "Any postings", columns: [
    { name: "Due date", field_type: "date" },
    { name: "My posting day", field_type: "date" },
    { name: "Document", field_type: "text" },
  ], column_behaviors: { "My posting day": { generated_from: "accounting" }, Document: { generated_from: "accounting" } } }] }, "January");
  assert.equal(tables[0].accountingDateColumn, "My posting day");
});

test("annual setup previews twelve months from the chosen start without assuming January", () => {
  assert.equal(accountingPeriodEnd(PERIOD_YEAR, "2026-01-01"), "2026-12-31");
  assert.equal(accountingPeriodEnd(PERIOD_YEAR, "2026-04-01"), "2027-03-31");
  assert.equal(accountingPeriodEnd(PERIOD_YEAR, "2023-03-01"), "2024-02-29");
  assert.equal(accountingPeriodEnd(PERIOD_MONTH, "2024-02-01"), "2024-02-29");
  assert.equal(accountingPeriodEnd(PERIOD_MONTH, "2026-12-01"), "2026-12-31");
  assert.equal(accountingPeriodEnd(PERIOD_PARTIAL, "2026-04-15", "2026-12-31"), "2026-12-31");
});

test("setup cannot display a valid preview or enable saving with impossible dates", () => {
  assert.equal(accountingPeriodEnd(PERIOD_YEAR, ""), null);
  assert.equal(accountingPeriodEnd(PERIOD_YEAR, "2026-13-01"), null);
  assert.equal(accountingPeriodEnd(PERIOD_YEAR, "2026-01-15"), null);
  assert.equal(accountingPeriodEnd(PERIOD_PARTIAL, "2026-02-30", "2026-12-31"), null);
  assert.equal(accountingPeriodEnd(PERIOD_PARTIAL, "2026-03-01", "2026-02-28"), null);
  assert.equal(accountingPeriodEnd(999, "2026-01-01"), null);
  assert.equal(accountingPeriodEnd(PERIOD_YEAR, "9999-04-01"), null);
});

test("the displayed accounting range preserves both years and calendar dates", () => {
  assert.equal(accountingRangeLabel("2026-04-01", "2027-03-31", "en-GB"), "1 Apr 2026 – 31 Mar 2027");
});


test("unrelated profiles without accounting cannot fail predecessor discovery", async () => {
  const calls: string[] = [];
  const previous = period("16", "rok_2016", PERIOD_CLOSED);
  const result = await loadAccountingPredecessors("rok_2017", ["rok_2017", "temp_ops_2026_09", "rok_2016"], async (profile) => {
    calls.push(profile);
    if (profile === "temp_ops_2026_09") throw new Error("Module accounting is not enabled");
    return { periods: [previous] };
  });
  assert.deepEqual(calls, ["temp_ops_2026_09", "rok_2016"]);
  assert.deepEqual(result.periods, [previous]);
  assert.deepEqual(result.unavailable, ["temp_ops_2026_09"]);
});

test("predecessor discovery preserves the current link when another profile is unavailable", async () => {
  const previous = period("16", "rok_2016", PERIOD_CLOSED);
  const result = await loadAccountingPredecessors("rok_2017", ["rok_2016"], async () => { throw new Error("Unavailable"); }, previous);
  assert.deepEqual(result.periods, [previous]);
  assert.deepEqual(result.unavailable, ["rok_2016"]);
  const empty = await loadAccountingPredecessors("rok_2017", ["rok_2017"], async () => { throw new Error("Must not query the selected profile"); });
  assert.deepEqual(empty, { periods: [], unavailable: [] });
});
