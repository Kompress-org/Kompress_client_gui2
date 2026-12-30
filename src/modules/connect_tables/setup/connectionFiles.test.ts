import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { isReadCommand } from "../../../connection_management/recovery.ts";
import { loadSource } from "../../../shared/test/loadSource.ts";
import {
  bulkChoices, connectionSetupTarget, ConnectionImportAction as Action, importRequest, initialChoices, type ConnectionFile,
} from "./connectionFiles.ts";

const file: Extract<ConnectionFile, { kind: "import" }> = {
  kind: "import", path: "year.kompress-connections.json",
  source: { profile: "year", json: '{ "table_connections": [ ] }\n' },
  plan: {
    digest: "reviewed",
    items: [
      { name: "Delivery", action: Action.Create, duplicate_of: "", detail: "" },
      { name: "Invoice", action: Action.Replace, duplicate_of: "", detail: "Previous reviews will be cleared." },
      { name: "Receipt", action: Action.Unchanged, duplicate_of: "", detail: "" },
      { name: "Order", action: Action.Create, duplicate_of: "", detail: "" },
    ],
  },
};

test("blueprint completion offers setup in the imported year only for separate rules", () => {
  const source = { target: "year", blueprint: { modules: ["connect_tables"], profile: {} }, filePath: "warehouse.json", returnTo: "" };
  assert.equal(connectionSetupTarget(source), "year");
  assert.equal(connectionSetupTarget({ ...source, target: "global" }), undefined);
  assert.equal(connectionSetupTarget({ ...source, blueprint: { modules: [] } }), undefined);
  assert.equal(connectionSetupTarget({ ...source, blueprint: {
    ...source.blueprint, profile: { table_connections: [{ name: "Delivery" }] },
  } }), undefined);
});

test("export selects every saved connection while bulk import selects only new names", () => {
  const names = file.plan.items.map(item => item.name);
  assert.deepEqual([...initialChoices({ kind: "export", names })], names);
  assert.deepEqual([...initialChoices(file)], ["Delivery", "Order"]);
  assert.deepEqual(bulkChoices(file), ["Delivery", "Order"]);
});

test("a renamed copy needs individual selection even after a new review", () => {
  const items = file.plan.items.map(item => item.name === "Order" ? { ...item, duplicate_of: "Sales order" } : item);
  const reviewed = { ...file, plan: { items, digest: "updated" } };
  assert.deepEqual(bulkChoices(reviewed), ["Delivery"]);
  assert.deepEqual([...initialChoices(reviewed)], ["Delivery"]);
  assert.deepEqual(importRequest(reviewed, "year", new Set(["Order"])), {
    source: file.source, digest: "updated", create: ["Order"], replace: [],
  });
});

test("recovery can repeat connection file reads but never applies an import twice", () => {
  assert.ok(isReadCommand("connect_export"));
  assert.ok(isReadCommand("connect_plan_import"));
  assert.ok(!isReadCommand("connect_import"));
});

test("import sends the reviewed file verbatim and separates explicit replacements from additions", () => {
  const selected = new Set(["Order", "Invoice"]);
  assert.deepEqual(importRequest(file, "year", selected), {
    source: file.source, digest: "reviewed", create: ["Order"], replace: ["Invoice"],
  });
  assert.equal(importRequest(file, "different_year", selected), undefined);
  assert.equal(importRequest({ ...file, plan: { ...file.plan, digest: "" } }, "year", selected), undefined);
  for (const names of [[], ["Receipt"], ["Delivery", "Missing"]]) {
    assert.equal(importRequest(file, "year", new Set(names)), undefined);
  }
});

test("an invalid connection requires an explicit partial selection and cannot be submitted", () => {
  const plan = { ...file.plan, items: [...file.plan.items, { name: "Stock", action: Action.Invalid, duplicate_of: "", detail: "Missing table" }] };
  const partial = { ...file, plan };
  assert.equal(initialChoices(partial).size, 0);
  assert.equal(importRequest(partial, "year", new Set(["Order", "Stock"])), undefined);
  assert.deepEqual(importRequest(partial, "year", new Set(["Order"]))?.create, ["Order"]);
});

test("the connection review displays replacement warnings and disables unchanged and invalid rules", () => {
  const { ConnectionFilePanel } = loadSource("modules/connect_tables/setup/ConnectionFilePanel") as typeof import("./ConnectionFilePanel");
  const plan = { ...file.plan, items: [...file.plan.items, { name: "Stock", action: Action.Invalid, duplicate_of: "", detail: "Missing table" }] };
  const html = renderToStaticMarkup(createElement(ConnectionFilePanel, {
    profile: "year", file: { ...file, plan }, busy: false, async run() {}, cancel() {}, async finish() {},
  }));
  assert.match(html, /Previous reviews will be cleared/);
  assert.match(html, /Missing table/);
  const disabled = [...html.matchAll(/<label\b[^>]*>(.*?)<\/label>/gs)].filter(([, row]) => /<button[^>]*\bdisabled=/.test(row));
  assert.equal(disabled.length, 2);
  assert.match(disabled[0][1], /Receipt/);
  assert.match(disabled[1][1], /Stock/);
});
