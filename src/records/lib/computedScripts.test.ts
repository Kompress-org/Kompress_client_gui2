import assert from "node:assert/strict";
import test from "node:test";
import type { FormStateShape } from "./state.ts";
import type { FormTableScript } from "./scripts.ts";
import { applyCopiedValue, applyScriptPreview, hasManualValue, initializeValueOverrides, keepCleanAfterPreview, markManualValue, resetValueOverride, ComputedScriptRunner, SCRIPT_RECOMPUTE_DELAY, pendingValueModes, valueOverridesFromResponse, scriptPreviewInput, overrideWriteData, recordSaveInputs, showsOverride } from "./computedScripts.ts";

import { loadSource } from "../../shared/test/loadSource.ts";
import { ScriptEnforcement } from "../../scripts/lib/scriptEnforcement.ts";

const { clearDependentScriptFields } = loadSource("records/lib/scripts") as typeof import("./scripts.ts");
const { applyCarryMappings, applyFilterLockedValues, markAutofilled, setFieldValue, recomputeUnsavedChanges, hasUserEdits, hasUnsavedChangesBeyondFilterLock } = loadSource("records/lib/state") as typeof import("./state.ts");
const { applyLinkedSourceValues } = loadSource("records/lib/linkVersions") as typeof import("./linkVersions.ts");

const scripts: FormTableScript[] = [{
  id: "1", targetColumn: "total", targetColumnType: "INT", script: "(+ @amount 1)", description: "", displayEquation: "",
  clientEvaluable: true, enforcement: 0,
  dependencies: [{ targetTable: "invoice", linkColumn: "", nameInScript: "invoice", kind: { kind: "columnAccess", column: "amount" } }],
}];

