import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import { emptyBinding, type BankPreview } from "./bankReconciliation.ts";

const { chooseAnalysisMode, workspaceForPreview } = loadSource("modules/bank_reconciliation/analysisChoice") as typeof import("./analysisChoice");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService");
const binding = { ...emptyBinding(), id: "5", name: "Savings", iban: "SK1234", currency: "EUR" };
const preview = { statements: Array(2) } as BankPreview;

afterEach(() => registerInteractionDialogHandler(null));

test("a newly recognized bank account refreshes once and still requires an import decision", async () => {
  const old = { bindings: [binding], tables: [], statements: [], support: [] };
  const added = { ...binding, id: "8", name: "New account" };
  const latest = { ...old, bindings: [...old.bindings, added] };
  let reloads = 0;
  const load = async () => { reloads++; return latest; };
  assert.equal(await workspaceForPreview(old, binding.id, load), old);
  assert.equal(reloads, 0);
  const workspace = await workspaceForPreview(old, added.id, load);
  assert.equal(reloads, 1);
  const target = workspace.bindings.find(item => item.id === added.id)!;
  registerInteractionDialogHandler(async dialog => {
    assert.match(dialog.body!, /New account/);
    return "cancel";
  });
  assert.equal(await chooseAnalysisMode(target, { ...preview, binding_id: added.id }, true, false), null);
  await assert.rejects(workspaceForPreview(old, "missing", load), /bank account setup changed/);
});

test("bank analysis and import offer one explicit choice before confirming earlier matches", async () => {
  for (const importing of [null, preview]) {
    for (const [choice, mode] of [["cancel", null], [null, null], ["unexpected", null], ["analyse", 1], ["automatic", 2]] as const) {
      let prompts = 0;
      registerInteractionDialogHandler(async dialog => {
        prompts++;
        assert.deepEqual(dialog.buttons.map(b => b.label), importing
          ? ["Cancel", "Import and analyse only", "Import, analyse and confirm"]
          : ["Cancel", "Analyse only", "Analyse and confirm"]);
        assert.match(dialog.body!, /Savings.*SK1234.*EUR/);
        assert.match(dialog.body!, /earlier statements/);
        assert.match(dialog.body!, /discard your unsaved/);
        if (importing) assert.match(dialog.body!, /save the selected statements \(2\).*duplicate decisions/);
        return choice;
      });
      assert.equal(await chooseAnalysisMode(binding, importing, true, true), mode);
      assert.equal(prompts, 1);
    }
  }
});

test("inspect-only bank users never get automatic confirmation and can keep a dirty review", async () => {
  registerInteractionDialogHandler(async () => assert.fail("unexpected mode prompt"));
  for (const importing of [null, preview]) assert.equal(await chooseAnalysisMode(binding, importing, false, false), 1);
  for (const choice of ["cancel", null, "confirm"]) {
    registerInteractionDialogHandler(async dialog => {
      assert.deepEqual(dialog.buttons.map(b => b.label), ["Cancel", "Discard"]);
      return choice;
    });
    assert.equal(await chooseAnalysisMode(binding, null, false, true), choice === "confirm" ? 1 : null);
  }
});
