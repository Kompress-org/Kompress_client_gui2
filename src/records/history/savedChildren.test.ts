import assert from "node:assert/strict";
import test from "node:test";
import { normalizeHistoryPreview, savedChildCount, savedChildGroups, savedChildPreview } from "./historyPreview.ts";

const reference = { table: "Order items", column: "Parent order" };
const group = { table_name: reference.table, link_column: reference.column, rows: [] };

test("missing membership stays unknown, independently of empty groups and business data", () => {
  const data = { owned_children: "ordinary column", count: "42" };
  for (const response of [{ data }, { data, owned_children: null }, { data, owned_children: {} }]) {
    const preview = normalizeHistoryPreview(response);
    assert.equal(preview?.ownedChildren, null);
    assert.deepEqual(preview?.fields[0], { name: "owned_children", value: "ordinary column" });
  }
  assert.equal(savedChildCount(null, reference), undefined);
  const empty = savedChildGroups({ data, owned_children: { groups: [] } });
  assert.deepEqual(empty, []);
  assert.equal(savedChildCount(empty, reference), undefined);
  const saved = savedChildGroups({ data, owned_children: { groups: [group] } });
  assert.equal(savedChildCount(saved, reference), 0);
});

test("saved counts match both public aliases and pins keep full i64 precision", () => {
  const pin = { id: "9223372036854775807", version: "9007199254740993" };
  const owned_children = { groups: [
    { ...group, link_column: "Other", rows: [] },
    { ...group, rows: [pin, { id: "2", version: "9" }] },
  ] };
  const preview = normalizeHistoryPreview({ row: { data: { id: "1" }, owned_children } });
  assert.deepEqual(preview?.fields, []);
  const groups = preview?.ownedChildren ?? null;
  assert.equal(savedChildCount(groups, reference), 2);
  assert.equal(savedChildCount(groups, { ...reference, column: "Other" }), 0);
  assert.equal(savedChildCount(groups, { ...reference, table: "Notes" }), undefined);
  assert.deepEqual(groups?.[1].rows, [pin, { id: "2", version: "9" }]);
});

test("unreadable pins keep their place without ever becoming live row targets", () => {
  const rows = [
    { id: "7" }, { id: "7", version: "0" }, { id: "7", version: "1.5" },
    { id: "9223372036854775808", version: "1" }, { id: Number.MAX_SAFE_INTEGER + 1, version: 1 },
    { id: "8", version: "3" },
  ];
  const groups = savedChildGroups({ owned_children: { groups: [{ ...group, rows }] } });
  assert.deepEqual(groups?.[0].rows, [null, null, null, null, null, rows[5]]);
  assert.equal(savedChildGroups({ owned_children: { groups: [{ ...group, rows: null }] } }), null);
});

test("a child must match its pin and exposes only its own next level", () => {
  const pin = { id: "9223372036854775807", version: "9007199254740993" };
  const child = { data: { id: pin.id, name: "Saved" }, row_version: pin.version };
  assert.equal(savedChildPreview(null, pin), null);
  assert.equal(savedChildPreview({ ...child, row_version: "9007199254740992" }, pin), null);
  assert.equal(savedChildPreview({ ...child, data: { id: "1" } }, pin), null);
  assert.equal(savedChildPreview(child, pin)?.ownedChildren, null);
  const rows = [{ id: "10", version: "5" }];
  const preview = savedChildPreview({ ...child, owned_children: { groups: [{ ...group, rows }] } }, pin);
  assert.deepEqual(preview?.fields, [{ name: "name", value: "Saved" }]);
  assert.deepEqual(preview?.ownedChildren, [{ ...reference, rows }]);
});

test("a removed owner column leaves its saved rows accessible without matching a new column", () => {
  const pin = { id: "7", version: "2" };
  const groups = savedChildGroups({ owned_children: { groups: [{ ...group, link_column: "", rows: [pin] }] } });
  assert.deepEqual(groups?.[0].rows, [pin]);
  assert.equal(savedChildCount(groups, reference), undefined);
});
