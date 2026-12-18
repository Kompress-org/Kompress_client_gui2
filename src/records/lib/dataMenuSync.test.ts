import assert from "node:assert/strict";
import test from "node:test";
import { syncDataMenu, type RemoteMenu } from "./dataMenuSync.ts";
import type { DataMenuPreference } from "./recordViewPreference.ts";

const date = { column: "Datum", linkColumn: "C.Karty" };
const stock = { column: "Pocet_MJ", linkColumn: "C.Karty" };
const local = { order: [date, stock], hidden: [] };
const other = { order: [date], hidden: [stock] };

test("only seed a server without a saved preference, respect remote resets", async () => {
  let menu: DataMenuPreference | undefined = local;
  let remote: RemoteMenu = { revision: "0", layout: null };
  const writes: string[] = [];
  const sync = syncDataMenu({
    read: () => menu, apply: value => { menu = value; }, get: async () => remote,
    put: async (revision, layout) => {
      writes.push(revision);
      remote = { revision: "1", layout };
      return remote;
    },
    conflict: () => assert.fail(),
  });
  await sync.refresh();
  assert.deepEqual(remote.layout, local);
  remote = { revision: "2", layout: null };
  await sync.refresh();
  assert.equal(menu, undefined);
  assert.deepEqual(writes, ["0"]);
  sync.close();
});

test("serialize rapid edits and resets with exact 64-bit menu revisions", async () => {
  let menu: DataMenuPreference | undefined;
  const writes: RemoteMenu[] = [];
  const sync = syncDataMenu({
    read: () => menu, apply: value => { menu = value; },
    get: async () => ({ revision: "9007199254740992", layout: null }),
    put: async (revision, layout) => {
      writes.push({ revision, layout });
      return { revision: `${BigInt(revision) + 1n}` as const, layout };
    },
    conflict: () => assert.fail(),
  });
  await sync.refresh();
  menu = local;
  const writing = sync.changed();
  menu = other;
  void sync.changed();
  menu = undefined;
  void sync.changed();
  await writing;
  assert.deepEqual(writes, [{ revision: "9007199254740992", layout: local }, { revision: "9007199254740993", layout: null }]);
  sync.close();
});

test("a concurrent change loads the winning revision without blindly overwriting another device", async () => {
  let menu: DataMenuPreference | undefined;
  let remote: RemoteMenu = { revision: "1", layout: null };
  let conflicts = 0;
  let writes = 0;
  const sync = syncDataMenu({
    read: () => menu, apply: value => { menu = value; }, get: async () => remote,
    put: async () => { writes++; return null; }, conflict: () => { conflicts++; },
  });
  await sync.refresh();
  remote = { revision: "2", layout: other };
  menu = local;
  await sync.changed();
  assert.deepEqual(menu, other);
  assert.equal(conflicts, 1);
  assert.equal(writes, 1);
  const late = sync.refresh();
  sync.close();
  menu = undefined;
  await late;
  assert.equal(menu, undefined);
});
