import assert from "node:assert/strict";
import test from "node:test";
import {
  gridColumnsStorageKey,
  parseGridColumnsPreference,
  readGridColumnsPreference,
  resetGridColumnsStoreForTests,
  resolveHiddenColumns,
  setGridColumnsEnabled,
  setGridColumnsOnly,
  setGridColumnsVisible,
  subscribeGridColumnsPreference,
  summarizeSavedGridColumns,
  toggleGridColumn,
  writeGridColumnsPreference,
  type StorageLike,
} from "./gridColumns.ts";

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: (key) => { data.delete(key); },
  };
}

const FIELDS = ["name", "sku", "price", "vat", "notes"];

test("storage keys isolate server, user, profile, and table", () => {
  const a = gridColumnsStorageKey({ serverId: "s1", userId: "u1", profile: "p1", table: "items" });
  const b = gridColumnsStorageKey({ serverId: "s1", userId: "u1", profile: "p2", table: "items" });
  const c = gridColumnsStorageKey({ serverId: "s1", userId: "u2", profile: "p1", table: "items" });
  const d = gridColumnsStorageKey({ serverId: "s2", userId: "u1", profile: "p1", table: "items" });
  const e = gridColumnsStorageKey({ serverId: "s1", userId: "u1", profile: "p1", table: "orders" });
  assert.equal(new Set([a, b, c, d, e]).size, 5);
});

test("hiding individual columns uses exclude mode and shows newly added schema columns", () => {
  const pref1 = toggleGridColumn(null, FIELDS, "notes", false);
  assert.deepEqual(pref1, { version: 1, mode: "exclude", columns: ["notes"], enabled: true });

  const pref2 = toggleGridColumn(pref1, FIELDS, "vat", false);
  assert.deepEqual(pref2, { version: 1, mode: "exclude", columns: ["vat", "notes"], enabled: true });

  // A new column added to the table later stays visible in exclude mode.
  const expanded = [...FIELDS, "discount"];
  const hidden = resolveHiddenColumns(pref2, expanded);
  assert.deepEqual([...hidden].sort(), ["notes", "vat"]);

  // Re-enabling all hidden columns clears the preference completely.
  const pref3 = toggleGridColumn(pref2, FIELDS, "notes", true);
  const pref4 = toggleGridColumn(pref3, FIELDS, "vat", true);
  assert.equal(pref4, null);
});

test("showing only matching columns uses include mode and keeps focused views clean on schema growth", () => {
  const pref = setGridColumnsOnly(FIELDS, ["price", "vat"]);
  assert.deepEqual(pref, { version: 1, mode: "include", columns: ["price", "vat"], enabled: true });

  const hidden = resolveHiddenColumns(pref, [...FIELDS, "audit_hash"]);
  assert.deepEqual([...hidden].sort(), ["audit_hash", "name", "notes", "sku"]);

  // Adding another column while in include mode stays in include mode.
  const expanded = toggleGridColumn(pref, FIELDS, "name", true);
  assert.deepEqual(expanded, { version: 1, mode: "include", columns: ["name", "price", "vat"], enabled: true });

  // Selecting every column clears the preference.
  assert.equal(setGridColumnsOnly(FIELDS, FIELDS), null);
});

test("hide all enters include mode so subsequent picks build a focused subset", () => {
  const allHidden = setGridColumnsVisible(null, FIELDS, FIELDS, false);
  assert.deepEqual(allHidden, { version: 1, mode: "include", columns: [], enabled: true });
  assert.deepEqual([...resolveHiddenColumns(allHidden, FIELDS)], FIELDS);

  const picked = toggleGridColumn(allHidden, FIELDS, "price", true);
  assert.deepEqual(picked, { version: 1, mode: "include", columns: ["price"], enabled: true });
  assert.deepEqual([...resolveHiddenColumns(picked, FIELDS)], ["name", "sku", "vat", "notes"]);
});

