import assert from "node:assert/strict";
import test from "node:test";
import { DRAFT_SNAPSHOT_VERSION, isNewRecordDraftId, listNewRecordDraftSnapshots, newRecordDraftId, readDraftSnapshot, writeDraftSnapshot, type DraftSnapshot } from "./draftSnapshot.ts";

class MemoryStorage {
  items = new Map<string, string>();
  get length() { return this.items.size; }
  key(index: number) { return [...this.items.keys()][index] ?? null; }
  getItem(key: string) { return this.items.get(key) ?? null; }
  setItem(key: string, value: string) { this.items.set(key, value); }
  removeItem(key: string) { this.items.delete(key); }
}

function snapshot(recordId = "42"): DraftSnapshot {
  return { version: DRAFT_SNAPSHOT_VERSION, serverId: "server-a", user: "alice", profile: "p", table: "orders", recordId, fieldKeys: ["name", "link"], values: { name: "draft", link: "7" }, baselineValues: { name: "old", link: "7" }, rowRevision: 3, stickyValues: { name: "draft" }, lastRowValues: { name: "prior" } };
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
  assert.equal(readDraftSnapshot(storage, { serverId: "server-a", user: "alice", profile: "p", table: "orders", recordId: "43" }, ["name", "link"]), null);
  assert.equal(readDraftSnapshot(storage, { serverId: "server-a", user: "alice", profile: "other", table: "orders", recordId: "42" }, ["name", "link"]), null);
  assert.equal(readDraftSnapshot(storage, { serverId: "server-a", user: "bob", profile: "p", table: "orders", recordId: "42" }, ["name", "link"]), null);
  assert.equal(readDraftSnapshot(storage, { serverId: "server-b", user: "alice", profile: "p", table: "orders", recordId: "42" }, ["name", "link"]), null);
});

test("new-row snapshots are isolated by buffer within one user", () => {
  const storage = new MemoryStorage();
  const firstId = newRecordDraftId("buffer-1");
  const secondId = newRecordDraftId("buffer-2");
  const value = snapshot(firstId);
  writeDraftSnapshot(storage, value);
  assert.equal(isNewRecordDraftId(firstId), true);
  assert.deepEqual(readDraftSnapshot(storage, { serverId: "server-a", user: "alice", profile: "p", table: "orders", recordId: firstId }, value.fieldKeys), value);
  assert.equal(readDraftSnapshot(storage, { serverId: "server-a", user: "alice", profile: "p", table: "orders", recordId: secondId }, value.fieldKeys), null);
  assert.equal(readDraftSnapshot(storage, { serverId: "server-a", user: "alice", profile: "p", table: "orders", recordId: "42" }, value.fieldKeys), null);
});

test("legacy unscoped v1 drafts are not restored", () => {
  const storage = new MemoryStorage();
  storage.setItem("record-draft:v1:p:orders:42", JSON.stringify({ ...snapshot(), version: 1, user: undefined }));
  assert.equal(readDraftSnapshot(storage, { serverId: "server-a", user: "alice", profile: "p", table: "orders", recordId: "42" }, ["name", "link"]), null);
});

test("all new-row drafts for the same user and table can be recovered after restart", () => {
  const storage = new MemoryStorage();
  writeDraftSnapshot(storage, snapshot(newRecordDraftId("buffer-1")));
  writeDraftSnapshot(storage, snapshot(newRecordDraftId("buffer-2")));
  writeDraftSnapshot(storage, { ...snapshot(newRecordDraftId("buffer-3")), user: "bob" });
  const drafts = listNewRecordDraftSnapshots(storage, { serverId: "server-a", user: "alice", profile: "p", table: "orders" }, ["name", "link"]);
  assert.deepEqual(drafts.map((draft) => draft.recordId).sort(), [newRecordDraftId("buffer-1"), newRecordDraftId("buffer-2")]);
});
