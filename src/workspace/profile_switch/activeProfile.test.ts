import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { activeProfileApi, inActiveProfile, profilesInScope } = loadSource("workspace/profile_switch/activeProfile") as typeof import("./activeProfile");
const { useWorkspace } = loadSource("workspace/store") as typeof import("../store");
const { buffersApi } = loadSource("records/buffers") as typeof import("../../records/buffers");
const confirm = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService");
const errors = loadSource("shared/utils/errorDialog") as typeof import("../../shared/utils/errorDialog");
const { chooseProfile, switchProfile } = loadSource("workspace/profile_switch/profileSwitch") as typeof import("./profileSwitch");

const state = () => useWorkspace.getState();
const nothingOpen = { buffers: [], tabs: [], active: null, panes: null };
buffersApi.clear = async () => nothingOpen;

function workIn(t: TestContext, selectedProfile: string) {
  t.after(() => useWorkspace.setState(useWorkspace.getInitialState(), true));
  useWorkspace.setState({ selectedProfile });
}

test("global allows only global, and a year allows itself and global", () => {
  const allowed = (selected: string) => ["global", "2025", "2026", ""].filter(profile => inActiveProfile(profile, selected));
  assert.deepEqual(allowed("global"), ["global"]);
  assert.deepEqual(allowed("2026"), ["global", "2026"]);
  assert.deepEqual(allowed(""), ["global"]);
  assert.deepEqual(profilesInScope("global"), ["global"]);
  assert.deepEqual(profilesInScope("2026"), ["2026", "global"]);
  assert.deepEqual(profilesInScope(""), ["global"]);
});

test("the profile is shown only once Tauri has it", async t => {
  workIn(t, "2026");
  let shownBefore = "";
  const select = t.mock.method(activeProfileApi, "select", async () => { shownBefore = state().selectedProfile; });
  await state().setSelectedProfile("2025");
  assert.deepEqual([shownBefore, state().selectedProfile], ["2026", "2025"]);
  await state().setSelectedProfile("");
  assert.equal(state().selectedProfile, "");
  assert.deepEqual(select.mock.calls.map(call => call.arguments), [["2025"], [""]]);
});

test("a switch Tauri refuses keeps the profile and tells the person", async t => {
  workIn(t, "2026");
  useWorkspace.setState({ selectedTable: "Bills", selectedProfileForTable: "2026" });
  t.mock.method(activeProfileApi, "select", async () => { throw new Error("refused"); });
  t.mock.method(confirm, "requestConfirm", async () => true);
  const shown = t.mock.method(errors, "showErrorDialog", () => {});
  assert.equal(await switchProfile("2025"), false);
  assert.equal(await chooseProfile("2025"), false);
  assert.equal(shown.mock.callCount(), 2);
  assert.deepEqual([state().selectedProfile, state().selectedProfileForTable, state().selectedTable], ["2026", "2026", "Bills"]);
});

test("choices are applied in the order they were made", async t => {
  workIn(t, "2024");
  let answer!: () => void;
  const slow = new Promise<void>(done => answer = done);
  t.mock.method(activeProfileApi, "select", async (profile: string) => {
    if (profile === "2025") await slow;
  });
  const first = state().setSelectedProfile("2025");
  const second = state().setSelectedProfile("2026");
  answer();
  await Promise.all([first, second]);
  assert.equal(state().selectedProfile, "2026");
});

test("tables and records of another profile are neither selected nor opened", t => {
  workIn(t, "global");
  const opened = t.mock.method(buffersApi, "openTable", async () => nothingOpen);
  const activated = t.mock.method(buffersApi, "activate", async () => nothingOpen);
  useWorkspace.setState({ recordBuffers: [{ key: "1", profile: "2026", table: "Bills", newRecord: false, dirty: false, saving: false, saveError: "", kept: [] }] });
  state().setSelectedTable("Bills", "2026");
  assert.equal(state().openExactRecord("2026", "Bills", "12"), false);
  assert.equal(state().openRecordBuffer("2026", "Bills"), false);
  state().activateRecordBuffer("1");
  state().openKeptRow("1", { kind: "new" });
  assert.deepEqual([state().selectedProfile, state().selectedTable, state().activeRecordBufferKey, state().buffersPending], ["global", "", "", 0]);
  assert.equal(opened.mock.callCount() + activated.mock.callCount(), 0);
  state().setSelectedTable("Companies", "global");
  assert.deepEqual([state().selectedProfileForTable, state().selectedTable], ["global", "Companies"]);
});

/** The browser storage, empty at first. */
function storage(t: TestContext) {
  const stored = new Map<string, string>();
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value); },
    removeItem: (key: string) => { stored.delete(key); },
  } });
  t.after(() => {
    useWorkspace.setState(useWorkspace.getInitialState(), true);
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  return stored;
}

test("each person resumes the profile they chose last, and Tauri has it before the sign-in goes on", async t => {
  storage(t);
  let tauri = "";
  t.mock.method(activeProfileApi, "select", async (profile: string) => { tauri = profile; });
  await state().resumeRecordBuffers("server", "ana");
  assert.deepEqual([state().selectedProfile, tauri], ["", ""], "nobody chooses for the person");
  await state().setSelectedProfile("2025");
  state().setSelectedTable("Bills", "2025");

  state().clearRecordBuffers();
  tauri = "";
  assert.equal(state().selectedProfile, "");
  await state().resumeRecordBuffers("server", "ben");
  assert.deepEqual([state().selectedProfile, state().selectedTable, tauri], ["", "", ""]);
  await state().setSelectedProfile("2026");

  await state().resumeRecordBuffers("server", "ana");
  assert.deepEqual([state().selectedProfile, state().selectedTable, tauri], ["2025", "Bills", "2025"]);
  await state().resumeRecordBuffers("other server", "ana");
  assert.deepEqual([state().selectedProfile, tauri], ["", ""]);
});

test("a remembered table outside the remembered profile is not selected", async t => {
  const stored = storage(t);
  t.mock.method(activeProfileApi, "select", async () => {});
  for (const [key, value] of [["selectedProfile", "2026"], ["selectedTable", "Bills"], ["selectedProfileForTable", "2025"]]) {
    stored.set(`workspace:${key}:${JSON.stringify(["server", "eva"])}`, value);
  }
  await state().resumeRecordBuffers("server", "eva");
  assert.deepEqual([state().selectedProfile, state().selectedProfileForTable, state().selectedTable], ["2026", "", ""]);
});

test("signing in again after signing out on the lock screen keeps the open records and gives Tauri the profile again", async t => {
  storage(t);
  let tauri = "";
  t.mock.method(activeProfileApi, "select", async (profile: string) => { tauri = profile; });
  const cleared = t.mock.method(buffersApi, "clear", async () => nothingOpen);
  await state().resumeRecordBuffers("server", "ana");
  await state().setSelectedProfile("2026");
  useWorkspace.setState({ recordBuffers: [{ key: "1", profile: "2026", table: "Bills", newRecord: false, dirty: true, saving: false, saveError: "", kept: [] }] });
  assert.equal(cleared.mock.callCount(), 1);

  tauri = "";
  await state().resumeRecordBuffers("server", "ana");
  assert.deepEqual([state().selectedProfile, tauri, state().recordBuffers.length], ["2026", "2026", 1]);
  assert.equal(cleared.mock.callCount(), 1, "the records stay open in Tauri too");

  // Someone else gets neither.
  await state().resumeRecordBuffers("server", "ben");
  assert.deepEqual([state().selectedProfile, tauri, state().recordBuffers.length], ["", "", 0]);
  assert.equal(cleared.mock.callCount(), 2);
});
