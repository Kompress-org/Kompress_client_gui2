import assert from "node:assert/strict";
import test from "node:test";
import { compareMembers, deferredRow, matchMember, memberTitle, tableTitle, participantSelection, versionActions, versionTitle, type VersionMember } from "./versionGraph.ts";

function row(values: Partial<VersionMember>): VersionMember {
  return {
    tableId: "9223372036854775807", table: "Products", id: "9223372036854775806",
    revision: "5", capturedAt: "2026-01-01T10:00:00Z", baseline: false, label: [],
    fields: [], metadata: {}, relations: [], movements: [], postings: [], overrides: [], calculations: [],
    ...values,
  };
}

test("saved row titles identify their own table version and keep accepted copies distinct", () => {
  const customers = { table: "Customers", tableId: "7", number: "1", tableVersionId: "9007199254740992", rowCount: "3" };
  const newer = { ...customers, tableVersionId: "9007199254740993", number: "2" };
  const peter = row({ ...customers, id: "2" });
  assert.equal(tableTitle(customers), "Customers · V1");
  assert.equal(memberTitle(peter, [newer, customers]), "Customers · V1 #2");
  assert.equal(memberTitle({ ...peter, tableVersionId: newer.tableVersionId }, [newer]), "Customers · V2 #2");
  assert.equal(memberTitle({ ...peter, baseline: true }, [customers]), "Customers #2");
  assert.equal(memberTitle(peter, [newer]), "Customers #2");
});

test("deferred links reopen distinct held copies from the original frozen address", () => {
  const root = row({ tableVersionId: "9007199254740993", id: "101" });
  const held = row({ baseline: true, deferred: true, relationPath: [1], tableVersionId: "9007199254740994", id: "2" });
  const first = deferredRow(held, root);
  assert.deepEqual(first, { tableVersionId: root.tableVersionId, rowId: "101", relationPath: [1] });
  const nested = { ...held, relationPath: [1, 0] };
  assert.deepEqual(deferredRow(nested, held, first), { ...first, relationPath: [1, 0] });
  assert.equal(deferredRow(nested, held), undefined);
  assert.equal(deferredRow({ ...held, relationPath: [] }, root), undefined);
  assert.equal(matchMember({ ...held, deferred: false }, [held]), undefined);
});

test("a captured LOOKUP is never compared with the accepted copy of the same product", () => {
  const live = row({});
  const copy = row({ baseline: true });
  assert.equal(matchMember(live, [copy]), undefined);
  assert.equal(matchMember(copy, [live, copy]), 1);
  assert.equal(matchMember(live, [row({ tableId: "9223372036854775806" })]), undefined);
  assert.equal(matchMember(live, [row({ revision: "10", table: "Renamed" })]), 0);
});

test("separately refreshed references follow their own links and ambiguous matches stay unpaired", () => {
  const copy = row({ baseline: true });
  const first = row({ baseline: true, revision: "6" });
  const second = row({ baseline: true, revision: "7" });
  const parent = row({
    tableId: "1",
    relations: [
      { key: "9", column: "Primary", index: 2, incoming: false, baseline: true, capturedAt: null },
      { key: "10", column: "Other", index: 1, incoming: false, baseline: true, capturedAt: null },
    ],
  });
  const members = [parent, first, second];
  assert.equal(matchMember(copy, members), undefined);
  assert.equal(matchMember(first, members), 1);
  assert.equal(matchMember(copy, members, parent, { ...parent.relations[0], index: 10 }), 2);
});

test("a renamed reference keeps its counterpart but a reused column name does not", () => {
  const edge = { key: "9007199254740993", column: "Card", index: 1, incoming: false, baseline: true, capturedAt: null };
  const parent = row({ tableId: "1", relations: [edge] });
  const child = row({ baseline: true });
  const members = [parent, child];
  assert.equal(matchMember(child, members, parent, { ...edge, column: "Stock card" }), 1);
  assert.equal(matchMember(child, members, parent, { ...edge, key: "9007199254740992" }), undefined);
  assert.equal(matchMember(child, members, parent, { ...edge, baseline: false }), undefined);
  assert.equal(matchMember(child, members, undefined, edge), undefined);
});