function form(amount = "1"): FormStateShape {
  const fields = ["amount", "total", "customer", "instant"].map((key) => ({
    originalDisplayName: key, displayName: key, dataKey: key, dataType: key === "instant" ? "INSTANT" : "INT",
    isLink: key === "customer", isComputed: key === "total",
  }));
  return {
    profileName: "finance", ownerProfile: "finance", tableName: "invoice", id: "42", rowRevision: "3",
    fields, values: [amount, "", "9223372036854775807", "2026-10-15T09:30:00+02:00"], baselineValues: ["1", "2", "7", ""],
    hasUnsavedChanges: true, isGlobal: false, totalCount: 1, currentPosition: 1, activeFilter: null,
    stickyValues: {}, lastRowValues: {}, linkDisplayMap: {},
    carry: { effective: [], defaults_changed: false },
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

test("accepting newer values of the same linked record loads the preview again", async () => {
  const linked = [{ ...scripts[0], dependencies: [{ targetTable: "customers", linkColumn: "customer", nameInScript: "customer", kind: { kind: "columnAccess" as const, column: "bonus" } }] }];
  const id = "9223372036854775807";
  const prepared: unknown[] = [];
  const timer = clock();
  const runner = new ComputedScriptRunner({
    prepare: async (input) => { prepared.push(input.acceptedLinks); return "snapshot"; },
    calculate: async () => ({ total: "2" }),
  }, timer.schedule);
  const show = async (accepted: Parameters<typeof scriptPreviewInput>[3], amount = "1") => {
    runner.schedule(scriptPreviewInput(form(amount), linked, "editor", accepted)!, () => {}, fail);
    timer.tick(); await settle();
  };
  await show({});
  // Neighbouring revisions are one number in JavaScript.
  await show({ customer: { id, revision: "9007199254740992" } });
  await show({ customer: { id, revision: "9007199254740993" } });
  assert.deepEqual(prepared, [{}, { customer: { id, revision: "9007199254740992" } }, { customer: { id, revision: "9007199254740993" } }]);
  // The same acceptance is loaded once, whatever else is typed.
  await show({ customer: { id, revision: "9007199254740993" } }, "2");
  assert.equal(prepared.length, 3);
  await show({}, "2");
  assert.equal(prepared.length, 4);
});

test("an accepted link counts only while the field points at its record", () => {
  const accepted = { customer: { id: "9223372036854775807", revision: "7" } };
  const chosen = scriptPreviewInput(form(), scripts, "editor")!;
  const reviewed = scriptPreviewInput(form(), scripts, "editor", accepted)!;
  assert.deepEqual(chosen.acceptedLinks, {});
  assert.deepEqual(reviewed.acceptedLinks, accepted);
  assert.notEqual(reviewed.key, chosen.key);
  const moved = form(); moved.values[2] = "9";
  assert.deepEqual(scriptPreviewInput(moved, scripts, "editor", accepted)!.acceptedLinks, {});
  // The result belongs to the values it was calculated with.
  assert.notEqual(applyScriptPreview(form(), scripts, "editor", reviewed, { total: "5" }).values[1], "");
  assert.deepEqual(applyScriptPreview(moved, scripts, "editor", reviewed, { total: "5" }), moved);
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
  for (const next of [form("2"), { ...form(), id: "43" }, { ...form(), rowRevision: "4" as const }]) {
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

const overridableScripts: FormTableScript[] = [{
  ...scripts[0],
  enforcement: ScriptEnforcement.Overridable,
  dependencies: [{ targetTable: "cards", linkColumn: "customer", nameInScript: "card", kind: { kind: "columnAccess", column: "price" } }],
}];

function overridableForm(amount = "1") {
  const current = form(amount);
  current.fields[1] = { ...current.fields[1], isComputed: false, overridableScript: true };
  return current;
}

test("a changed dependency recalculates a link and leaves a manual one untouched", () => {
  const current = overridableForm();
  current.fields[1].isLink = true;
  current.values[1] = "15";
  initializeValueOverrides(current, overridableScripts, { value_overrides: [] });
  clearDependentScriptFields(current, 2, overridableScripts);
  const input = scriptPreviewInput(current, overridableScripts, "editor")!;
  const updated = applyScriptPreview(current, overridableScripts, "editor", input, { total: "16" });
  assert.equal(updated.values[1], "16");
  assert.deepEqual(overrideWriteData({}, updated), {});
  initializeValueOverrides(updated, overridableScripts, { value_overrides: [
    { column: "total", source: 1, expected_value: "16", actual_value: "16", overridden_at: "" },
  ] });
  clearDependentScriptFields(updated, 2, overridableScripts);
  assert.deepEqual(overrideWriteData({}, updated), {});
  assert.equal(updated.values[1], "16");

  const ordinary = overridableForm();
  initializeValueOverrides(ordinary, overridableScripts, { value_overrides: [] });
  clearDependentScriptFields(ordinary, 2, overridableScripts);
  const recomputed = applyScriptPreview(ordinary, overridableScripts, "editor",
    scriptPreviewInput(ordinary, overridableScripts, "editor")!, { total: "16" });
  assert.equal(recomputed.values[1], "16");
  assert.deepEqual(overrideWriteData({}, recomputed), {});
});

test("an unrelated edit preserves an override and passes it into the downstream preview", () => {
  const current = overridableForm();
  current.values[1] = "9.00";
  markManualValue(current, 1);
  current.values[0] = "3";
  clearDependentScriptFields(current, 0, overridableScripts);
  const input = scriptPreviewInput(current, overridableScripts, "editor")!;
  assert.deepEqual(input.overridden, ["total"]);
  assert.equal(input.rowData.total, "9.00");
  const calculated = applyScriptPreview(current, overridableScripts, "editor", input, { total: "2.00" });
  assert.equal(calculated.values[1], "9.00");
  assert.equal(calculated.valueOverrides?.total.expected, "2.00");
});

test("changing a dependency updates the suggestion and keeps the manual value until reset", () => {
  const current = overridableForm();
  current.values[1] = "9.00";
  markManualValue(current, 1);
  current.values[2] = "8";
  clearDependentScriptFields(current, 2, overridableScripts);
  const input = scriptPreviewInput(current, overridableScripts, "editor")!;
  assert.deepEqual(input.overridden, ["total"]);
  const updated = applyScriptPreview(current, overridableScripts, "editor", input, { total: "4.00" });
  assert.equal(updated.values[1], "9.00");
  resetValueOverride(updated, 1);
  assert.equal(updated.values[1], "4.00");
});

test("pinning and resetting the same amount are distinct writes even when a formula catches up", () => {
  const current = overridableForm();
  current.values[1] = "15";
  current.baselineValues = [...current.values];
  initializeValueOverrides(current, overridableScripts, { value_overrides: [] });
  markManualValue(current, 1);
  const input = scriptPreviewInput(current, overridableScripts, "editor")!;
  const pinned = applyScriptPreview(current, overridableScripts, "editor", input, { total: "15" });
  recomputeUnsavedChanges(pinned);
  assert.equal(pinned.hasUnsavedChanges, true);
  assert.equal(hasManualValue(pinned.valueOverrides?.total), true);
  assert.deepEqual(overrideWriteData({ total: "15" }, pinned), { total: { mode: "manual", value: "15" } });
  initializeValueOverrides(pinned, overridableScripts, { value_overrides: [
    { column: "total", source: 1, expected_value: "15", actual_value: "15", overridden_at: "2026-12-01T10:00:00Z" },
  ] });
  recomputeUnsavedChanges(pinned);
  assert.equal(pinned.hasUnsavedChanges, false);
  resetValueOverride(pinned, 1);
  recomputeUnsavedChanges(pinned);
  assert.equal(pinned.hasUnsavedChanges, true);
  assert.deepEqual(overrideWriteData({}, pinned), { total: { mode: "automatic" } });
});

test("reset immediately restores the expected value from a stored warning", () => {
  const current = overridableForm();
  current.values[1] = "9.00";
  initializeValueOverrides(current, overridableScripts, {
    value_overrides: [{ column: "total", source: 1, expected_value: "2.00", actual_value: "9.00", overridden_at: "2026-11-21T00:00:00Z" }],
  });
  resetValueOverride(current, 1);
  assert.equal(current.values[1], "2.00");
  assert.equal(current.valueOverrides?.total.intent, "reset");
});

test("downstream preview consumes the override while calculating its own target", async () => {
  const current = overridableForm("3");
  current.fields = [...current.fields, { ...current.fields[1], dataKey: "line_value" }];
  current.values = [...current.values, ""];
  current.values[1] = "9";
  markManualValue(current, 1);
  const chainedScripts = [...overridableScripts, { ...scripts[0], targetColumn: "line_value" }];
  const input = scriptPreviewInput(current, chainedScripts, "editor")!;
  const runner = new ComputedScriptRunner({
    prepare: async () => "snapshot",
    calculate: async (_, row, pinned) => {
      assert.deepEqual(pinned, ["total"]);
      return { total: "2", line_value: String(Number(row.total) * Number(row.amount)) };
    },
  });
  const updates = await new Promise<Record<string, string>>((resolve, reject) => {
    runner.schedule(input, resolve, reject, 0);
  });
  const next = applyScriptPreview(current, chainedScripts, "editor", input, updates);
  assert.equal(next.values[1], "9");
  assert.equal(next.values[4], "27");
});

test("loaded non-overridden fields stay preserved without showing a false warning when source drifts", () => {
  const current = overridableForm();
  current.values[1] = "10.00";
  initializeValueOverrides(current, overridableScripts, { value_overrides: [] });
  assert.equal(hasManualValue(current.valueOverrides?.total), false);
  const input = scriptPreviewInput(current, overridableScripts, "editor")!;
  const afterDrift = applyScriptPreview(current, overridableScripts, "editor", input, { total: "12.00" });
  assert.equal(afterDrift.values[1], "10.00");
  assert.equal(hasManualValue(afterDrift.valueOverrides?.total), false);
  // Editing the field transitions it into an active override against the live calculation.
  afterDrift.values[1] = "9.00";
  markManualValue(afterDrift, 1);
  assert.equal(hasManualValue(afterDrift.valueOverrides?.total), true);
  assert.equal(afterDrift.valueOverrides?.total.expected, "12.00");
});

test("stored historical override keeps its recorded expected value while reset restores live calculation", () => {
  const current = overridableForm();
  current.values[1] = "9.00";
  initializeValueOverrides(current, overridableScripts, {
    value_overrides: [{ column: "total", source: 1, expected_value: "10.00", actual_value: "9.00", overridden_at: "2026-11-21T00:00:00Z" }],
  });
  const input = scriptPreviewInput(current, overridableScripts, "editor")!;
  const afterDrift = applyScriptPreview(current, overridableScripts, "editor", input, { total: "12.00" });
  assert.equal(afterDrift.valueOverrides?.total.expected, "10.00");
  assert.equal(hasManualValue(afterDrift.valueOverrides?.total), true);
  resetValueOverride(afterDrift, 1);
  assert.equal(afterDrift.values[1], "12.00");
  assert.equal(afterDrift.valueOverrides?.total.intent, "reset");
});

test("a newer calculation on a row without edits keeps it without edits", () => {
  const clean = { ...form(), values: ["1", "2", "7", ""], hasUnsavedChanges: false };
  const input = scriptPreviewInput(clean, scripts, "editor")!;
  const next = applyScriptPreview(clean, scripts, "editor", input, { total: "5" });
  keepCleanAfterPreview(clean, next);
  assert.equal(next.values[1], "5");
  assert.deepEqual(next.baselineValues, ["1", "5", "7", ""]);
  assert.deepEqual(clean.baselineValues, ["1", "2", "7", ""]);
});

test("a calculation on an edited row leaves its baseline alone", () => {
  const edited = form("4");
  const input = scriptPreviewInput(edited, scripts, "editor")!;
  const next = applyScriptPreview(edited, scripts, "editor", input, { total: "5" });
  keepCleanAfterPreview(edited, next);
  assert.equal(next.baselineValues, edited.baselineValues);
});

test("a clean row adopts only read-only calculated fields", () => {
  const clean = { ...form(), values: ["1", "2", "7", ""], hasUnsavedChanges: false };
  const next = { ...clean, values: ["3", "5", "7", ""] };
  keepCleanAfterPreview(clean, next);
  assert.deepEqual(next.baselineValues, ["1", "5", "7", ""]);
});

test("an overridable script calculating 0 on a clean new row adopts it into baseline and autofilled", () => {
  const clean: FormStateShape = {
    ...form(""),
    id: "",
    fields: form("").fields.map((field) => field.dataKey === "total"
      ? { ...field, isComputed: false, overridableScript: true } : field),
    values: ["", "", "", ""],
    baselineValues: ["", "", "", ""],
    autofilledValues: ["", "", "", ""],
    hasUnsavedChanges: false,
  };
  const input = scriptPreviewInput(clean, overridableScripts, "editor")!;
  const updates = { total: "0" };
  const next = applyScriptPreview(clean, overridableScripts, "editor", input, updates);
  keepCleanAfterPreview(clean, next, updates);
  assert.equal(next.values[1], "0");
  assert.deepEqual(next.baselineValues, ["", "0", "", ""]);
  assert.deepEqual(next.autofilledValues, ["", "0", "", ""]);
  assert.deepEqual(clean.autofilledValues, ["", "", "", ""]);
});

test("a strict or overridable script calculating 0 on an autofilled new row keeps it free of user edits", () => {
  const autofilled: FormStateShape = {
    ...form(""),
    id: "",
    fields: form("").fields.map((field) => field.dataKey === "total"
      ? { ...field, isComputed: false, overridableScript: true } : field),
    values: ["", "", "7", ""],
    baselineValues: ["", "", "", ""],
    autofilledValues: ["", "", "7", ""],
    hasUnsavedChanges: true,
  };
  const input = scriptPreviewInput(autofilled, overridableScripts, "editor")!;
  const updates = { total: "0" };
  const next = applyScriptPreview(autofilled, overridableScripts, "editor", input, updates);
  keepCleanAfterPreview(autofilled, next, updates);
  assert.equal(next.values[1], "0");
  assert.deepEqual(next.baselineValues, ["", "0", "", ""]);
  assert.deepEqual(next.autofilledValues, ["", "0", "7", ""]);
});

function copiedForm(): FormStateShape {
  const state = form();
  state.fields[1] = { ...state.fields[1], isComputed: false, linkedValue: { linkColumn: "customer", sourceColumn: "total", overridable: true } };
  state.values[1] = "2";
  return state;
}

test("save sends edits and explicit overrides without strict previews or unchanged fields", () => {
  const state = form();
  state.fields[0].overridableScript = true;
  state.values = ["7", "14", "7", ""];
  state.baselineValues = ["7", "10", "7", "2026-10-15T09:30:00+02:00"];
  markManualValue(state, 0);
  const payload = () => overrideWriteData(recordSaveInputs(state, state.baselineValues, () => false), state);
  assert.deepEqual(payload(), { amount: { mode: "manual", value: "7" }, instant: "" });
  state.id = "";
  assert.deepEqual(payload(), { amount: { mode: "manual", value: "7" }, customer: "7" });
});

test("save sends an amount and its row currency together", () => {
  const state = form();
  state.fields[0].currencyColumn = "unit";
  state.fields[3].dataKey = "unit";
  state.values = ["5.25", "10.50", "7", "EUR"];
  state.baselineValues = ["5.00", "10.00", "7", "EUR"];
  const payload = () => overrideWriteData(recordSaveInputs(state, state.baselineValues, () => false), state);
  assert.deepEqual(payload(), { amount: "5.25", unit: "EUR" });
  state.values = ["5.00", "10.00", "7", "CZK"];
  assert.deepEqual(payload(), { amount: "5.00", unit: "CZK" });
  state.values = ["5.00", "10.00", "8", "EUR"];
  assert.deepEqual(payload(), { customer: "8" });
});

for (const kind of ["sourceCurrency", "sourcedCurrency"] as const) {
  test(`changing ${kind} sends the existing amounts even when their digits stay the same`, () => {
    const state = form();
    state.fields[0].currencyColumn = "unit";
    state.fields[1].currencyColumn = "unit";
    state.fields[3] = { ...state.fields[3], dataKey: "unit", isComputed: true, [kind]: true };
    state.baselineValues = ["5.00", "10.00", "7", "EUR"];
    state.values = ["5.00", "10.00", "8", "CZK"];
    const payload = () => recordSaveInputs(state, state.baselineValues, (index) => index === 3);
    assert.deepEqual(payload(), { customer: "8", amount: "5.00", unit: "CZK" });
    state.values[3] = "EUR";
    assert.deepEqual(payload(), { customer: "8" });
    state.baselineValues[3] = "";
    assert.deepEqual(payload(), { customer: "8", amount: "5.00", unit: "EUR" });
  });

  test(`filling ${kind} on a new record leaves an untouched amount for the server to fill`, () => {
    const state = form();
    state.id = "";
    state.fields[0].currencyColumn = "unit";
    state.fields[3] = { ...state.fields[3], dataKey: "unit", isComputed: true, [kind]: true };
    state.values = ["", "", "8", "CZK"];
    assert.deepEqual(recordSaveInputs(state, [], () => false), { customer: "8" });
  });
}

test("a duplicate also sends the fields the user cleared", () => {
  const state = form();
  state.id = "";
  state.duplicateSource = { id: "42", revision: "1" };
  state.values = ["", "", "7", ""];
  assert.deepEqual(recordSaveInputs(state, state.baselineValues, () => false), { amount: "", customer: "7", instant: "" });
});

test("automatic values are requested on create and omitted on edit for either source", () => {
  const state = copiedForm();
  state.fields[0] = { ...state.fields[0], overridableScript: true };
  state.id = "";
  assert.deepEqual(overrideWriteData({ amount: "1", total: "2", customer: "7" }, state), {
    amount: { mode: "automatic" }, total: { mode: "automatic" }, customer: "7",
  });
  state.id = "42";
  initializeValueOverrides(state, [{ ...overridableScripts[0], targetColumn: "amount" }], { value_overrides: [] });
  assert.deepEqual(overrideWriteData({ amount: "1", total: "2", customer: "7" }, state), { customer: "7" });
});

test("override sources must be explicit and known on both record and row responses", () => {
  const warning = { column: "total", expected_value: "2", actual_value: "5", overridden_at: "2026-10-15T09:30:00Z" };
  for (const source of [undefined, 0, 4]) {
    assert.throws(() => valueOverridesFromResponse({ row: { value_overrides: [{ ...warning, source: source as number }] } }), /Invalid override source/);
  }
  assert.equal(valueOverridesFromResponse({ value_overrides: [{ ...warning, source: 1 }] }).total.overriddenAt, warning.overridden_at);
  const actor = "3b871929-607f-43e3-bf55-13f319f51249";
  const copied = valueOverridesFromResponse({ row: { value_overrides: [{ ...warning, source: 2, overridden_by: actor }] } });
  assert.equal(copied.total.overriddenAt, warning.overridden_at);
  assert.equal(copied.total.overriddenBy, actor);
  const rate = valueOverridesFromResponse({ value_overrides: [{ ...warning, source: 3 }] });
  assert.equal(rate.total.overriddenAt, warning.overridden_at);
});

test("explicit carry and locked assignments on new rows choose a mode without pinning hydration", () => {
  const state = copiedForm();
  state.id = "";
  state.fields[0] = { ...state.fields[0], overridableScript: true };
  applyCopiedValue(state, 1, "2");
  assert.deepEqual(overrideWriteData({}, state).total, { mode: "automatic" });
  state.activeFilter = { freeQuery: "", lockedValues: { total: "2" } };
  applyFilterLockedValues(state);
  applyCarryMappings(state, { amount: { rule: "copy", source: "from" } }, { from: "1" });
  markAutofilled(state);
  assert.equal(hasUserEdits(state), false);
  assert.deepEqual(overrideWriteData({}, state), { amount: { mode: "manual", value: "1" }, total: { mode: "manual", value: "2" } });
  applyCarryMappings(state, { amount: { rule: "clear" } }, {});
  assert.deepEqual(overrideWriteData({}, state).amount, { mode: "automatic" });
});

test("a stored copied override survives changes to the underlying copy without rewriting the manual value", () => {
  const state = copiedForm();
  state.values[1] = "5";
  state.baselineValues = [...state.values];
  initializeValueOverrides(state, [], { value_overrides: [{ column: "total", expected_value: "2", actual_value: "5", overridden_at: "", source: 2 }] });
  assert.equal(applyCopiedValue(state, 1, "3"), true);
  assert.deepEqual(state.valueOverrides?.total, { intent: "omitted", baseline: "manual", expected: "3", actual: "5", savedExpected: "2" });
  assert.deepEqual(overrideWriteData({}, state), {});
  state.values[1] = "6";
  markManualValue(state, 1);
  assert.deepEqual(overrideWriteData({}, state), { total: { mode: "manual", value: "6" } });
  resetValueOverride(state, 1);
  assert.equal(state.values[1], "3");
  assert.deepEqual(overrideWriteData({}, state), { total: { mode: "automatic" } });
});

test("switching products preserves a manual value and reselecting the original restores its own saved copy", () => {
  const state = copiedForm();
  state.values[1] = "5";
  state.baselineValues = [...state.values];
  initializeValueOverrides(state, [], { value_overrides: [{ column: "total", expected_value: "2", actual_value: "5", overridden_at: "", source: 2 }] });
  const original = state.values[2];
  applyLinkedSourceValues(state, "customer", { total: "3" });
  assert.equal(state.valueOverrides?.total.expected, "2");
  setFieldValue(state, 2, "8", true);
  applyLinkedSourceValues(state, "customer", { total: "4" });
  assert.equal(state.values[1], "5");
  assert.equal(state.valueOverrides?.total.expected, "4");
  assert.deepEqual(overrideWriteData({}, state), {});
  setFieldValue(state, 2, original, true);
  applyLinkedSourceValues(state, "customer", { total: "3" });
  assert.equal(state.values[1], "5");
  assert.equal(state.valueOverrides?.total.expected, "2");
  assert.equal(state.hasUnsavedChanges, false);
});

test("resetting a manual copy equal to the saved value still removes the override", () => {
  const state = copiedForm();
  state.baselineValues = [...state.values];
  initializeValueOverrides(state, [], { value_overrides: [{ column: "total", expected_value: "2", actual_value: "2", overridden_at: "", source: 2 }] });
  resetValueOverride(state, 1);
  recomputeUnsavedChanges(state);
  assert.equal(state.hasUnsavedChanges, true);
  assert.deepEqual(overrideWriteData({}, state), { total: { mode: "automatic" } });
});

test("typing the copied value back leaves nothing overridden and nothing to save", () => {
  for (const id of ["42", ""]) {
    const state = copiedForm();
    state.id = id;
    initializeValueOverrides(state, [], { value_overrides: [] });
    state.baselineValues = [...state.values];
    state.autofilledValues = [...state.values];
    setFieldValue(state, 1, "29", true);
    markManualValue(state, 1);
    recomputeUnsavedChanges(state);
    assert.ok(showsOverride(state.fields[1], state.valueOverrides?.total));
    assert.ok(hasUserEdits(state));
    setFieldValue(state, 1, "2", true);
    markManualValue(state, 1);
    recomputeUnsavedChanges(state);
    assert.equal(hasManualValue(state.valueOverrides?.total), false);
    assert.equal(state.hasUnsavedChanges, false);
    assert.deepEqual(pendingValueModes(state.fields, state.valueOverrides!), []);
    assert.deepEqual(overrideWriteData({}, state), { total: { mode: "automatic" } });
    assert.equal(applyCopiedValue(state, 1, "3"), false);
  }
});

test("typing the copied value over a stored override releases it", () => {
  const state = copiedForm();
  state.values[1] = "5";
  state.baselineValues = [...state.values];
  initializeValueOverrides(state, [], { value_overrides: [{ column: "total", expected_value: "2", actual_value: "5", overridden_at: "", source: 2 }] });
  setFieldValue(state, 1, "2", true);
  markManualValue(state, 1);
  recomputeUnsavedChanges(state);
  assert.equal(state.valueOverrides?.total.intent, "reset");
  assert.equal(state.hasUnsavedChanges, true);
  assert.deepEqual(overrideWriteData({}, state), { total: { mode: "automatic" } });
  setFieldValue(state, 1, "5", true);
  markManualValue(state, 1);
  recomputeUnsavedChanges(state);
  assert.ok(showsOverride(state.fields[1], state.valueOverrides?.total));
  assert.equal(state.hasUnsavedChanges, false);
});

test("a copied value is compared by its type and calculated values keep their manual choice", () => {
  const typed = (dataType: string, copied: string, value: string) => {
    const state = copiedForm();
    state.fields[1].dataType = dataType;
    state.values[1] = copied;
    initializeValueOverrides(state, [], { value_overrides: [] });
    state.values[1] = value;
    markManualValue(state, 1);
    assert.equal(state.values[1], value);
    return hasManualValue(state.valueOverrides?.total);
  };
  for (const [dataType, copied, same, other] of [
    ["NUMERIC", "10.50", "10.5", "10.55"], ["NUMERIC", "10", "10.00", "100"], ["TEXT", "1.10", "1.10", "1.1"],
    ["TEXT", "sarza", "sarza", "Sarza"], ["TEXT", "", "", "sarza"], ["TEXT", "sarza", "sarza", ""],
    ["BOOLEAN", "false", "false", ""], ["DATE", "2026-12-31", "2026-12-31", "2026-12-30"], ["BIGINT", "7", "7", "70"],
  ]) {
    assert.equal(typed(dataType, copied, same), false, `${dataType} ${same}`);
    assert.equal(typed(dataType, copied, other), true, `${dataType} ${other}`);
  }
  const calculated = overridableForm();
  calculated.valueOverrides = { total: { intent: "omitted", baseline: "automatic", expected: "2", liveExpected: "2" } };
  calculated.values[1] = "2";
  markManualValue(calculated, 1);
  assert.ok(showsOverride(calculated.fields[1], calculated.valueOverrides.total));
});

test("a manual value that a new source happens to match is not shown as overridden but is kept", () => {
  const state = copiedForm();
  state.values[1] = "5";
  state.baselineValues = [...state.values];
  initializeValueOverrides(state, [], { value_overrides: [{ column: "total", expected_value: "2", actual_value: "5", overridden_at: "", source: 2 }] });
  const shown = () => showsOverride(state.fields[1], state.valueOverrides?.total);
  assert.equal(shown(), true);
  assert.equal(applyCopiedValue(state, 1, "5"), true);
  assert.equal(shown(), false);
  applyCopiedValue(state, 1, "6");
  assert.equal(shown(), true);
  assert.equal(state.values[1], "5");
});

test("a manual clear stays empty across copied source changes until reset", () => {
  for (const manual of [true, false]) {
    const state = copiedForm();
    state.baselineValues = [...state.values];
    initializeValueOverrides(state, [], { value_overrides: manual
      ? [{ column: "total", expected_value: "2", actual_value: "2", overridden_at: "", source: 2 }] : [] });
    state.values[1] = "";
    markManualValue(state, 1);
    assert.deepEqual(overrideWriteData({}, state), { total: { mode: "manual", value: "" } });
    assert.ok(applyCopiedValue(state, 1, "7"));
    assert.equal(state.values[1], "");
    assert.equal(scriptPreviewInput(state, [{ ...scripts[0], targetColumn: "amount" }], "editor")?.rowData.total, "");
    assert.equal(hasManualValue(state.valueOverrides?.total), true);
    resetValueOverride(state, 1);
    assert.equal(state.values[1], "7");
    assert.deepEqual(pendingValueModes(state.fields, state.valueOverrides!), manual ? [
      { column: "total", before: "manual", after: "copied" },
    ] : []);
    assert.deepEqual(overrideWriteData({}, state), { total: { mode: "automatic" } });
  }
});

test("a stored manual blank remains blank on link changes and resets to the new source", () => {
  const state = copiedForm();
  state.values[1] = "";
  state.baselineValues = [...state.values];
  initializeValueOverrides(state, [], { value_overrides: [
    { column: "total", expected_value: "2", actual_value: "", overridden_at: "2026-12-01T10:00:00Z", source: 2 },
  ] });
  setFieldValue(state, 2, "8", true);
  applyLinkedSourceValues(state, "customer", { total: "9" });
  assert.equal(state.values[1], "");
  assert.deepEqual(overrideWriteData({}, state), {});
  resetValueOverride(state, 1);
  assert.equal(state.values[1], "9");
  assert.deepEqual(overrideWriteData({}, state), { total: { mode: "automatic" } });
});

test("stale review preserves a manual blank even when the automatic value is also blank", () => {
  const { reviewStaleSave, applyStaleSaveReview } = loadSource("records/lib/conflict") as typeof import("./conflict.ts");
  for (const state of [copiedForm(), overridableForm()]) {
    const field = state.fields[1];
    const review = reviewStaleSave({
      fields: [field], baselineValues: ["2"], mineValues: [""], serverValues: [""], latestServerRevision: "4",
      mineOverrides: { total: { intent: "manual", baseline: "automatic", actual: "" } },
      serverOverrides: { total: { intent: "omitted", baseline: "automatic", expected: "" } },
    });
    assert.equal(review.fields[0].classification, "divergent");
    const mine = applyStaleSaveReview(review, { total: "mine" });
    assert.ok(mine.ok && mine.hasUnsavedChanges);
    assert.deepEqual(overrideWriteData({}, { ...mine, fields: [field], id: state.id }), { total: { mode: "manual", value: "" } });
  }
});

test("stale review keeps same-value manual edits and drops them when the server wins", () => {
  const { reviewStaleSave, applyStaleSaveReview } = loadSource("records/lib/conflict") as typeof import("./conflict.ts");
  for (const state of [copiedForm(), overridableForm()]) {
    const field = state.fields[1];
    const input = {
      fields: [field], baselineValues: ["2"], mineValues: ["2"], serverValues: ["2"], latestServerRevision: "4",
      mineOverrides: { total: { intent: "manual", baseline: "automatic", actual: "2" } },
      serverOverrides: { total: { intent: "omitted", baseline: "automatic", expected: "2" } },
    } as const;
    const review = reviewStaleSave(input);
    assert.equal(review.fields[0].classification, "mine-only");
    const retry = applyStaleSaveReview(review, {});
    assert.ok(retry.ok);
    assert.ok(retry.hasUnsavedChanges);
    assert.equal(retry.valueOverrides?.total.intent, "manual");
    const conflict = reviewStaleSave({ ...input, serverValues: ["3"] });
    assert.equal(conflict.fields[0].classification, "divergent");
    const server = applyStaleSaveReview(conflict, { total: "server" });
    assert.ok(server.ok);
    assert.equal(server.hasUnsavedChanges, false);
    assert.equal(server.valueOverrides?.total.intent, "omitted");
    const reset = reviewStaleSave({ ...input,
      mineOverrides: { total: { intent: "reset", baseline: "manual" } },
      serverOverrides: { total: { intent: "omitted", baseline: "manual" } },
    });
    const applied = applyStaleSaveReview(reset, {});
    assert.ok(applied.ok && applied.hasUnsavedChanges);
    assert.equal(applied.valueOverrides?.total.intent, "reset");
  }
});
