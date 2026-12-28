import assert from "node:assert/strict";
import test from "node:test";
import { personalCarryReset } from "./personalCarryReset.ts";

test("both personal carry resets include draft loss in the same warning only when edited", () => {
  const personal = { defaults: [], mine: { transfers: [], seen_defaults: [] } };
  for (const action of ["Restore defaults", "Use defaults"]) {
    assert.equal(personalCarryReset({ ...personal, mine: null }, false, action, "Remove rules.", "Lose edits."), null);
    const clean = personalCarryReset(personal, false, action, "Remove rules.", "Lose edits.");
    assert.equal(clean?.description, "Remove rules.");
    const dirty = personalCarryReset(personal, true, action, "Remove rules.", "Lose edits.");
    assert.equal(dirty?.description, "Remove rules. Lose edits.");
    assert.equal(dirty?.confirmLabel, action);
    assert.equal(dirty?.destructive, true);
  }
});
