import assert from "node:assert/strict";
import test from "node:test";
import { displayedStrictValues, saveReviewed, type ScriptDisplay } from "./scriptReview.ts";
import type { FormTableScript } from "./scripts.ts";
import { ScriptEnforcement } from "../../scripts/lib/scriptEnforcement.ts";

const changed = (before: string, after: string) => JSON.stringify({
  kind: "script-review", changes: [{ column: "total", before, after, currency: "EUR" }],
});

test("capture the visible strict preview including a blank, without treating manual choices as assertions", () => {
  const form: ScriptDisplay = {
    fields: ["amount", "total", "discount"].map((dataKey) => ({
      dataKey, displayName: dataKey, originalDisplayName: dataKey, dataType: "money",
      isLink: false, isComputed: dataKey === "total",
    })),
    values: ["50.00", "", "2.00"],
  };
  const script: FormTableScript = {
    targetColumn: "total", clientEvaluable: true, enforcement: ScriptEnforcement.Strict,
    id: 1, targetColumnType: "money", script: "", description: "", displayEquation: "", dependencies: [],
  };
  const displayed = displayedStrictValues(form, [
    script, { ...script, targetColumn: "hidden" },
    { ...script, targetColumn: "discount", enforcement: ScriptEnforcement.Overridable },
  ]);
  form.values[1] = "55.00";
  assert.deepEqual(displayed, { total: "" });
});

test("approval is specific to the exact result and lasts for one save", async () => {
  const displayed = { total: "50.00" };
  const reviews: string[] = [];
  let written = 0;
  const result = await saveReviewed(displayed, async (reviewed) => {
    const current = reviews.length === 0 ? "55.00" : "56.00";
    if (reviewed.total !== current) throw changed(reviewed.total, current);
    written++;
    return current;
  }, async ([change]) => {
    assert.equal(written, 0);
    reviews.push(change.before + " → " + change.after);
    return true;
  });
  assert.equal(result, "56.00");
  assert.equal(written, 1);
  assert.deepEqual(reviews, ["50.00 → 55.00", "55.00 → 56.00"]);
  assert.deepEqual(displayed, { total: "50.00" });
});

test("cancel stops before writing, and a server mismatch can never be approved", async () => {
  let attempts = 0;
  assert.equal(await saveReviewed({ total: "50.00" }, async () => {
    attempts++;
    throw changed("50.00", "55.00");
  }, async () => false), null);
  assert.equal(attempts, 1);
  const mismatch = new Error("strict result mismatch");
  await assert.rejects(saveReviewed({ total: "50.00" }, async () => { throw mismatch; },
    async () => assert.fail("only a local recalculation can be approved")), mismatch);
  assert.equal(await saveReviewed({ total: "50.00" }, async () => "saved",
    async () => assert.fail("matching results need no confirmation")), "saved");
});
