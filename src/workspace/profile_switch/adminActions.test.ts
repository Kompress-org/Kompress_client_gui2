import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { useWorkspace } = loadSource("workspace/store") as typeof import("../store");
const { activeProfileApi } = loadSource("workspace/profile_switch/activeProfile") as typeof import("./activeProfile");
// Tauri accepts every choice here.
activeProfileApi.select = async profile => profile;
const { useAuth } = loadSource("auth/store") as typeof import("../../auth/store");
const confirm = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService");
const unsaved = loadSource("shared/utils/unsaved") as typeof import("../../shared/utils/unsaved");
const { openShownTable, openTableTool, searchShownProfile } = loadSource("workspace/profile_switch/adminActions") as typeof import("./adminActions");

const bills = { ownerProfile: "2025", name: "Bills" };
const shared = { ownerProfile: "global", name: "Companies" };
const state = () => useWorkspace.getState();

/** Admin shows a table while the person works in `selectedProfile`. */
function admin(t: TestContext, selectedProfile: string, approve: boolean) {
  t.after(() => {
    useWorkspace.setState(useWorkspace.getInitialState(), true);
    useAuth.setState(useAuth.getInitialState(), true);
  });
  useAuth.setState({ role: "accountant", permissions: [{ object: "data:*", action: "read" }] });
  t.mock.method(unsaved, "confirmDiscardUnsavedChanges", async () => true);
  const asked = t.mock.method(confirm, "requestConfirm", async () => approve);
  const openRecordBuffer = t.mock.fn((..._target: unknown[]) => true);
  useWorkspace.setState({ selectedProfile, selectedTable: "", selectedProfileForTable: "", openRecordBuffer });
  const routes: unknown[] = [];
  const navigate = ((to: unknown) => { routes.push(to); }) as Parameters<typeof openShownTable>[1];
  return { asked, openRecordBuffer, routes, navigate };
}

test("declining in Admin opens nothing and keeps the profile", async t => {
  const { asked, openRecordBuffer, routes, navigate } = admin(t, "2026", false);
  await openShownTable(bills, navigate);
  await searchShownProfile("2025", navigate);
  for (const route of ["/import", "/export", "/table-settings", "/table-settings/data-entry", "/logic", "/interactions", "/validation"]) await openTableTool(route, bills, navigate);
  assert.equal(asked.mock.callCount(), 9);
  assert.equal(openRecordBuffer.mock.callCount(), 0);
  assert.deepEqual(routes, []);
  assert.deepEqual([state().selectedProfile, state().selectedTable], ["2026", ""]);
});

test("Open record opens the shown table in its own profile", async t => {
  const { asked, openRecordBuffer, routes, navigate } = admin(t, "2026", true);
  await openShownTable(bills, navigate);
  assert.equal(asked.mock.callCount(), 1);
  assert.deepEqual(openRecordBuffer.mock.calls[0].arguments, ["2025", "Bills"]);
  assert.deepEqual(routes, ["/record"]);
  assert.equal(state().selectedProfile, "2025");
});

test("a table the person may not read asks nothing", async t => {
  const { asked, routes, navigate } = admin(t, "2026", true);
  useAuth.setState({ permissions: [] });
  await openShownTable(bills, navigate);
  assert.equal(asked.mock.callCount(), 0);
  assert.deepEqual(routes, []);
});

test("a tool works on the shown table once the switch is approved", async t => {
  const { routes, navigate } = admin(t, "2026", true);
  useWorkspace.setState({ selectedTable: "Orders", selectedProfileForTable: "2026" });
  await openTableTool("/logic", bills, navigate);
  assert.deepEqual([state().selectedProfile, state().selectedProfileForTable, state().selectedTable], ["2025", "2025", "Bills"]);
  assert.deepEqual(routes, ["/logic"]);
});

test("shared tables open from every profile without a question", async t => {
  const { asked, openRecordBuffer, routes, navigate } = admin(t, "2026", false);
  await openShownTable(shared, navigate);
  await openTableTool("/export", shared, navigate);
  await searchShownProfile("global", navigate);
  assert.equal(asked.mock.callCount(), 0);
  assert.deepEqual(openRecordBuffer.mock.calls[0].arguments, ["global", "Companies"]);
  assert.deepEqual(routes, ["/record", "/export", "/record?search=1"]);
  assert.deepEqual([state().selectedProfile, state().selectedProfileForTable], ["2026", "global"]);
});

test("search gets a profile when none is selected", async t => {
  const { asked, routes, navigate } = admin(t, "", false);
  await searchShownProfile("global", navigate);
  assert.equal(asked.mock.callCount(), 0);
  assert.equal(state().selectedProfile, "global");
  assert.deepEqual(routes, ["/record?search=1"]);
});
