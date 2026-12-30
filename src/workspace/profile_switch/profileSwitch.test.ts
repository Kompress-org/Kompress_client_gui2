import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { loadSource } from "../../shared/test/loadSource.ts";

const cacheModule = loadSource("workspace/workspaceCache") as typeof import("../workspaceCache");
const { useWorkspace } = loadSource("workspace/store") as typeof import("../store");
const { useAuth } = loadSource("auth/store") as typeof import("../../auth/store");
const confirm = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService");
const { switchProfile, switchRecordProfile } = loadSource("workspace/profile_switch/profileSwitch") as typeof import("./profileSwitch");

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
    useWorkspace.getState().setSelectedProfile("2024");
    return true;
  });
  assert.equal(await switchProfile("2025"), false);
  assert.equal(selected(), "2024");
});

test("refreshing the profiles never replaces the selected one or fills in for a deleted one", t => {
  const create = cacheModule.createWorkspaceCache;
  let cache!: ReturnType<typeof create>;
  t.mock.method(cacheModule, "createWorkspaceCache", (...args: Parameters<typeof create>) => cache = create(...args));
  const { checkWorkspaceProfile } = loadSource("workspace/useModuleConfiguration") as typeof import("../useModuleConfiguration");
  t.after(() => useAuth.getState().clear());
  const tree = (...names: string[]) => ({ shared_profile_name: "global", profiles: names.map(name => ({ name })) });

  workIn(t, "");
  useAuth.setState({ authenticated: true, serverId: "server", userId: "person" });
  const { profileTree } = cache.getSession()!;
  profileTree.set(tree("2025", "2026"));
  assert.equal(selected(), "2025", "someone without a profile starts with a default");

  useWorkspace.getState().setSelectedProfile("2026");
  profileTree.set(tree("2025"));
  assert.deepEqual([...checkWorkspaceProfile(tree("2025"))], ["global", "2025"]);
  assert.equal(selected(), "2026");

  useWorkspace.getState().setSelectedProfile("");
  profileTree.set(tree("2025"));
  checkWorkspaceProfile(tree("2025"));
  assert.equal(selected(), "");
});

test("only reviewed places select a profile directly", () => {
  const source = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  // Every other caller uses switchProfile, which asks first.
  const reviewed = [
    "modules/einvoicing/received/checklist/useItemActions.tsx", // asks with its own words
    "scripts/LogicPage.tsx", // only while none is selected
    "tables/DesignPage.tsx", // clears a profile the person just deleted
    "workspace/AdminPage.tsx", // the person picks it in the list
    "workspace/HomePage.tsx", // the person picks it on a card
    "workspace/ProfileSelector.tsx",
    "workspace/profile_switch/profileSwitch.ts",
    "workspace/useModuleConfiguration.ts", // the default for someone without a profile
  ];
  const files = readdirSync(source, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && /(?<!\.test)\.tsx?$/.test(entry.name))
    .map(entry => resolve(entry.parentPath, entry.name));
  const callers = files.filter(file => /\bsetSelectedProfile\(|\.setSelectedProfile\b/.test(readFileSync(file, "utf8")))
    .map(file => relative(source, file).replaceAll("\\", "/"));
  assert.deepEqual(callers.sort(), reviewed);
});
