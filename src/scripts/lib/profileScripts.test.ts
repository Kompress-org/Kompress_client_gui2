import assert from "node:assert/strict";
import test from "node:test";
import { filterProfileScriptGroups, loadProfileScripts, type ProfileScriptResult } from "./profileScripts.ts";
import type { FormTableScript } from "../../records/lib/scripts.ts";

function script(column: string, description = "", source = "(+ 1 2)"): FormTableScript {
  return { id: "1", targetColumn: column, targetColumnType: "INT", script: source, description, displayEquation: "", dependencies: [], clientEvaluable: true, enforcement: 0 };
}

test("profile scripts load at most four tables concurrently and retain partial results", async () => {
  const tables = Array.from({ length: 9 }, (_, index) => ({ profile: "selected", table: `table${index}` }));
  const results: ProfileScriptResult[] = [];
  const calls: string[] = [];
  let active = 0;
  let maximum = 0;
  await loadProfileScripts(tables, async (table) => {
    calls.push(`${table.profile}.${table.table}`);
    active += 1;
    maximum = Math.max(maximum, active);
    await Promise.resolve();
    active -= 1;
    if (table.table === "table2") throw new Error("Permission denied");
    return table.table === "table3" ? [] : [script("total")];
  }, (result) => results.push(result), () => true);
  assert.equal(maximum, 4);
  assert.equal(new Set(calls).size, tables.length);
  assert.ok(calls.every((call) => call.startsWith("selected.")));
  assert.equal(results.filter((result) => result.kind === "loaded").length, 8);
  const failure = results.find((result) => result.kind === "failed");
  assert.equal(failure?.kind, "failed");
  if (failure?.kind === "failed") {
    assert.deepEqual(failure.table, tables[2]);
    assert.equal((failure.cause as Error).message, "Permission denied");
  }
  assert.ok(results.some((result) => result.kind === "loaded" && result.group.table === "table3" && result.group.scripts.length === 0));
});

test("leaving the profile suppresses stale results and stops queued requests", async () => {
  const tables = Array.from({ length: 12 }, (_, index) => ({ profile: "old", table: `table${index}` }));
  let current = true;
  const releases: (() => void)[] = [];
  const results: ProfileScriptResult[] = [];
  const pending = loadProfileScripts(tables, async () => {
    await new Promise<void>((resolve) => releases.push(resolve));
    return [script("total")];
  }, (result) => results.push(result), () => current);
  assert.equal(releases.length, 4);
  current = false;
  releases.forEach((release) => release());
  await pending;
  assert.equal(releases.length, 4);
  assert.deepEqual(results, []);
});

test("script search matches table, column, description and source without changing groups", () => {
  const groups = [
    { profile: "main", table: "Invoices", scripts: [script("total", "Invoice amount", "(* @price @quantity)"), script("due", "Payment deadline")] },
    { profile: "main", table: "Items", scripts: [script("tax", "VAT calculation")] },
    { profile: "main", table: "Empty", scripts: [] },
  ];
  assert.equal(filterProfileScriptGroups(groups, "  INVOICES ")[0].scripts.length, 2);
  assert.equal(filterProfileScriptGroups(groups, "TOTAL")[0].scripts[0].targetColumn, "total");
  assert.equal(filterProfileScriptGroups(groups, "deadline")[0].scripts[0].targetColumn, "due");
  assert.equal(filterProfileScriptGroups(groups, "@quantity")[0].scripts[0].targetColumn, "total");
  assert.deepEqual(filterProfileScriptGroups(groups, "missing"), []);
  assert.equal(filterProfileScriptGroups(groups, "").length, 2);
  assert.equal(groups[0].scripts.length, 2);
});

test("an empty or cancelled profile starts no script requests", async () => {
  let calls = 0;
  const load = async () => { calls += 1; return []; };
  await loadProfileScripts([], load, () => assert.fail("unexpected result"), () => true);
  await loadProfileScripts([{ profile: "old", table: "invoices" }], load, () => assert.fail("unexpected result"), () => false);
  assert.equal(calls, 0);
});
