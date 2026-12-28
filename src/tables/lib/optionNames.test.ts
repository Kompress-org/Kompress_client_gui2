import assert from "node:assert/strict";
import test from "node:test";

import { editableOptionNames } from "./optionNames.ts";

test("offers a person's own option names for editing but not the company registers", () => {
  const side = [{ value: "Má dať", alias: "Má dať" }, { value: "credit", alias: "credit" }];
  assert.deepEqual(editableOptionNames({ option_value_aliases: side, company_source_options: [] }), side);
  assert.deepEqual(editableOptionNames({
    option_value_aliases: [{ value: "Slovakia (RPO)", alias: "Slovakia (RPO)" }],
    company_source_options: [{ value: "Slovakia (RPO)" }],
  }), []);
  assert.deepEqual(editableOptionNames({}), []);
});
