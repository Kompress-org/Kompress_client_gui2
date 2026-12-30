import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { ResolvedLink } from "../lib/linkVersions.ts";
import { savedChildPreview } from "./historyPreview.ts";

const { sourceRecordLink, sourceRecordPath } = loadSource("records/history/sourceRecord") as typeof import("./sourceRecord.ts");
const id = "9007199254740993";
const version = "9007199254740995";
const saved = { version, data: { price: "150" }, row_display_values: [] };
const link: ResolvedLink = { id, status: 1, saved, newer: { ...saved, version: "9007199254740997", data: { price: "300" } } };
const product = { profile: "books", table: "Products", id, version };
const source = { profile_name: "shared", table_name: "Products", record_id: id, row_version: version };

test("a link to a superseded or deleted product always opens the saved version", () => {
  for (const status of [0, 1, 3, "CURRENT", "SUPERSEDED", "DELETED"]) {
    assert.deepEqual(sourceRecordLink("books", product.table, id, { ...link, status }, []),
      { status: "saved", target: product, issueSources: [] });
  }
});

test("shared rows use their recorded profile and distinguish a different issue version", () => {
  const other = { ...source, row_version: "2" };
  const target = { ...product, profile: "shared" };
  assert.deepEqual(sourceRecordLink("books", "products", id, link, [source, other]),
    { status: "saved", target, issueSources: [] });
  assert.deepEqual(sourceRecordLink("books", "products", id, link, [other, other]),
    { status: "saved", target, issueSources: [other] });
  assert.deepEqual(sourceRecordLink("books", "products", id, link, [source, { ...other, profile_name: "books" }]),
    { status: "unavailable" });
});

test("issued copies remain reachable through their recorded path without a source row version", () => {
  const invoice = { profile_name: "books", table_name: "Invoices", record_id: "9", row_version: "1" };
  const copy = { ...source, row_version: null, via: {
    origin_index: 0, position_version: version, links: [{ column_id: "7", column_name: "Item" }],
  } };
  assert.deepEqual(sourceRecordLink("books", product.table, id, link, [invoice, copy]), {
    status: "saved", target: { ...product, profile: "shared" }, issueSources: [copy],
  });
  assert.deepEqual(sourceRecordLink("books", product.table, id, link, [copy]), { status: "unavailable" });
});

test("missing, restricted or mismatched links cannot silently open a live row", () => {
  const unavailable = { status: "unavailable" };
  for (const candidate of [undefined, { ...link, id: "1" }, { ...link, saved: null }, { ...link, status: 2 },
    { ...link, saved: { ...saved, version: 0 } }, { ...link, saved: { ...saved, version: Number(version) } }]) {
    assert.deepEqual(sourceRecordLink("books", "Products", id, candidate, [source]), unavailable);
  }
  assert.deepEqual(sourceRecordLink("books", "Products", id, { ...link, status: 4 }, [source]), { status: "restricted" });
  assert.deepEqual(sourceRecordLink("books", undefined, id, link, [source]), unavailable);
  assert.deepEqual(sourceRecordLink("books", "Products", id, link, [{ ...source, row_version: null }]), unavailable);
  assert.equal(sourceRecordLink("books", undefined, "plain field", undefined, []), null);
  assert.equal(sourceRecordLink("books", "Products", "", undefined, []), null);
});

test("a saved invoice opens only its recorded children and rejects mismatched responses", () => {
  const invoice = { profile: "books", table: "Invoices", id: "27", version: "3" };
  const response = { row: { data: { id: invoice.id }, row_version: invoice.version, owned_children: { groups: [
    { table_name: "Lines", link_column: "invoice", rows: [{ id, version }] },
  ] } } };
  const child = savedChildPreview(response, invoice)?.ownedChildren?.[0].rows[0];
  assert.deepEqual(child, { id, version });
  assert.equal(savedChildPreview(response, { ...invoice, version: "4" }), null);
  assert.equal(savedChildPreview(response, { ...invoice, id: "28" }), null);
});

test("following a parent link returns to the same snapshot while other versions stay distinct", () => {
  const invoice = { profile: "books", table: "Invoices", id: "27", version: "3" };
  const path = [invoice, { ...invoice, table: "Lines" }, product];
  assert.deepEqual(sourceRecordPath(path, { ...invoice, table: "invoices" }), [invoice]);
  for (const next of [{ ...invoice, version: "4" }, { ...invoice, profile: "other" }, { ...invoice, id: "28" }]) {
    assert.deepEqual(sourceRecordPath(path, next), [...path, next]);
  }
});

test("two uses of the same version keep separate movement contexts", () => {
  const via = { ...product, table: "Lines", id: "1", path: [], sourcePathIds: ["9"] };
  const first = { ...product, via };
  const second = { ...product, via: { ...via, id: "2" } };
  assert.deepEqual(sourceRecordPath([first], second), [first, second]);
  assert.deepEqual(sourceRecordPath([first, second], first), [first]);
});
