import assert from "node:assert/strict";
import test from "node:test";

import { emptyRecordPage } from "./emptyRecordPage.ts";

const settled = { routeActive: true, restored: true, pending: false, catalogShown: false };

test("the record page shows the table catalog once no tab is open or opening", () => {
  assert.equal(emptyRecordPage(settled), "catalog");
});

test("the catalog does not flash while the remembered table opens", () => {
  assert.equal(emptyRecordPage({ ...settled, restored: false }), "waiting");
  assert.equal(emptyRecordPage({ ...settled, pending: true }), "waiting");
});

test("the catalog stays on screen while the table chosen in it opens", () => {
  assert.equal(emptyRecordPage({ ...settled, pending: true, catalogShown: true }), "catalog");
});

test("a record page hidden behind another page does not keep the catalog running", () => {
  assert.equal(emptyRecordPage({ ...settled, routeActive: false }), "waiting");
  assert.equal(emptyRecordPage({ ...settled, routeActive: false, catalogShown: true }), "waiting");
});
