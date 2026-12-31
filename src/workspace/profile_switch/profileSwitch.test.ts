import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, relative, resolve } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { loadSource } from "../../shared/test/loadSource.ts";

const cacheModule = loadSource("workspace/workspaceCache") as typeof import("../workspaceCache");
const { useWorkspace } = loadSource("workspace/store") as typeof import("../store");
const { activeProfileApi } = loadSource("workspace/profile_switch/activeProfile") as typeof import("./activeProfile");
// Tauri accepts every choice here.
activeProfileApi.select = async () => {};
const { useAuth } = loadSource("auth/store") as typeof import("../../auth/store");
const confirm = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService");
const unsaved = loadSource("shared/utils/unsaved") as typeof import("../../shared/utils/unsaved");
const { toast } = createRequire(import.meta.url)("sonner") as typeof import("sonner");
const { canOpenRecord, chooseProfile, openInProfile, switchProfile, switchRecordProfile } = loadSource("workspace/profile_switch/profileSwitch") as typeof import("./profileSwitch");

const selected = () => useWorkspace.getState().selectedProfile;
function workIn(t: TestContext, profile: string) {
  t.after(() => useWorkspace.setState(useWorkspace.getInitialState(), true));
  useWorkspace.setState({ selectedProfile: profile });
}

test("declining keeps the profile and leaves unsaved work alone, from global as well as from a year", async t => {
  for (const [from, to] of [["global", "2026"], ["2026", "global"], ["2026", "2025"]]) {
    workIn(t, from);
    const asked = t.mock.method(confirm, "requestConfirm", async () => false);
    let left = false;
    assert.equal(await switchProfile(to, async () => left = true), false);
    assert.equal(asked.mock.callCount(), 1);
    assert.equal(selected(), from);
    assert.equal(left, false);
    asked.mock.restore();
  }
});

test("confirming switches, unless the person keeps their unsaved work", async t => {
  workIn(t, "global");
  t.mock.method(confirm, "requestConfirm", async () => true);
  assert.equal(await switchProfile("2026", async () => false), false);
  assert.equal(selected(), "global");
  assert.equal(await switchProfile("2026", async () => true), true);
  assert.equal(selected(), "2026");
});

test("nothing is asked for the same profile, a shared record or a first choice", async t => {
  workIn(t, "2026");
  const asked = t.mock.method(confirm, "requestConfirm", async () => false);
  assert.equal(await switchProfile("2026"), true);
  assert.equal(await switchRecordProfile("global"), true);
  assert.equal(await switchRecordProfile("global", async () => false), false);
  assert.equal(selected(), "2026");
  workIn(t, "");
  assert.equal(await switchProfile("2026"), true);
  assert.equal(selected(), "2026");
  assert.equal(asked.mock.callCount(), 0);
  // A record of another year does need the switch.
  assert.equal(await switchRecordProfile("2025"), false);
  assert.equal(asked.mock.callCount(), 1);
  assert.equal(selected(), "2026");
});

test("an answer does not count once another profile was chosen meanwhile", async t => {
  workIn(t, "2026");
  t.mock.method(confirm, "requestConfirm", async () => {
    await useWorkspace.getState().setSelectedProfile("2024");
    return true;
  });
  assert.equal(await switchProfile("2025"), false);
  assert.equal(selected(), "2024");
});

test("a record of another profile opens only after the switch, and declining leaves everything as it was", async t => {
  workIn(t, "2026");
  let approve = false;
  const asked = t.mock.method(confirm, "requestConfirm", async () => approve);
  const openedIn: string[] = [];
  const open = () => { openedIn.push(selected()); return true; };
  assert.equal(await openInProfile("2025", open), false);
  assert.deepEqual([openedIn, selected()], [[], "2026"]);

  approve = true;
  assert.equal(await openInProfile("2025", open, async () => false), false);
  assert.deepEqual([openedIn, selected()], [[], "2026"]);
  assert.equal(await openInProfile("2025", open), true);
  assert.deepEqual([openedIn, selected()], [["2025"], "2025"]);

  asked.mock.resetCalls();
  assert.equal(await openInProfile("2025", open), true);
  assert.equal(await openInProfile("global", open), true);
  assert.equal(await openInProfile("2025", () => false), false, "nothing was opened");
  assert.equal(asked.mock.callCount(), 0);
  assert.equal(selected(), "2025");
});

