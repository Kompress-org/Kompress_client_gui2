import assert from "node:assert/strict";
import test from "node:test";
import type { FormStateShape } from "./state.ts";
import type { FormTableScript } from "./scripts.ts";
import { applyScriptPreview, ComputedScriptRunner, SCRIPT_RECOMPUTE_DELAY, scriptPreviewInput } from "./computedScripts.ts";

const scripts: FormTableScript[] = [{
  id: 1, targetColumn: "total", targetColumnType: "INT", script: "(+ @amount 1)", description: "",
  clientEvaluable: true,
  dependencies: [{ targetTable: "invoice", linkColumn: "", nameInScript: "invoice", kind: { kind: "columnAccess", column: "amount" } }],
}];

function form(amount = "1"): FormStateShape {
  const fields = ["amount", "total", "customer", "instant"].map((key) => ({
    originalDisplayName: key, displayName: key, dataKey: key, dataType: key === "instant" ? "INSTANT" : "INT",
    isLink: key === "customer", isComputed: key === "total",
  }));
  return {
    profileName: "finance", ownerProfile: "finance", tableName: "invoice", id: "42", rowRevision: 3,
    fields, values: [amount, "", "9223372036854775807", "2026-10-15T09:30:00+02:00"], baselineValues: ["1", "2", "7", ""],
    hasUnsavedChanges: true, isGlobal: false, totalCount: 1, currentPosition: 1, activeFilter: null,
    carryRules: {}, stickyValues: {}, lastRowValues: {}, linkDisplayMap: {},
    quantityLedgerFields: new Set(), serverOwnedFields: new Set(), referenceDisplayFields: new Set(), childReferenceFields: new Set(),
  };
}

function clock() {
  const pending = new Map<symbol, () => void>();
  const delays: number[] = [];
  return {
    delays,
    schedule(callback: () => void, delay: number) {
      delays.push(delay);
      const id = Symbol(); pending.set(id, callback);
      return () => { pending.delete(id); };
    },
    tick() {
      const callbacks = [...pending.values()]; pending.clear();
      callbacks.forEach((callback) => callback());
    },
  };
}

async function settle() { for (let index = 0; index < 8; index++) await Promise.resolve(); }
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const fail = (error: unknown) => assert.fail(String(error));

test("typing coalesces at the TUI debounce and preserves canonical values", async () => {
  const timer = clock();
  const requests: Record<string, string>[] = [];
  const results: Record<string, string>[] = [];
  const runner = new ComputedScriptRunner({
    prepare: async () => "snapshot",
    calculate: async (_, values) => { requests.push(values); return { total: values.amount }; },
  }, timer.schedule);
  runner.schedule(scriptPreviewInput(form("1"), scripts, "editor")!, (values) => results.push(values), fail);
  runner.schedule(scriptPreviewInput(form("2"), scripts, "editor")!, (values) => results.push(values), fail);
  assert.deepEqual(timer.delays, [SCRIPT_RECOMPUTE_DELAY, SCRIPT_RECOMPUTE_DELAY]);
  assert.equal(requests.length, 0);
  timer.tick(); await settle();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].customer, "9223372036854775807");
  assert.equal(requests[0].instant, "2026-10-15T09:30:00+02:00");
  assert.deepEqual(results, [{ total: "2" }]);
});

test("local edits reuse hydration but link edits refresh it", async () => {
  const linked = [{ ...scripts[0], dependencies: [{ targetTable: "customers", linkColumn: "customer", nameInScript: "customer", kind: { kind: "columnAccess" as const, column: "bonus" } }] }];
  const timer = clock();
  let loads = 0;
  const runner = new ComputedScriptRunner({ prepare: async () => String(++loads), calculate: async () => ({ total: "2" }) }, timer.schedule);
  runner.schedule(scriptPreviewInput(form("1"), linked, "editor")!, () => {}, fail);
  timer.tick(); await settle();
  runner.schedule(scriptPreviewInput(form("2"), linked, "editor")!, () => {}, fail);
  timer.tick(); await settle();
  assert.equal(loads, 1);
  const next = form("2"); next.values[2] = "9";
  runner.schedule(scriptPreviewInput(next, linked, "editor")!, () => {}, fail);
  timer.tick(); await settle();
  assert.equal(loads, 2);
});

test("aggregate snapshots refresh when row inputs change", () => {
  const aggregate = [{ ...scripts[0], dependencies: [{ targetTable: "items", linkColumn: "", nameInScript: "items", kind: { kind: "relatedAggregate" as const, operation: 1 as const, column: "price", viaTable: "invoice" } }] }];
  assert.notEqual(scriptPreviewInput(form("1"), aggregate, "editor")!.hydrationKey, scriptPreviewInput(form("2"), aggregate, "editor")!.hydrationKey);
});

