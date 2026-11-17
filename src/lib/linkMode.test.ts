import assert from "node:assert/strict";
import test from "node:test";
import { LinkMode, linkModeFromName, linkModeFromSelect } from "./linkMode.ts";

test("modes are read from selects and blueprint names in one place", () => {
  for (const mode of [LinkMode.Lookup, LinkMode.Copied]) assert.equal(linkModeFromSelect(String(mode)), mode);
  assert.equal(linkModeFromName("Lookup"), LinkMode.Lookup);
  assert.equal(linkModeFromName("Copied"), LinkMode.Copied);
  for (const invalid of [undefined, null, 0, 1, "copied", "Other"]) assert.equal(linkModeFromName(invalid), undefined);
});
