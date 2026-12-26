import assert from "node:assert/strict";
import test from "node:test";

import { recordSearchProfile } from "./searchProfile.ts";

test("shared tables use the selected year's index and follow a workspace change", () => {
  assert.equal(recordSearchProfile("global", "rok_2017"), "rok_2017");
  assert.equal(recordSearchProfile("global", "rok_2018"), "rok_2018");
  assert.equal(recordSearchProfile("rok_2017", "rok_2018"), "rok_2017");
  assert.equal(recordSearchProfile("global", ""), "global");
  assert.equal(recordSearchProfile("", "rok_2017"), "");
});
