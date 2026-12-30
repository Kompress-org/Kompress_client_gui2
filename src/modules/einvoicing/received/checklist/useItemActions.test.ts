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
const records = loadSource("modules/connect_tables/review/RecordButton") as typeof import("../../../connect_tables/review/RecordButton");

const target = (table: string, column = "Bill") => ({ profile: "2026", table, column, values: { [column]: "7001" } });
const may_be = { profile: "2026", table: "Bills", column: "Bill", record: "12", display: "E-554" };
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
  assert.deepEqual(written, [{ ...target("Bills"), record: "12", value: "7001" }]);
});

test("a record without a name is called by its table", t => {
  assert.equal(actionsOf(t, bill({ may_be: { ...may_be, display: "" } }), ["Bills"]).linkSame?.name, "Bills");
});

test("the link button is only there for a record the person may change", t => {
  assert.equal(actionsOf(t, bill(), ["Orders"]).linkSame, undefined);
  assert.equal(actionsOf(t, bill({ may_be: null }), ["Orders", "Bills"]).linkSame, undefined);
});

test("visiting a suggestion asks before leaving and carries the invoice without writing a link", async t => {
  let pending: Promise<void> | undefined;
  t.mock.method(guards, "useActionGuard", () => (work: (current: () => boolean) => Promise<void>) => pending = work(() => true));
  let leave = false;
  t.mock.method(unsaved, "confirmLeaveUnsavedChanges", async () => leave);
  const switchYear = t.mock.method(confirm, "requestConfirm", async () => false);
  const opened = t.mock.method(records, "openRecord", async () => {});
  const { open, written } = actionsOf(t, bill(), []);
  open(may_be);
  await pending;
  assert.equal(opened.mock.callCount(), 0);
  leave = true;
  open({ ...may_be, profile: "2025" });
  await pending;
  assert.equal(switchYear.mock.callCount(), 1);
  assert.equal(opened.mock.callCount(), 0);
  open(may_be);
  await pending;
  assert.equal(opened.mock.callCount(), 1);
  const [profile, table, record, , way] = opened.mock.calls[0].arguments;
  assert.deepEqual([profile, table?.name, record], ["2026", "Bills", "12"]);
  assert.deepEqual(way, [{ label: "Received", to: "/einvoicing" }, { label: "INV-4", to: "/einvoicing/received?channel=Previous+postman&id=98765" }]);
  assert.deepEqual(written, []);
});
