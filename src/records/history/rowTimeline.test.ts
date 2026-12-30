import assert from "node:assert/strict";
import test from "node:test";
import { compareFields, fieldsAtPosition, linkSourcePath, referencedRow, samePosition, type TimelineField } from "./timelineFields.ts";

const stock: TimelineField = {
  key: "9223372036854775807", name: "Qty", currentName: "Stock",
  fieldType: "integer", value: { Integer: "115" }, unavailable: false,
};

test("a retained reference renders its own named cells without an archived target", () => {
  const row = referencedRow({ [stock.key]: { name: "Qty", fieldType: "integer", value: { Integer: "0" } } });
  assert.deepEqual(row.fields, [{ ...stock, currentName: "Qty", value: { Integer: "0" } }]);
  assert.deepEqual(row.versions, []);
  assert.equal(row.currentVersion, "0");
});

test("a reference uses the captured ledger balance without changing the saved record", () => {
  const removed = { ...stock, key: "2", currentName: null, name: "Stock" };
  const added = { ...stock, key: "3", unavailable: true };
  const fields = fieldsAtPosition([stock, removed, added], { [stock.key]: { name: "Stock", fieldType: "integer", value: { Integer: "0" } } });
  assert.equal(fields[0].name, "Qty");
  assert.deepEqual(fields[0].value, { Integer: "0" });
  assert.deepEqual(stock.value, { Integer: "115" });
  assert.equal(fields[1], removed);
  assert.equal(fields[2], added);
});

test("comparison aligns renamed fields by stable id and separates a reused name", () => {
  const [renamed, added] = compareFields([stock], [{ ...stock, name: "Stock" }, { ...stock, key: "2" }]);
  assert.equal(renamed.first?.name, "Qty");
  assert.equal(renamed.second?.name, "Stock");
  assert.equal(renamed.changed, true);
  assert.equal(added.first, undefined);
  assert.equal(added.second?.name, "Qty");
});

test("an absent column is distinct from a saved null", () => {
  const empty = { ...stock, value: { Empty: {} } };
  assert.equal(compareFields([empty], [{ ...empty, unavailable: true }])[0].changed, true);
  assert.equal(compareFields([empty], [empty])[0].changed, false);
});

test("a saved reference replaces the whole money value by stable ID across renames", () => {
  const usd = { Money: { amount: "150.00", currency: "USD" } };
  const eur = { Money: { amount: "150.00", currency: "EUR" } };
  const price: TimelineField = { ...stock, fieldType: "money", name: "Original", currentName: "Price", value: usd };
  const reused = { ...price, key: "9", name: "Price" };
  const pinned = fieldsAtPosition([price, reused], { [price.key]: { fieldType: "money", value: eur } });
  assert.deepEqual(pinned[0].value, eur);
  assert.deepEqual(pinned[1].value, usd);
  assert.equal(compareFields([price], pinned)[0].changed, true);
  assert.equal(compareFields([price], [{ ...price, value: structuredClone(usd) }])[0].changed, false);
});

test("saved NULL, empty text, missing pins and large integers remain distinct", () => {
  const original: TimelineField = { ...stock, fieldType: "text", value: { Text: "new" } };
  const cleared = fieldsAtPosition([original], { [stock.key]: { fieldType: "text", value: { Empty: {} } } });
  const blank = fieldsAtPosition([original], { [stock.key]: { fieldType: "text", value: { Text: "" } } });
  assert.equal(compareFields(cleared, blank)[0].changed, true);
  assert.equal(fieldsAtPosition([original], {})[0], original);
  const large = { Integer: "9223372036854775807" };
  assert.deepEqual(fieldsAtPosition([stock], { [stock.key]: { fieldType: "big_integer", value: large } })[0].value, large);
});

test("a saved reference carries its own temporal kind and never changes the original field", () => {
  const local: TimelineField = { ...stock, fieldType: "raw_datetime", value: { Temporal: "2026-10-25T02:30:00" } };
  const saved = { Temporal: "2026-10-25T01:30:00Z" };
  const [field] = fieldsAtPosition([local], { [local.key]: { fieldType: "instant", value: saved } });
  assert.equal(field.fieldType, "instant");
  assert.deepEqual(field.value, saved);
  assert.equal(local.fieldType, "raw_datetime");
});

test("document sources retain their original reference path across nested links", () => {
  const invoice = { profile: "books", table: "Invoice", id: "5", version: "3" };
  const first = linkSourcePath(invoice, "Product");
  const product = { profile: "global", table: "Products", id: "9", version: "1", via: first };
  const next = linkSourcePath(product, "Supplier");
  assert.deepEqual(next, { ...invoice, path: ["Product", "Supplier"] });
  assert.deepEqual(first, { ...invoice, path: ["Product"] });
  const child = { ...invoice, table: "Items", id: "6" };
  assert.deepEqual(linkSourcePath(child, "Product"), { ...child, path: ["Product"] });
});

test("a document version never accepts the movement of a different source record", () => {
  const expected = { table: "Products", id: "9223372036854775807", version: "9223372036854775806" };
  assert.ok(samePosition(expected, { ...expected, table: "products" }));
  assert.ok(!samePosition(expected, null));
  assert.ok(!samePosition(expected, { ...expected, version: "9223372036854775807" }));
  assert.ok(!samePosition(expected, { ...expected, table: "Other" }));
  assert.ok(!samePosition(expected, { ...expected, id: "9223372036854775806" }));
});