test("disabling preserves the saved selection while showing everything, until re-enabled or replaced", () => {
  const active = setGridColumnsOnly(FIELDS, ["price", "vat"]);
  const paused = setGridColumnsEnabled(active, FIELDS, false);
  assert.deepEqual(paused, { version: 1, mode: "include", columns: ["price", "vat"], enabled: false });
  assert.equal(resolveHiddenColumns(paused, FIELDS).size, 0);

  const summary = summarizeSavedGridColumns(paused, FIELDS);
  assert.deepEqual(summary, { enabled: false, visibleCount: 2, hasEffect: true });

  // Re-enabling restores the exact saved selection.
  const restored = setGridColumnsEnabled(paused, FIELDS, true);
  assert.deepEqual(restored, active);
  assert.deepEqual([...resolveHiddenColumns(restored, FIELDS)], ["name", "sku", "notes"]);

  // Unchecking a column while paused starts a fresh selection from the all-visible state.
  const replaced = toggleGridColumn(paused, FIELDS, "notes", false);
  assert.deepEqual(replaced, { version: 1, mode: "exclude", columns: ["notes"], enabled: true });

  // Disabling a 0-column Hide-all state clears it instead of saving an empty preset.
  const empty = setGridColumnsVisible(null, FIELDS, FIELDS, false);
  assert.equal(setGridColumnsEnabled(empty, FIELDS, false), null);
});

test("stale schema columns never trap the user on an empty grid or phantom filter", () => {
  const staleInclude = { version: 1 as const, mode: "include" as const, columns: ["deleted_a", "deleted_b"], enabled: true };
  assert.equal(resolveHiddenColumns(staleInclude, FIELDS).size, 0);
  assert.equal(summarizeSavedGridColumns(staleInclude, FIELDS), null);

  const staleExclude = { version: 1 as const, mode: "exclude" as const, columns: ["deleted_a"], enabled: true };
  assert.equal(resolveHiddenColumns(staleExclude, FIELDS).size, 0);
  assert.equal(summarizeSavedGridColumns(staleExclude, FIELDS), null);

  // An empty field list during loading must not cause errors.
  assert.equal(resolveHiddenColumns(staleInclude, []).size, 0);
  assert.equal(summarizeSavedGridColumns(staleInclude, []), null);
});

test("parseGridColumnsPreference rejects malformed, oversized, and empty-exclude payloads", () => {
  assert.equal(parseGridColumnsPreference(null), null);
  assert.equal(parseGridColumnsPreference("{not json"), null);
  assert.equal(parseGridColumnsPreference(JSON.stringify({ version: 2, mode: "exclude", columns: ["a"], enabled: true })), null);
  assert.equal(parseGridColumnsPreference(JSON.stringify({ version: 1, mode: "other", columns: ["a"], enabled: true })), null);
  assert.equal(parseGridColumnsPreference(JSON.stringify({ version: 1, mode: "exclude", columns: [], enabled: true })), null);
  assert.equal(parseGridColumnsPreference(JSON.stringify({ version: 1, mode: "exclude", columns: ["a"], enabled: "yes" })), null);
  assert.equal(parseGridColumnsPreference("x".repeat(70_000)), null);

  const cleaned = parseGridColumnsPreference(JSON.stringify({
    version: 1,
    mode: "include",
    columns: ["a", "", 42, "a", "b"],
    enabled: true,
  }));
  assert.deepEqual(cleaned, { version: 1, mode: "include", columns: ["a", "b"], enabled: true });
});

test("storage store caches stable references, persists across reads, notifies subscribers, and falls back on quota errors", () => {
  resetGridColumnsStoreForTests();
  const storage = memoryStorage();
  const key = gridColumnsStorageKey({ serverId: "s1", userId: "u1", profile: "p1", table: "items" });

  let notifications = 0;
  const unsub = subscribeGridColumnsPreference(key, () => { notifications += 1; });

  assert.equal(readGridColumnsPreference(key, storage), null);
  const pref = setGridColumnsOnly(FIELDS, ["name", "price"]);
  writeGridColumnsPreference(key, pref, storage);
  assert.equal(notifications, 1);

  const firstRead = readGridColumnsPreference(key, storage);
  const secondRead = readGridColumnsPreference(key, storage);
  assert.deepEqual(firstRead, pref);
  assert.equal(firstRead, secondRead);

  // Clearing removes the storage entry.
  writeGridColumnsPreference(key, null, storage);
  assert.equal(storage.data.has(key), false);
  assert.equal(readGridColumnsPreference(key, storage), null);
  assert.equal(notifications, 2);

  // Failing storage falls back to in-memory persistence without throwing.
  const failingStorage: StorageLike = {
    getItem: () => { throw new Error("blocked"); },
    setItem: () => { throw new Error("quota"); },
    removeItem: () => { throw new Error("blocked"); },
  };
  writeGridColumnsPreference(key, pref, failingStorage);
  assert.deepEqual(readGridColumnsPreference(key, failingStorage), pref);
  unsub();
  resetGridColumnsStoreForTests();
});
