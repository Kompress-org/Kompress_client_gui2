import assert from "node:assert/strict";
import test from "node:test";

import { recordSearchProfile } from "./searchProfile.ts";

test("global records use the active workspace for search, version actions and events", () => {
  assert.equal(recordSearchProfile("global", "sklad_a_predaj"), "sklad_a_predaj");
  assert.equal(recordSearchProfile("global", "rok_2017"), "rok_2017");
  assert.equal(recordSearchProfile("global", "rok_2018"), "rok_2018");
  assert.equal(recordSearchProfile("rok_2017", "rok_2018"), "rok_2017");
  assert.equal(recordSearchProfile("global", ""), "global");
  assert.equal(recordSearchProfile("", "rok_2017"), "");
});