test("comparison exposes a different formula or manual override even when the displayed value is unchanged", () => {
  const before = row({
    fields: [{ key: "7", name: "Total", fieldType: "decimal", value: { Decimal: "3.00" } }],
    calculations: [{ key: "7", column: "Total", formula: "(+ 1 2)", inputs: [] }],
  });
  const after = row({ ...before, calculations: [{ ...before.calculations[0], formula: "(+ 2 1)" }] });
  assert.equal(compareMembers(before, after)[0].changed, true);
  after.calculations = before.calculations;
  assert.equal(compareMembers(before, after)[0].changed, false);
  after.overrides = [{ column: "Total", source: 1, expected: "4.00", actual: "3.00", at: "", by: null }];
  assert.equal(compareMembers(before, after)[0].changed, true);
});

test("version comparison retains both the option code and its display label", () => {
  const field = { key: "9", name: "State", fieldType: "text" as const, label: "Approved", value: { Text: "k" } };
  const old = row({ fields: [field] });
  const renamed = row({ fields: [{ ...field, label: "Accepted" }] });
  const recoded = row({ fields: [{ ...field, value: { Text: "y" } }] });
  assert.equal(compareMembers(old, renamed)[0].changed, true);
  assert.equal(compareMembers(old, recoded)[0].changed, true);
});

test("version comparison keeps currencies, rounding and removed field identities separate", () => {
  const before = row({
    fields: [
      { key: "9", name: "Total", value: { Empty: {} }, fieldType: "money" },
      { key: "10", name: "Net", value: { Empty: {} }, fieldType: "money" },
    ],
    metadata: { "9": { currency: "EUR", rounding: 0 }, "10": { currency: "EUR", rounding: 0 } },
  });
  const after = row({
    fields: [...before.fields],
    metadata: { "9": { currency: "EUR", rounding: 1 }, "10": { currency: "USD", rounding: 0 } },
  });
  assert.deepEqual(compareMembers(before, after).map((field) => field.changed), [true, true]);
  after.fields[0] = { ...before.fields[0], key: "11" };
  assert.deepEqual(compareMembers(before, after).map((field) => field.key), ["9", "10", "11"]);
  assert.ok(compareMembers(undefined, after).every((field) => field.changed));
});

test("comparison opens on the participant and never guesses between different held copies", () => {
  const first = { index: 1, members: [row({ tableId: "7" }), row({})] };
  const second = { index: 2, members: [row({ tableId: "8" }), row({ baseline: true }), row({ revision: "6" })] };
  assert.deepEqual(participantSelection(first, second), [1, 2]);
  const held = { index: 0, members: [row({ baseline: true, revision: "7" })] };
  assert.deepEqual(participantSelection(first, held), [1, undefined]);
  const ambiguous = { index: 0, members: [row({ baseline: true }), row({ baseline: true, revision: "6" })] };
  assert.deepEqual(participantSelection(held, ambiguous), [0, undefined]);
  assert.deepEqual(participantSelection(ambiguous, held), [0, undefined]);
});

test("participant history distinguishes the first snapshots of two orders", () => {
  const first = { snapshotId: "9223372036854775807", rootTable: "Orders", rootId: "42", number: "1",
    name: "Approved", actor: "User", createdAt: "2026-01-01T10:00:00Z" };
  const second = { ...first, snapshotId: "9223372036854775806", rootId: "43" };
  assert.equal(versionTitle(first), "Orders #42 · #1 · Approved");
  assert.notEqual(versionTitle(first), versionTitle(second));
});

test("version actions default off and custom buttons are independent of free naming", () => {
  const off = { manual: false, buttons: [] };
  const custom = { manual: false, buttons: ["Approved", "Delivered"] };
  const both = { ...custom, manual: true };
  assert.deepEqual(versionActions(undefined, "1", "reviewed"), off);
  assert.deepEqual(versionActions({ ...off, versions: [] }, "1", "reviewed"), off);
  assert.deepEqual(versionActions({ ...custom, versions: [] }, "1", "reviewed"), custom);
  assert.deepEqual(versionActions({ ...both, versions: [] }, "1", "reviewed"), both);
  assert.deepEqual(versionActions({ ...both, versions: [] }, "1", undefined), off);
  assert.deepEqual(versionActions({ ...both, versions: [] }, "0", "reviewed"), off);
  assert.deepEqual(versionActions({ ...both, versions: [] }, undefined, "reviewed"), off);
});
