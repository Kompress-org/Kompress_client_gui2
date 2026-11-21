import assert from "node:assert/strict";
import test from "node:test";
import { DRAFT_SNAPSHOT_VERSION, readDraftSnapshot, writeDraftSnapshot, type DraftSnapshot } from "./draftSnapshot.ts";
import type { RowKey } from "./rowKey.ts";

class MemoryStorage {
  items = new Map<string, string>();
  get length() { return this.items.size; }
  key(index: number) { return [...this.items.keys()][index] ?? null; }
  getItem(key: string) { return this.items.get(key) ?? null; }
  setItem(key: string, value: string) { this.items.set(key, value); }
  removeItem(key: string) { this.items.delete(key); }
}

const record = (id: string): RowKey => ({ kind: "record", id });

function snapshot(row: RowKey = record("42")): DraftSnapshot {
  return { version: DRAFT_SNAPSHOT_VERSION, serverId: "server-a", user: "alice", profile: "p", table: "orders", row, fieldKeys: ["name", "link"], values: { name: "draft", link: "7" }, baselineValues: { name: "old", link: "7" }, rowRevision: 3, stickyValues: { name: "draft" }, lastRowValues: { name: "prior" } };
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
  storage.items.set(key, JSON.stringify({ ...value, row: { kind: "record", id: "042" } }));
  assert.equal(readDraftSnapshot(storage, value, value.fieldKeys), null);
  storage.items.set(key, JSON.stringify({ ...value, values: { name: "missing link" } }));
  assert.equal(readDraftSnapshot(storage, value, value.fieldKeys), null);
  storage.items.set(key, JSON.stringify(value));
  assert.equal(readDraftSnapshot(storage, value, ["name", "different"]), null);
});

test("existing-row snapshots are isolated by identity", () => {
  const storage = new MemoryStorage();
  writeDraftSnapshot(storage, snapshot(record("42")));
  const scope = { serverId: "server-a", user: "alice", profile: "p", table: "orders" };
  assert.equal(readDraftSnapshot(storage, { ...scope, row: record("43") }, ["name", "link"]), null);
  assert.equal(readDraftSnapshot(storage, { ...scope, row: { kind: "new" } }, ["name", "link"]), null);
  assert.equal(readDraftSnapshot(storage, { ...scope, profile: "other", row: record("42") }, ["name", "link"]), null);
  assert.equal(readDraftSnapshot(storage, { ...scope, user: "bob", row: record("42") }, ["name", "link"]), null);
  assert.equal(readDraftSnapshot(storage, { ...scope, serverId: "server-b", row: record("42") }, ["name", "link"]), null);
});

test("a table keeps one new-entry draft, apart from its records", () => {
  const storage = new MemoryStorage();
  const value = snapshot({ kind: "new" });
  writeDraftSnapshot(storage, value);
  writeDraftSnapshot(storage, { ...snapshot({ kind: "new" }), values: { name: "second", link: "7" } });
  const scope = { serverId: "server-a", user: "alice", profile: "p", table: "orders" };
  assert.equal(readDraftSnapshot(storage, { ...scope, row: { kind: "new" } }, value.fieldKeys)?.values.name, "second");
  assert.equal(readDraftSnapshot(storage, { ...scope, row: record("42") }, value.fieldKeys), null);
  assert.equal(readDraftSnapshot(storage, { ...scope, user: "bob", row: { kind: "new" } }, value.fieldKeys), null);
});

test("unscoped drafts are not restored", () => {
  const storage = new MemoryStorage();
  storage.setItem("record-draft:v1:p:orders:42", JSON.stringify({ ...snapshot(), version: 1, user: undefined }));
  assert.equal(readDraftSnapshot(storage, { serverId: "server-a", user: "alice", profile: "p", table: "orders", row: record("42") }, ["name", "link"]), null);
});
