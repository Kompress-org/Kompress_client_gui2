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
    contract: { tableId: "9007199254740993", importRevision: "4" },
    sources: [{ position: 1, name: "Datum", example: "31-12-17" }], destinations: [], sourceRows: 1,
  });
  store.setField(scope, "preview", {
    columns: ["Datum"], rows: [["2017-12-31"]], csvRows: [2], sourceRows: 1,
    hiddenRows: 0, rowsBeforeHidden: 1, ignoredPositions: [], emptyColumns: [], missingRequired: [], dates: [],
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
  assert.deepEqual(returned.inspection?.contract, { tableId: "9007199254740993", importRevision: "4" });
  assert.deepEqual(returned.preview?.rows, [["2017-12-31"]]);
  assert.deepEqual(returned.selectedSources, new Set([1]));
  assert.deepEqual(returned.expandedDestinations, { "id:5": true });
  assert.equal(returned.csvOpen, true);
});

test("functional updates build on the stored value and keep the other fields", () => {
  const scope = JSON.stringify(["server", "editing-user"]);
  const { setField } = useImportDrafts.getState();
  setField(scope, "csvData", "keep this file");
  setField(scope, "mapping", { debit: 1 });
  setField(scope, "mapping", (mapping) => ({ ...mapping, credit: 2 }));
  setField(scope, "mapping", (mapping) => ({ ...mapping, account: 3 }));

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

test("what was prepared in one profile waits there while another one is selected", () => {
  const { setField, takeFile } = useImportDrafts.getState();
  const [year2025, year2026] = ["2025", "2026"].map(profile => JSON.stringify(["server", "switching-user", profile]));
  setField(year2025, "table", "Bills");
  setField(year2025, "csvData", "Date,Amount");
  setField(year2025, "mapping", { amount: 2 });
  takeFile(year2025, year2026);
  setField(year2026, "table", "Orders");

  const { drafts } = useImportDrafts.getState();
  assert.deepEqual([drafts[year2025].table, drafts[year2025].csvData, drafts[year2025].mapping], ["Bills", "Date,Amount", { amount: 2 }]);
  assert.deepEqual([drafts[year2026].csvData, drafts[year2026].mapping], ["", {}]);
});

test("a file chosen before any table goes along to the next profile, but never over another file", () => {
  const { setField, takeFile } = useImportDrafts.getState();
  const [first, second, third] = ["2025", "2026", "2027"].map(profile => JSON.stringify(["server", "early-user", profile]));
  setField(first, "csvData", "Date,Amount");
  setField(first, "fileName", "bank.csv");
  setField(third, "csvData", "other file");
  takeFile(first, second);
  takeFile(first, third);
  const { drafts } = useImportDrafts.getState();
  assert.deepEqual([drafts[second].csvData, drafts[second].fileName], ["Date,Amount", "bank.csv"]);
  assert.equal(drafts[third].csvData, "other file");
});

test("a finished import clears only the draft it was started from and keeps its table", () => {
  const { setField, clearFile } = useImportDrafts.getState();
  const [started, shown] = ["2025", "2026"].map(profile => JSON.stringify(["server", "finishing-user", profile]));
  for (const scope of [started, shown]) {
    setField(scope, "table", "Bills");
    setField(scope, "csvData", "Date,Amount");
    setField(scope, "mapping", { amount: 2 });
  }
  clearFile(started);
  clearFile("");
  const { drafts } = useImportDrafts.getState();
  assert.deepEqual([drafts[started].table, drafts[started].csvData, drafts[started].mapping], ["Bills", "", {}]);
  assert.deepEqual([drafts[shown].csvData, drafts[shown].mapping], ["Date,Amount", { amount: 2 }]);
});

test("a table that changed stays marked on its draft until the file or its columns are read again", () => {
  const { setField, clearFile } = useImportDrafts.getState();
  const [changed, other] = ["2025", "2026"].map(profile => JSON.stringify(["server", "stale-user", profile]));
  setField(changed, "contractChange", "replaced");
  setField(changed, "mapping", { amount: 2 });
  const shown = useImportDrafts.getState().drafts;
  // The mapping stays readable, and another profile is not affected.
  assert.deepEqual([shown[changed].contractChange, shown[changed].mapping], ["replaced", { amount: 2 }]);
  assert.equal(shown[other]?.contractChange ?? null, null);
  clearFile(changed);
  assert.equal(useImportDrafts.getState().drafts[changed].contractChange, null);
});