test("late calculations cannot overwrite a newer edit", async () => {
  const timer = clock();
  const old = deferred<Record<string, string>>();
  const latest = deferred<Record<string, string>>();
  const results: Record<string, string>[] = [];
  const runner = new ComputedScriptRunner({ prepare: async () => "snapshot", calculate: async (_, values) => values.amount === "1" ? old.promise : latest.promise }, timer.schedule);
  runner.schedule(scriptPreviewInput(form("1"), scripts, "editor")!, (values) => results.push(values), fail);
  timer.tick(); await settle();
  runner.schedule(scriptPreviewInput(form("2"), scripts, "editor")!, (values) => results.push(values), fail);
  timer.tick(); await settle();
  latest.resolve({ total: "3" }); await settle();
  old.resolve({ total: "2" }); await settle();
  assert.deepEqual(results, [{ total: "3" }]);
});

test("leaving an editor suppresses in-flight values and errors", async () => {
  const timer = clock();
  const pending = deferred<Record<string, string>>();
  const runner = new ComputedScriptRunner({ prepare: async () => "snapshot", calculate: () => pending.promise }, timer.schedule);
  runner.schedule(scriptPreviewInput(form(), scripts, "editor")!, () => assert.fail("stale values"), () => assert.fail("stale error"));
  timer.tick(); await settle();
  runner.cancel(); pending.reject(new Error("old failure")); await settle();
});

test("leaving a field flushes its pending calculation once", async () => {
  const timer = clock();
  let calculations = 0;
  const runner = new ComputedScriptRunner({ prepare: async () => "snapshot", calculate: async () => { calculations++; return { total: "2" }; } }, timer.schedule);
  runner.schedule(scriptPreviewInput(form(), scripts, "editor")!, () => {}, fail);
  runner.flush(); await settle(); timer.tick(); await settle();
  assert.equal(calculations, 1);
});

test("results apply atomically to computed fields without replacing the baseline", () => {
  const original = form();
  const input = scriptPreviewInput(original, scripts, "editor")!;
  const next = applyScriptPreview(original, scripts, "editor", input, { total: "2" });
  assert.equal(next.values[0], "1");
  assert.equal(next.values[1], "2");
  assert.equal(original.values[1], "");
  assert.equal(next.baselineValues, original.baselineValues);
  assert.equal(scriptPreviewInput(next, scripts, "editor")!.key, input.key);
  assert.throws(() => applyScriptPreview(original, scripts, "editor", input, {}));
  assert.throws(() => applyScriptPreview(original, scripts, "editor", input, { total: "2", amount: "99" }));
  assert.equal(original.values[0], "1");
});

test("navigation, row reloads and newer inputs reject old results", () => {
  const input = scriptPreviewInput(form(), scripts, "editor")!;
  for (const next of [form("2"), { ...form(), id: "43" }, { ...form(), rowRevision: 4 }]) {
    assert.equal(applyScriptPreview(next, scripts, "editor", input, { total: "2" }), next);
  }
  const reloaded = form();
  assert.equal(applyScriptPreview(reloaded, scripts, "reloaded", input, { total: "2" }), reloaded);
});

test("a partial calculation is an error and publishes no values", async () => {
  const timer = clock();
  const errors: unknown[] = [];
  const runner = new ComputedScriptRunner({ prepare: async () => "snapshot", calculate: async () => ({}) }, timer.schedule);
  runner.schedule(scriptPreviewInput(form(), scripts, "editor")!, () => assert.fail("partial values"), (error) => errors.push(error));
  timer.tick(); await settle();
  assert.equal(errors.length, 1);
});

test("obsolete hydration cannot replace the current row snapshot", async () => {
  const timer = clock();
  const old = deferred<string>();
  const seen: string[] = [];
  const runner = new ComputedScriptRunner({
    prepare: (input) => input.rowId === "42" ? old.promise : Promise.resolve("current snapshot"),
    calculate: async (snapshot) => { seen.push(snapshot); return { total: "2" }; },
  }, timer.schedule);
  runner.schedule(scriptPreviewInput(form(), scripts, "editor")!, () => assert.fail("old row"), fail);
  timer.tick(); await settle();
  runner.schedule(scriptPreviewInput({ ...form(), id: "43" }, scripts, "editor")!, () => {}, fail);
  timer.tick(); await settle();
  old.resolve("old snapshot"); await settle();
  assert.deepEqual(seen, ["current snapshot"]);
});

test("column aliases matching object properties remain unchanged", () => {
  const original = form();
  original.fields[0] = { ...original.fields[0], dataKey: "toString" };
  const input = scriptPreviewInput(original, scripts, "editor")!;
  assert.equal(applyScriptPreview(original, scripts, "editor", input, { total: "2" }).values[0], "1");
});
