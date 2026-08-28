import assert from "node:assert/strict";
import test from "node:test";
import { DRAFT_SNAPSHOT_VERSION, NEW_RECORD_DRAFT_ID, readDraftSnapshot, writeDraftSnapshot, type DraftSnapshot } from "./draftSnapshot.ts";

class MemoryStorage {
  items = new Map<string, string>();
  getItem(key: string) { return this.items.get(key) ?? null; }
  setItem(key: string, value: string) { this.items.set(key, value); }
  removeItem(key: string) { this.items.delete(key); }
}

function snapshot(recordId = "42"): DraftSnapshot {
  return { version: DRAFT_SNAPSHOT_VERSION, profile: "p", table: "orders", recordId, fieldKeys: ["name", "link"], values: { name: "draft", link: "7" }, baselineValues: { name: "old", link: "7" }, rowRevision: 3, stickyValues: { name: "draft" }, lastRowValues: { name: "prior" } };
}

test("draft snapshot round-trips", () => {
  const storage = new MemoryStorage();
  const value = snapshot();
  assert.equal(writeDraftSnapshot(storage, value), true);
  assert.deepEqual(readDraftSnapshot(storage, value, ["name", "link"]), value);
});

test("malformed, wrong-version, and field-shape-mismatched snapshots are rejected", () => {
  const storage = new MemoryStorage();
  const value = snapshot();
  writeDraftSnapshot(storage, value);
  const key = [...storage.items.keys()][0];
  storage.items.set(key, "{");
  assert.equal(readDraftSnapshot(storage, value, value.fieldKeys), null);
  storage.items.set(key, JSON.stringify({ ...value, version: 99 }));
  assert.equal(readDraftSnapshot(storage, value, value.fieldKeys), null);
  storage.items.set(key, JSON.stringify({ ...value, profile: "wrong" }));
  assert.equal(readDraftSnapshot(storage, value, value.fieldKeys), null);
  storage.items.set(key, JSON.stringify({ ...value, values: { name: "missing link" } }));
  assert.equal(readDraftSnapshot(storage, value, value.fieldKeys), null);
  storage.items.set(key, JSON.stringify(value));
  assert.equal(readDraftSnapshot(storage, value, ["name", "different"]), null);
});

test("existing-row snapshots are isolated by identity", () => {
  const storage = new MemoryStorage();
  writeDraftSnapshot(storage, snapshot("42"));
  assert.equal(readDraftSnapshot(storage, { profile: "p", table: "orders", recordId: "43" }, ["name", "link"]), null);
  assert.equal(readDraftSnapshot(storage, { profile: "other", table: "orders", recordId: "42" }, ["name", "link"]), null);
});

test("new-row snapshots use a stable identity separate from existing rows", () => {
  const storage = new MemoryStorage();
  const value = snapshot(NEW_RECORD_DRAFT_ID);
  writeDraftSnapshot(storage, value);
  assert.deepEqual(readDraftSnapshot(storage, { profile: "p", table: "orders", recordId: NEW_RECORD_DRAFT_ID }, value.fieldKeys), value);
  assert.equal(readDraftSnapshot(storage, { profile: "p", table: "orders", recordId: "42" }, value.fieldKeys), null);
});
