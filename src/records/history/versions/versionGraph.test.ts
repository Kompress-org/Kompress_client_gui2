import assert from "node:assert/strict";
import test from "node:test";
import { compareMembers, matchMember, versionActions, type VersionMember } from "./versionGraph.ts";

function row(values: Partial<VersionMember>): VersionMember {
  return {
    tableId: "9223372036854775807", table: "Products", id: "9223372036854775806",
    includeMovements: true, revision: "5", capturedAt: "2026-01-01T10:00:00Z", baseline: false, label: [],
    fields: [], metadata: {}, relations: [], movements: [], postings: [], overrides: [], calculations: [],
    ...values,
  };
}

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
      { column: "Primary", index: 2, incoming: false, baseline: true, capturedAt: null },
      { column: "Other", index: 1, incoming: false, baseline: true, capturedAt: null },
    ],
  });
  const members = [parent, first, second];
  assert.equal(matchMember(copy, members), undefined);
  assert.equal(matchMember(first, members), 1);
  assert.equal(matchMember(copy, members, parent, { ...parent.relations[0], index: 10 }), 2);
});

test("version comparison keeps currencies, rounding and removed field identities separate", () => {
  const before = row({
    fields: [
      { key: "9", name: "Total", currentName: null, value: { Empty: {} }, fieldType: "money", unavailable: false },
      { key: "10", name: "Net", currentName: null, value: { Empty: {} }, fieldType: "money", unavailable: false },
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

test("version actions default off and custom buttons are independent of free naming", () => {
  const off = { manual: false, buttons: [] };
  const custom = { manual: false, buttons: ["Approved", "Delivered"] };
  const both = { ...custom, manual: true };
  assert.deepEqual(versionActions(undefined, "1"), off);
  assert.deepEqual(versionActions({ ...off, versions: [] }, "1"), off);
  assert.deepEqual(versionActions({ ...custom, versions: [] }, "1"), custom);
  assert.deepEqual(versionActions({ ...both, versions: [] }, "1"), both);
  assert.deepEqual(versionActions({ ...both, versions: [] }, "0"), off);
  assert.deepEqual(versionActions({ ...both, versions: [] }, undefined), off);
});
