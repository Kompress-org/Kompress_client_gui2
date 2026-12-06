import assert from "node:assert/strict";
import test from "node:test";
import {
  isTablePinned,
  parsePinnedTables,
  pinnedTablesStorageKey,
  readPinnedTables,
  reconcilePinnedTables,
  togglePinnedTable,
  writePinnedTables,
} from "./pinnedTables.ts";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
  };
}

test("parsePinnedTables trims, deduplicates, and ignores malformed or oversized input", () => {
  assert.deepEqual(parsePinnedTables(JSON.stringify(["invoices", " customers ", "invoices", "", 42, null])), ["invoices", "customers"]);
  assert.deepEqual(parsePinnedTables("not json"), []);
  assert.deepEqual(parsePinnedTables(JSON.stringify({ invoices: true })), []);
  assert.deepEqual(parsePinnedTables("[" + " ".repeat(40_000) + "]"), []);
});

test("togglePinnedTable pins and unpins cleanly without duplicates", () => {
  const afterPin = togglePinnedTable(["invoices"], "customers");
  assert.deepEqual(afterPin, ["invoices", "customers"]);
  assert.equal(isTablePinned(afterPin, "customers"), true);
  assert.equal(isTablePinned(afterPin, "orders"), false);
  const afterUnpin = togglePinnedTable(afterPin, "invoices");
  assert.deepEqual(afterUnpin, ["customers"]);
});

test("readPinnedTables and writePinnedTables persist per owner and profile", () => {
  const storage = memoryStorage();
  writePinnedTables("srv:alice", "books", ["invoices", "journal"], storage);
  writePinnedTables("srv:alice", "sandbox", ["notes"], storage);

  assert.deepEqual(readPinnedTables("srv:alice", "books", storage), ["invoices", "journal"]);
  assert.deepEqual(readPinnedTables("srv:alice", "sandbox", storage), ["notes"]);
  assert.deepEqual(readPinnedTables("srv:bob", "books", storage), []);

  writePinnedTables("srv:alice", "books", [], storage);
  assert.equal(storage.map.has(pinnedTablesStorageKey("srv:alice", "books")), false);
});

test("reconcilePinnedTables removes deleted tables while keeping order", () => {
  const reconciled = reconcilePinnedTables(["invoices", "old_table", "customers"], new Set(["customers", "invoices", "orders"]));
  assert.deepEqual(reconciled, ["invoices", "customers"]);
});
