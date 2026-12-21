import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { groupNames, orderMapping } from "./draft.ts";

test("the suggested mapping names tables, links and columns the Rok 2017 profile has", () => {
  const root = process.env.KOMPRESS_ROOT ?? fileURLToPath(new URL("../../../../../", import.meta.url));
  const profile = JSON.parse(readFileSync(join(root, "profile_export1/rok_2017_prod/rok_2017_prod11.kompress-profile.json"), "utf8"));
  const table = (name: string) => profile.tables.find((t: { name: string }) => t.name === name);
  const has = (name: string, column: string) => table(name).columns.some((c: { name: string }) => c.name === column);
  const mapping = orderMapping();
  assert.equal(table(mapping.detail).lifecycle_policy.owner_link_column, mapping.owner);
  for (const group of groupNames) {
    for (const [field, binding] of Object.entries(mapping[group])) {
      if (binding.kind !== "column") continue;
      const source = group === "lines" ? mapping.detail : mapping.source;
      if (binding.link) assert.ok(has(source, binding.link), field);
      assert.ok(has(binding.link ? "adresar" : source, binding.column), field);
    }
  }
});
