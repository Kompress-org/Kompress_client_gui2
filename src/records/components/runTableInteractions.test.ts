import assert from "node:assert/strict";
import test from "node:test";
import type { InteractionStepOutcome, InteractionStepRequest, RenderedDialog } from "../../interactions/types.ts";
import { MAX_INTERACTION_STEPS, runTableInteractions, type RunTableInteractionsParams } from "./runTableInteractions.ts";

function dialog(id: string, buttons: string[] = ["ok"]): RenderedDialog {
  return {
    id,
    title: `Dialog ${id}`,
    body: "",
    tone: "warning",
    buttons: buttons.map((button) => ({ id: button, label: button, variant: "default" })),
  };
}

/** A step function that answers with `outcomes` in order and records every request. */
function scripted(outcomes: InteractionStepOutcome[]) {
  const requests: InteractionStepRequest[] = [];
  const stepFn = async (request: InteractionStepRequest) => {
    requests.push(request);
    const outcome = outcomes.shift();
    assert.ok(outcome, "the runner stepped more often than expected");
    return outcome;
  };
  return { stepFn, requests };
}

/** A prompt that presses `answers` in order and records the shown dialogs. */
function answering(answers: Array<string | null>) {
  const shown: Array<{ dialog: RenderedDialog; rowLabel: string | null }> = [];
  const promptFn = async (dialog: RenderedDialog, rowLabel: string | null) => {
    shown.push({ dialog, rowLabel });
    assert.ok(answers.length > 0, "the runner showed more dialogs than expected");
    return answers.shift() ?? null;
  };
  return { promptFn, shown };
}

function params(overrides: Partial<RunTableInteractionsParams> & Pick<RunTableInteractionsParams, "stepFn">): RunTableInteractionsParams {
  return {
    rules: [],
    tableName: "Items",
    event: "before_save",
    isNewRow: false,
    columns: [{ name: "Price", field_type: "decimal(10,2)" }],
    values: { Price: "0", Note: "n" },
    originalValues: { Price: "5" },
    promptFn: answering([]).promptFn,
    ...overrides,
  };
}

test("proceeds when no rule stops the save", async () => {
  const { stepFn, requests } = scripted([{ kind: "proceed" }]);
  const result = await runTableInteractions(params({ stepFn }));
  assert.deepEqual(result, { status: "proceed", values: { Price: "0", Note: "n" } });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].tableName, "Items");
  assert.equal(requests[0].event, "before_save");
  assert.equal(requests[0].isNewRow, false);
  assert.deepEqual(requests[0].originalValues, { Price: "5" });
  assert.deepEqual(requests[0].completedRules, []);
  assert.deepEqual(requests[0].choices, {});
  assert.equal(requests[0].pendingChoice, null);
});

test("a pressed button is sent back as the pending choice and the save proceeds", async () => {
  const { stepFn, requests } = scripted([
    { kind: "show_dialog", rule_name: "zero price", dialog: dialog("zero-price", ["save", "fix"]) },
    { kind: "proceed" },
  ]);
  const { promptFn, shown } = answering(["save"]);
  const result = await runTableInteractions(params({ stepFn, promptFn }));
  assert.equal(result.status, "proceed");
  assert.equal(shown.length, 1);
  assert.equal(shown[0].dialog.id, "zero-price");
  assert.equal(shown[0].rowLabel, null);
  assert.deepEqual(requests[1].choices, { "zero-price": "save" });
  assert.deepEqual(requests[1].pendingChoice, { rule_name: "zero price", dialog_id: "zero-price", button_id: "save" });
});

test("a cancel button stops the save and names the field to move to", async () => {
  const { stepFn } = scripted([
    { kind: "show_dialog", rule_name: "zero price", dialog: dialog("zero-price", ["save", "fix"]) },
    { kind: "cancel", rule_name: "zero price", focus_column: "Price" },
  ]);
  const result = await runTableInteractions(params({ stepFn, promptFn: answering(["fix"]).promptFn }));
  assert.deepEqual(result, { status: "cancel", focusColumn: "Price", values: { Price: "0", Note: "n" } });
});

test("a cancel without a field moves nowhere", async () => {
  const { stepFn } = scripted([{ kind: "cancel", rule_name: "r" }]);
  const result = await runTableInteractions(params({ stepFn }));
  assert.equal(result.status, "cancel");
  assert.equal(result.status === "cancel" && result.focusColumn, null);
});

test("dismissing a dialog cancels without stepping again", async () => {
  const { stepFn, requests } = scripted([
    { kind: "show_dialog", rule_name: "zero price", dialog: dialog("zero-price") },
  ]);
  const result = await runTableInteractions(params({ stepFn, promptFn: answering([null]).promptFn }));
  assert.deepEqual(result, { status: "cancel", focusColumn: null, values: { Price: "0", Note: "n" } });
  assert.equal(requests.length, 1);
});

