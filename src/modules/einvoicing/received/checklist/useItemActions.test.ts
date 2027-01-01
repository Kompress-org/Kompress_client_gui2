import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { type TestContext } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../../shared/test/loadSource.ts";
import type { Item } from "./model";
import { item, receipt } from "../testDocument.ts";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const authz = loadSource("auth/authz") as typeof import("../../../../auth/authz");
const links = loadSource("records/linkExisting/linkExisting") as typeof import("../../../../records/linkExisting/linkExisting");
const modules = loadSource("workspace/useModuleConfiguration") as typeof import("../../../../workspace/useModuleConfiguration");
const { useItemActions } = loadSource("modules/einvoicing/received/checklist/useItemActions") as typeof import("./useItemActions");
const guards = loadSource("shared/utils/useActionGuard") as typeof import("../../../../shared/utils/useActionGuard");
const unsaved = loadSource("shared/utils/unsaved") as typeof import("../../../../shared/utils/unsaved");
const confirm = loadSource("shared/utils/confirmService") as typeof import("../../../../shared/utils/confirmService");
const { useWorkspace } = loadSource("workspace/store") as typeof import("../../../../workspace/store");
const { useAuth } = loadSource("auth/store") as typeof import("../../../../auth/store");
const { activeProfileApi } = loadSource("workspace/profile_switch/activeProfile") as typeof import("../../../../workspace/profile_switch/activeProfile");
// Tauri accepts every choice here.
activeProfileApi.select = async () => {};

const target = (table: string, column = "Bill") => ({ profile_name: "2026", table_name: table, column, values: { [column]: "7001" } });
const may_be = { profile_name: "2026", table_name: "Bills", column: "Bill", record: "12", display: "E-554" };
const bill = (changes: Partial<Item> = {}) => item({ kind: 1, targets: [target("Orders"), target("Bills")], may_be, ...changes });

/** What a person with these rights can do with the item. */
function actionsOf(t: TestContext, shown: Item, mayChange: string[]) {
  const written: unknown[] = [];
  t.mock.method(authz, "tableCapabilities", (_permissions: unknown, _profile: string, table: string) => ({ canInsert: true, canUpdate: mayChange.includes(table) }));
  t.mock.method(modules, "useWorkspaceSession", () => null);
  t.mock.method(links, "linkExisting", async (_session: unknown, link: unknown) => { written.push(link); return true; });
  const checklist = { document: receipt(), items: [shown], can_create_missing: false, unavailable: "" };
  const list = { change: (work: () => Promise<unknown>) => work(), current: () => checklist } as unknown as Parameters<typeof useItemActions>[0];
  let actions!: ReturnType<typeof useItemActions>;
  renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(() => { actions = useItemActions(list, "2026", true); return null; })));
  return { written, ...actions.of(checklist, shown) };
}

test("one click links the record the program found, the same way as the picker", async t => {
  const { linkSame, written } = actionsOf(t, bill(), ["Orders", "Bills"]);
  assert.equal(linkSame?.name, "E-554");
  // Nothing happens before the click.
  assert.deepEqual(written, []);
  linkSame!.choose();
  await Promise.resolve();
  assert.deepEqual(written, [{ profile: "2026", table: "Bills", column: "Bill", record: "12", value: "7001" }]);
});

test("a record without a name is called by its table", t => {
  assert.equal(actionsOf(t, bill({ may_be: { ...may_be, display: "" } }), ["Bills"]).linkSame?.name, "Bills");
});

test("the link button is only there for a record the person may change", t => {
  assert.equal(actionsOf(t, bill(), ["Orders"]).linkSame, undefined);
  assert.equal(actionsOf(t, bill({ may_be: null }), ["Orders", "Bills"]).linkSame, undefined);
});

