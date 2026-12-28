import assert from "node:assert/strict";
import test from "node:test";
import { blankEditorTemplate, emptyEditorLine } from "./postingTemplateEditor.ts";
import { postingInputChanges, postingTemplateEdited, watchTemplateCopy } from "./postingTemplateDraft.ts";

test("closing a posting template ignores late copies and failures after reopening", async () => {
  const results: unknown[] = [];
  const old = blankEditorTemplate();
  const fresh = { ...old, name: "Current" };
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const slow = wait.then(() => old);
  const failure = wait.then(() => { throw new Error("Old source"); });
  const close = watchTemplateCopy(slow, result => results.push(result));
  const cancel = watchTemplateCopy(failure, result => results.push(result));
  close();
  cancel();
  watchTemplateCopy(Promise.resolve(fresh), result => results.push(result));
  release();
  await Promise.allSettled([slow, failure]);
  assert.deepEqual(results, [{ copy: fresh }]);
});

test("posting templates compare edits with the last successful copy or blank draft", () => {
  const blank = blankEditorTemplate();
  const copy = blankEditorTemplate();
  copy.lines[0].account = "518";
  assert.equal(postingTemplateEdited(blank, copy), true);
  assert.equal(postingTemplateEdited(copy, { ...copy, name: "Expenses" }), true);
  assert.equal(postingTemplateEdited(copy, { ...copy, lines: [...copy.lines, emptyEditorLine("credit")] }), true);
  const current = structuredClone(copy);
  current.lines[1].amount = { kind: "rate", rate: "0.3" };
  assert.equal(postingTemplateEdited(copy, current), true);
  current.lines[1].amount = { kind: "rest" };
  assert.equal(postingTemplateEdited(copy, current), false);
  assert.equal(postingTemplateEdited(blank, blankEditorTemplate()), false);
});

test("switching posting templates protects only the inputs lost while closing protects the whole entry", () => {
  const initial = "2026-03-29";
  assert.deepEqual(postingInputChanges(initial, "", initial, { account: "" }), { switching: false, closing: false });
  assert.deepEqual(postingInputChanges(initial, "INV-4", initial, {}), { switching: false, closing: true });
  assert.deepEqual(postingInputChanges(initial, "", "", {}), { switching: false, closing: true });
  assert.deepEqual(postingInputChanges(initial, "", initial, { amount: "0" }), { switching: true, closing: true });
});
