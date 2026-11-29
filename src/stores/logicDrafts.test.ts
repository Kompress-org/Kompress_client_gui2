import assert from "node:assert/strict";
import test from "node:test";
import { ScriptEnforcement } from "../lib/scriptEnforcement.ts";
import { useLogicDrafts, logicDraft } from "./logicDrafts.ts";

test("navigation and table changes preserve independent logic drafts", () => {
  const store = useLogicDrafts.getState();
  const scope = "draft-navigation-test";
  store.selectTable(scope, "main.orders");
  const draft = { script: "(+ @amount 1)", description: "Keep me", displayEquation: "amount + 1", targetColumn: "total", editingScriptId: 12, enforcement: ScriptEnforcement.Overridable };
  store.updateDraft(scope, "main.orders", () => ({ ...draft }));
  store.selectTable(scope, "main.products");
  store.updateDraft(scope, "main.products", (draft) => ({ ...draft, script: "@price" }));
  store.selectTable(scope, "main.orders");
  assert.equal(useLogicDrafts.getState().scopes[scope].selectedTable, "main.orders");
  assert.deepEqual(logicDraft(scope, "main.orders"), draft);
  assert.equal(logicDraft(scope, "main.products").script, "@price");
});

test("clearing one draft does not erase another user's draft", () => {
  const store = useLogicDrafts.getState();
  for (const scope of ["user-a", "user-b"]) {
    store.updateDraft(scope, "main.orders", (draft) => ({ ...draft, script: "@amount" }));
  }
  store.updateDraft("user-a", "main.orders", (draft) => ({ ...draft, script: "", description: "", editingScriptId: null }));
  assert.equal(logicDraft("user-a", "main.orders").script, "");
  assert.equal(logicDraft("user-b", "main.orders").script, "@amount");
});

test("late draft updates do not switch the selected table", () => {
  const store = useLogicDrafts.getState();
  store.selectTable("late", "main.products");
  store.updateDraft("late", "main.orders", (draft) => ({ ...draft, targetColumn: "amount" }));
  assert.equal(useLogicDrafts.getState().scopes.late.selectedTable, "main.products");
});
