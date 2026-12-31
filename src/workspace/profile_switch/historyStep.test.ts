import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { useWorkspace } = loadSource("workspace/store") as typeof import("../store");
const { activeProfileApi } = loadSource("workspace/profile_switch/activeProfile") as typeof import("./activeProfile");
// Tauri accepts every choice here.
activeProfileApi.select = async profile => profile;
const { navigationHistoryStore } = loadSource("workspace/navigationHistory") as typeof import("../navigationHistory");
const confirm = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService");
const unsaved = loadSource("shared/utils/unsaved") as typeof import("../../shared/utils/unsaved");
const { stepHistory } = loadSource("workspace/profile_switch/historyStep") as typeof import("./historyStep");

const history = () => navigationHistoryStore.getState();
const selected = () => useWorkspace.getState().selectedProfile;

/** The person came from a record of 2025 and now looks at one of 2026. */
function visited(t: TestContext) {
  t.after(() => {
    history().reset();
    useWorkspace.setState(useWorkspace.getInitialState(), true);
  });
  history().reset();
  history().push({ profile: "2025", table: "Bills", recordId: "1" });
  history().push({ profile: "2026", table: "Bills", recordId: "2" });
  const openExactRecord = t.mock.fn((..._target: unknown[]) => true);
  useWorkspace.setState({ selectedProfile: "2026", openExactRecord });
  const routes: unknown[] = [];
  const navigate = ((to: unknown) => { routes.push(to); }) as Parameters<typeof stepHistory>[1];
  return { openExactRecord, routes, navigate };
}

test("back to another profile asks, and declining leaves the arrows where they were", async t => {
  const { openExactRecord, routes, navigate } = visited(t);
  t.mock.method(unsaved, "confirmDiscardUnsavedChanges", async () => true);
  let approve = false;
  t.mock.method(confirm, "requestConfirm", async () => approve);
  await stepHistory("back", navigate);
  assert.deepEqual([selected(), history().index, routes], ["2026", 1, []]);
  approve = true;
  await stepHistory("back", navigate);
  assert.deepEqual([selected(), history().index, routes], ["2025", 0, ["/record"]]);
  assert.deepEqual(openExactRecord.mock.calls[0].arguments.slice(0, 3), ["2025", "Bills", "1"]);
});

test("an approved step does nothing once the history changed under the question", async t => {
  const { openExactRecord, routes, navigate } = visited(t);
  const discard = t.mock.method(unsaved, "confirmDiscardUnsavedChanges", async () => true);
  t.mock.method(confirm, "requestConfirm", async () => {
    history().push({ profile: "2026", table: "Orders", recordId: "3" });
    return true;
  });
  await stepHistory("back", navigate);
  assert.deepEqual([selected(), history().index, routes], ["2026", 2, []]);
  assert.equal(openExactRecord.mock.callCount(), 0);
  assert.equal(discard.mock.callCount(), 0, "unsaved work is not discarded for a step that is not taken");
});

test("the entry is checked again after the question about unsaved work", async t => {
  const { openExactRecord, routes, navigate } = visited(t);
  t.mock.method(confirm, "requestConfirm", async () => true);
  t.mock.method(unsaved, "confirmDiscardUnsavedChanges", async () => {
    history().push({ profile: "2026", table: "Orders", recordId: "3" });
    return true;
  });
  await stepHistory("back", navigate);
  assert.deepEqual([selected(), history().index, routes], ["2026", 2, []]);
  assert.equal(openExactRecord.mock.callCount(), 0);
});