/** Works in 2026 and may read every record. The guard and the unsaved work are answered by the test. */
function visits(t: TestContext) {
  const answers = { leave: true, switchYear: false, pending: undefined as Promise<void> | undefined };
  t.after(() => {
    useWorkspace.setState(useWorkspace.getInitialState(), true);
    useAuth.setState(useAuth.getInitialState(), true);
  });
  useAuth.setState({ permissions: [{ object: "data:*", action: "read" }] });
  t.mock.method(guards, "useActionGuard", () => (work: (current: () => boolean) => Promise<void>) => answers.pending = work(() => true));
  t.mock.method(unsaved, "confirmLeaveUnsavedChanges", async () => answers.leave);
  const asked = t.mock.method(confirm, "requestConfirm", async () => answers.switchYear);
  const openExactRecord = t.mock.fn((..._target: unknown[]) => true);
  const openRecordBuffer = t.mock.fn((..._target: unknown[]) => true);
  useWorkspace.setState({ selectedProfile: "2026", openExactRecord, openRecordBuffer });
  return { answers, asked, openExactRecord, openRecordBuffer };
}

test("visiting a suggestion asks before leaving and carries the invoice without writing a link", async t => {
  const { answers, asked, openExactRecord } = visits(t);
  const { open, written } = actionsOf(t, bill(), []);
  answers.leave = false;
  open(may_be);
  await answers.pending;
  assert.equal(openExactRecord.mock.callCount(), 0);
  answers.leave = true;
  open(may_be);
  await answers.pending;
  assert.equal(asked.mock.callCount(), 0);
  assert.equal(openExactRecord.mock.callCount(), 1);
  const [profile, table, record, , way] = openExactRecord.mock.calls[0].arguments;
  assert.deepEqual([profile, table, record], ["2026", "Bills", "12"]);
  assert.deepEqual(way, [{ label: "Received", to: "/einvoicing" }, { label: "INV-4", to: "/einvoicing/received?channel=Previous+postman&id=98765" }]);
  assert.deepEqual(written, []);
});

test("a record of another year asks one question, and declining stays in this year", async t => {
  const { answers, asked, openExactRecord } = visits(t);
  const { open } = actionsOf(t, bill(), []);
  open({ ...may_be, profile_name: "2025" });
  await answers.pending;
  assert.equal(asked.mock.callCount(), 1);
  assert.equal(openExactRecord.mock.callCount(), 0);
  assert.equal(useWorkspace.getState().selectedProfile, "2026");
  answers.switchYear = true;
  open({ ...may_be, profile_name: "2025" });
  await answers.pending;
  assert.equal(asked.mock.callCount(), 2);
  assert.equal(openExactRecord.mock.callCount(), 1);
  assert.equal(useWorkspace.getState().selectedProfile, "2025");
});

test("a new record of another year is begun only after the switch", async t => {
  const { answers, asked, openRecordBuffer } = visits(t);
  const { create } = actionsOf(t, bill(), []);
  const other = { ...target("Bills"), profile_name: "2025" };
  create.choose(other);
  await answers.pending;
  assert.equal(asked.mock.callCount(), 1);
  assert.equal(openRecordBuffer.mock.callCount(), 0);
  answers.switchYear = true;
  create.choose(other);
  await answers.pending;
  assert.equal(asked.mock.callCount(), 2);
  assert.deepEqual(openRecordBuffer.mock.calls[0].arguments.slice(0, 3), ["2025", "Bills", true]);
  assert.equal(useWorkspace.getState().selectedProfile, "2025");
});

test("declining either question about a new record of another year changes nothing", async t => {
  const { answers, asked, openRecordBuffer } = visits(t);
  // Something else was begun in the same table.
  useWorkspace.setState({ recordBuffers: [{ key: "1", profile: "2025", table: "Bills", newRecord: true, dirty: true, saving: false, saveError: "", kept: [] }] });
  const { create } = actionsOf(t, bill(), []);
  const other = { ...target("Bills"), profile_name: "2025" };
  for (const [replies, questions] of [[[false], 1], [[true, false], 2]] as const) {
    const left: boolean[] = [...replies];
    asked.mock.resetCalls();
    asked.mock.mockImplementation(async () => left.shift()!);
    create.choose(other);
    await answers.pending;
    assert.equal(asked.mock.callCount(), questions);
    assert.equal(openRecordBuffer.mock.callCount(), 0);
    assert.equal(useWorkspace.getState().selectedProfile, "2026");
  }
  asked.mock.mockImplementation(async () => true);
  create.choose(other);
  await answers.pending;
  assert.equal(openRecordBuffer.mock.callCount(), 1);
  assert.equal(useWorkspace.getState().selectedProfile, "2025");
});
