import assert from "node:assert/strict";
import test from "node:test";

import { hasValidColumnDisplayNameBoundary } from "./columnDisplayNames.ts";

test("allows broad column display names without exceeding the server byte boundary", () => {
  assert.equal(hasValidColumnDisplayNameBoundary("Customer Name"), true);
  assert.equal(hasValidColumnDisplayNameBoundary("Číslo faktúry (€)"), true);
  assert.equal(hasValidColumnDisplayNameBoundary("a".repeat(63)), true);

  assert.equal(hasValidColumnDisplayNameBoundary(""), false);
  assert.equal(hasValidColumnDisplayNameBoundary(" Customer"), false);
  assert.equal(hasValidColumnDisplayNameBoundary("Customer "), false);
  assert.equal(hasValidColumnDisplayNameBoundary("á".repeat(32)), false);
});