test("filled fields reach the form and the next rule, and the filling rule is completed", async () => {
  const { stepFn, requests } = scripted([
    { kind: "show_dialog", rule_name: "zero price", dialog: dialog("zero-price", ["copy"]) },
    {
      kind: "apply_fields",
      rule_name: "zero price",
      values: [{ column: "Price", value: "7.50" }, { column: "Note", value: "" }],
      next: "proceed",
    },
    { kind: "show_dialog", rule_name: "big order", dialog: dialog("big-order", ["yes"]) },
    { kind: "proceed" },
  ]);
  const applied: unknown[] = [];
  const { promptFn, shown } = answering(["copy", "yes"]);
  const result = await runTableInteractions(params({
    stepFn,
    promptFn,
    onApplyFields: (updates, values) => { applied.push({ updates, values }); },
  }));
  assert.deepEqual(result, { status: "proceed", values: { Price: "7.50", Note: "" } });
  assert.deepEqual(applied, [{
    updates: [{ column: "Price", value: "7.50" }, { column: "Note", value: "" }],
    values: { Price: "7.50", Note: "" },
  }]);
  assert.deepEqual(shown.map((entry) => entry.dialog.id), ["zero-price", "big-order"]);
  // After filling, the rule is completed and no button is pending.
  assert.deepEqual(requests[2].values, { Price: "7.50", Note: "" });
  assert.deepEqual(requests[2].completedRules, ["zero price"]);
  assert.equal(requests[2].pendingChoice, null);
  assert.deepEqual(requests[2].choices, { "zero-price": "copy" });
  // The second rule's button settles it without re-checking the first.
  assert.deepEqual(requests[3].completedRules, ["zero price"]);
  assert.deepEqual(requests[3].pendingChoice, { rule_name: "big order", dialog_id: "big-order", button_id: "yes" });
  assert.deepEqual(requests[3].choices, { "zero-price": "copy", "big-order": "yes" });
});

test("recalculated values returned by onApplyFields are what the next step reads", async () => {
  const { stepFn, requests } = scripted([
    { kind: "apply_fields", rule_name: "fill", values: [{ column: "Price", value: "2" }], next: "proceed" },
    { kind: "proceed" },
  ]);
  const result = await runTableInteractions(params({
    stepFn,
    onApplyFields: async (_updates, values) => ({ ...values, Total: "4" }),
  }));
  assert.deepEqual(requests[1].values, { Price: "2", Note: "n", Total: "4" });
  assert.deepEqual(result, { status: "proceed", values: { Price: "2", Note: "n", Total: "4" } });
});

test("filled fields that stay on the form stop the save with the new values", async () => {
  const { stepFn, requests } = scripted([
    { kind: "apply_fields", rule_name: "fill", values: [{ column: "Price", value: "1.00" }], next: "stay_on_form" },
  ]);
  let appliedCount = 0;
  const result = await runTableInteractions(params({ stepFn, onApplyFields: () => { appliedCount += 1; } }));
  assert.deepEqual(result, { status: "stay_on_form", values: { Price: "1.00", Note: "n" } });
  assert.equal(appliedCount, 1);
  assert.equal(requests.length, 1);
});

test("a button opening another dialog keeps the rule pending until it is settled", async () => {
  const { stepFn, requests } = scripted([
    { kind: "show_dialog", rule_name: "zero price", dialog: dialog("zero-price", ["why", "save"]) },
    { kind: "show_dialog", rule_name: "zero price", dialog: dialog("explain", ["back"]) },
    { kind: "show_dialog", rule_name: "zero price", dialog: dialog("zero-price", ["why", "save"]) },
    { kind: "proceed" },
  ]);
  const { promptFn, shown } = answering(["why", "back", "save"]);
  const result = await runTableInteractions(params({ stepFn, promptFn, rowLabel: "Row 3" }));
  assert.equal(result.status, "proceed");
  assert.deepEqual(shown.map((entry) => entry.dialog.id), ["zero-price", "explain", "zero-price"]);
  assert.ok(shown.every((entry) => entry.rowLabel === "Row 3"));
  assert.deepEqual(requests[2].pendingChoice, { rule_name: "zero price", dialog_id: "explain", button_id: "back" });
  assert.deepEqual(requests[2].completedRules, []);
  assert.deepEqual(requests[3].choices, { "zero-price": "save", explain: "back" });
  assert.deepEqual(requests[3].completedRules, []);
});

test("a block stops the save with its message", async () => {
  const { stepFn } = scripted([{ kind: "block", rule_name: "closed", message: "The period is closed." }]);
  const result = await runTableInteractions(params({ stepFn }));
  assert.deepEqual(result, { status: "block", message: "The period is closed.", values: { Price: "0", Note: "n" } });
});

test("rules that never settle are stopped by the step limit", async () => {
  const requests: InteractionStepRequest[] = [];
  const stepFn = async (request: InteractionStepRequest): Promise<InteractionStepOutcome> => {
    requests.push(request);
    return { kind: "show_dialog", rule_name: "loop", dialog: dialog("again") };
  };
  const promptFn = async () => "ok";
  const result = await runTableInteractions(params({ stepFn, promptFn, loopMessage: "too many steps" }));
  assert.deepEqual(result, { status: "block", message: "too many steps", values: { Price: "0", Note: "n" } });
  assert.equal(requests.length, MAX_INTERACTION_STEPS);
});

test("errors from a step reach the caller", async () => {
  const stepFn = async (): Promise<InteractionStepOutcome> => { throw new Error("no such column"); };
  await assert.rejects(runTableInteractions(params({ stepFn })), /no such column/);
});
