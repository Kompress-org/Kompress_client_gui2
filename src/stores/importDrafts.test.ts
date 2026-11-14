import assert from "node:assert/strict";
import test from "node:test";
import { useImportDrafts } from "./importDrafts.ts";

test("returning to an import retains the file, target, mapping, options and preview", () => {
  const scope = JSON.stringify(["server", "returning-user"]);
  const store = useImportDrafts.getState();
  store.setField(scope, "profile", "rok_2017_prod3");
  store.setField(scope, "table", "Uctovnictvo");
  store.setField(scope, "csvData", "Datum,MD\n31-12-17,10.50");
  store.setField(scope, "fileName", "2017.csv");
  store.setField(scope, "dateFormat", "dd-mm-yy");
  store.setField(scope, "mapping", { "id:2": 1, "id:3": 2 });
  store.setField(scope, "defaults", { "id:5": "311001" });
  store.setField(scope, "linkMatches", { "id:5": { kind: "key" } });
  store.setField(scope, "rowOrder", { kind: "reversed" });
  store.setField(scope, "inspection", {
    sources: [{ position: 1, name: "Datum", example: "31-12-17" }], destinations: [], sourceRows: 1,
  });
  store.setField(scope, "preview", {
    columns: ["Datum"], rows: [["2017-12-31"]], csvRows: [2], sourceRows: 1,
    hiddenRows: 0, rowsBeforeHidden: 1, ignoredPositions: [], emptyColumns: [], missingRequired: [],
    csv: "Datum\n2017-12-31", existingRows: 0,
  });
  store.setField(scope, "selectedSources", new Set([1]));
  store.setField(scope, "expandedDestinations", { "id:5": true });
  store.setField(scope, "csvOpen", true);

  const returned = useImportDrafts.getState().drafts[scope];
  assert.equal(returned.profile, "rok_2017_prod3");
  assert.equal(returned.table, "Uctovnictvo");
  assert.equal(returned.fileName, "2017.csv");
  assert.equal(returned.csvData, "Datum,MD\n31-12-17,10.50");
  assert.equal(returned.dateFormat, "dd-mm-yy");
  assert.deepEqual(returned.mapping, { "id:2": 1, "id:3": 2 });
  assert.deepEqual(returned.defaults, { "id:5": "311001" });
  assert.deepEqual(returned.linkMatches, { "id:5": { kind: "key" } });
  assert.deepEqual(returned.rowOrder, { kind: "reversed" });
  assert.equal(returned.inspection?.sourceRows, 1);
  assert.deepEqual(returned.preview?.rows, [["2017-12-31"]]);
  assert.deepEqual(returned.selectedSources, new Set([1]));
  assert.deepEqual(returned.expandedDestinations, { "id:5": true });
  assert.equal(returned.csvOpen, true);
});

test("updates after returning use the latest mapping and preserve the rest of the import", () => {
  const scope = JSON.stringify(["server", "editing-user"]);
  const firstVisit = useImportDrafts.getState().setField;
  firstVisit(scope, "csvData", "keep this file");
  firstVisit(scope, "mapping", { debit: 1 });
  const returnVisit = useImportDrafts.getState().setField;
  returnVisit(scope, "mapping", (mapping) => ({ ...mapping, credit: 2 }));
  firstVisit(scope, "mapping", (mapping) => ({ ...mapping, account: 3 }));

  const returned = useImportDrafts.getState().drafts[scope];
  assert.equal(returned.csvData, "keep this file");
  assert.deepEqual(returned.mapping, { debit: 1, credit: 2, account: 3 });
});

test("import setups are separate for each server and user", () => {
  const store = useImportDrafts.getState();
  const first = JSON.stringify(["server-a", "user-a"]);
  const otherUser = JSON.stringify(["server-a", "user-b"]);
  const otherServer = JSON.stringify(["server-b", "user-a"]);
  store.setField(first, "csvData", "first file");
  store.setField(otherUser, "csvData", "other user's file");
  store.setField(otherServer, "csvData", "other server's file");
  store.setField(first, "csvData", "");

  const drafts = useImportDrafts.getState().drafts;
  assert.equal(drafts[first].csvData, "");
  assert.equal(drafts[otherUser].csvData, "other user's file");
  assert.equal(drafts[otherServer].csvData, "other server's file");
});
