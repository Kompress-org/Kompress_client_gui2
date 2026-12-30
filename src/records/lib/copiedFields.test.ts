import { copiedSource } from "../history/versions/sources.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { canApplyCopiedFields, chooseCopiedField, type CopiedField, type CopiedPreview } from "./copiedFields.ts";

const price: CopiedField = {
  column: "price", field_type: "decimal", source_table: "products", source_id: "9223372036854775807",
  source_version: "1", latest_version: "2", source_entry_id: null, latest_entry_id: null,
  copied: { Decimal: "150" }, manual: { Decimal: "130" }, latest: { Decimal: "200" }, after: { Decimal: "130" },
};
const stock: CopiedField = {
  ...price, column: "stock", manual: null, source_version: "2", latest_version: "2",
  source_entry_id: "9223372036854775806", latest_entry_id: "9223372036854775807",
};

test("a refresh selects just the requested column even with the same product and revision", () => {
  const selected = chooseCopiedField([], stock, "refresh");
  assert.deepEqual(selected, [{ column: "stock", action: "refresh" }]);
  assert.deepEqual(chooseCopiedField(selected, price, "keep"), selected);
  assert.deepEqual(chooseCopiedField(selected, stock, "keep"), []);
  assert.deepEqual(chooseCopiedField([], stock, "reset_override"), []);
});

test("manual copy choices replace one another without losing other selected fields", () => {
  const selected = chooseCopiedField([], stock, "refresh");
  const keepOverride = chooseCopiedField(selected, price, "refresh");
  assert.deepEqual(keepOverride, [...selected, { column: "price", action: "refresh" }]);
  const reset = chooseCopiedField(keepOverride, price, "reset_override");
  assert.deepEqual(reset, [...selected, { column: "price", action: "reset_override" }]);
  const replace = chooseCopiedField(reset, price, "refresh_replace_override");
  assert.deepEqual(replace, [...selected, { column: "price", action: "refresh_replace_override" }]);
  assert.deepEqual(chooseCopiedField(replace, price, "keep"), selected);
});

test("a manual empty copy can be refreshed or explicitly reset", () => {
  const cleared: CopiedField = { ...price, manual: { Empty: {} }, after: { Empty: {} } };
  const review: CopiedPreview = { preview_token: "review", fields: [cleared], changes: [], ledgers: [] };
  for (const action of ["refresh", "reset_override", "refresh_replace_override"] as const) {
    const selected = chooseCopiedField([], cleared, action);
    assert.deepEqual(selected, [{ column: price.column, action }]);
    assert.ok(canApplyCopiedFields(review, selected));
  }
});

test("a review requires a token, a matching selection and no blocked ledger change", () => {
  const selected = chooseCopiedField([], price, "reset_override");
  const review: CopiedPreview = { preview_token: "review", fields: [price], changes: [], ledgers: [] };
  assert.equal(canApplyCopiedFields(review, selected), true);
  assert.equal(canApplyCopiedFields({ ...review, preview_token: "" }, selected), false);
  assert.equal(canApplyCopiedFields(review, []), false);
  assert.equal(canApplyCopiedFields({ ...review, fields: [stock] }, selected), false);
  assert.equal(canApplyCopiedFields({ ...review, fields: [{ ...price, manual: null }] }, selected), false);
  assert.equal(canApplyCopiedFields({ ...review,
    ledgers: [{ table_name: "products", id: stock.source_id, changes: [], blocked_columns: ["stock"] }],
  }, selected), false);
});

test("copied field navigation uses its own stored value without a live lookup", () => {
  const source = copiedSource(price)!;
  assert.equal(source.id, price.source_id);
  assert.equal(source.revision, price.source_version);
  assert.deepEqual(source.fields[0].value, price.copied);
  assert.equal(copiedSource({ ...stock, source_entry_id: "9223372036854775808" }), undefined);
  assert.equal(copiedSource({ ...price, copied: null }), undefined);
});