test("picking a profile in a list asks only about unsaved work", async t => {
  workIn(t, "2026");
  let discard = false;
  const leaving = t.mock.method(unsaved, "confirmDiscardUnsavedChanges", async () => discard);
  const asked = t.mock.method(confirm, "requestConfirm", async () => true);
  assert.equal(await chooseProfile("2026"), true, "it is already selected");
  assert.equal(leaving.mock.callCount(), 0);
  assert.equal(await chooseProfile("2025"), false);
  assert.equal(selected(), "2026");
  discard = true;
  assert.equal(await chooseProfile("2025"), true);
  assert.equal(selected(), "2025");
  assert.equal(asked.mock.callCount(), 0);
});

test("changing the profile drops the selected table unless it is shared or belongs to the new one", async t => {
  const table = () => { const { selectedTable, selectedProfileForTable } = useWorkspace.getState(); return [selectedProfileForTable, selectedTable]; };
  for (const [owner, kept] of [["2026", false], ["", false], ["2024", false], ["2025", true], ["global", true]] as const) {
    workIn(t, "2026");
    useWorkspace.setState({ selectedTable: "Bills", selectedProfileForTable: owner });
    await useWorkspace.getState().setSelectedProfile("2025");
    assert.deepEqual(table(), kept ? [owner, "Bills"] : ["", ""], owner);
  }
});

test("a record without a valid number or the right to read it is refused before anything is asked", t => {
  t.after(() => useAuth.setState(useAuth.getInitialState(), true));
  useAuth.setState({ role: "accountant", permissions: [{ object: "data:2025/*", action: "read" }] });
  assert.equal(canOpenRecord("2025", "Bills", "12"), true);
  assert.equal(canOpenRecord("2025", "Bills"), true, "a whole table has no number");
  assert.equal(canOpenRecord("2025", "Bills", "0"), false);
  assert.equal(canOpenRecord("2025", "Bills", ""), false);
  assert.equal(canOpenRecord("2024", "Bills", "12"), false);
  assert.equal(canOpenRecord("", "Bills", "12"), false);
});

test("refreshing the profiles never replaces the selected one, and a missing one is reported once on any page", async t => {
  const create = cacheModule.createWorkspaceCache;
  let cache!: ReturnType<typeof create>;
  t.mock.method(cacheModule, "createWorkspaceCache", (...args: Parameters<typeof create>) => cache = create(...args));
  const warned = t.mock.method(toast, "warning", () => "");
  loadSource("workspace/useModuleConfiguration");
  t.after(() => useAuth.getState().clear());
  const tree = (...names: string[]) => ({ shared_profile_name: "global", profiles: names.map(name => ({ name })) });
  assert.deepEqual([...cacheModule.availableProfiles(tree("2025"))], ["global", "2025"]);

  workIn(t, "");
  useAuth.setState({ authenticated: true, serverId: "server", userId: "person" });
  const { profileTree } = cache.getSession()!;
  profileTree.set(tree("2025", "2026"));
  assert.equal(selected(), "", "a session without a profile stays without one until the person chooses");

  await useWorkspace.getState().setSelectedProfile("2026");
  profileTree.set(tree("2025", "2026"));
  assert.equal(warned.mock.callCount(), 0);
  profileTree.set(tree("2025"));
  profileTree.set(tree("2025"));
  assert.equal(selected(), "2026");
  assert.equal(warned.mock.callCount(), 1);
  // Back again and gone again is news.
  profileTree.set(tree("2025", "2026"));
  profileTree.set(tree("2025"));
  assert.equal(warned.mock.callCount(), 2);

  // Deleting the selected profile ends it in Tauri before the profiles are read again.
  await useWorkspace.getState().setSelectedProfile("");
  profileTree.set(tree("2025"));
  assert.equal(selected(), "");
  assert.equal(warned.mock.callCount(), 2);
});

test("only reviewed places select a profile directly", () => {
  const source = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  // The table designer only clears a profile it has just deleted. Lists use chooseProfile. Every other caller uses switchProfile or openInProfile, which ask first.
  const reviewed = ["tables/DesignPage.tsx", "workspace/profile_switch/profileSwitch.ts"];
  const files = readdirSync(source, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && /(?<!\.test)\.tsx?$/.test(entry.name))
    .map(entry => resolve(entry.parentPath, entry.name));
  const callers = files.filter(file => /\bsetSelectedProfile\(|\.setSelectedProfile\b/.test(readFileSync(file, "utf8")))
    .map(file => relative(source, file).replaceAll("\\", "/"));
  assert.deepEqual(callers.sort(), reviewed);
});
