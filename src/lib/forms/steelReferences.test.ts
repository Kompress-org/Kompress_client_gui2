import assert from "node:assert/strict";
import test from "node:test";
import { completeSteelReference } from "./steelReferences.ts";

const context = {
  currentTable: "invoice",
  columns: [{ name: "amount", type: "numeric" }],
  referenceTables: {
    invoice: [{ name: "amount", type: "numeric" }],
    department: [{ name: "bonus", type: "numeric" }, { name: "name", type: "text" }],
  },
  relationships: { invoice: ["department"], department: [] },
};
const complete = (source: string) => completeSteelReference(source, source.length, context) ?? [];

test("offers TUI root references and quantity operations", () => {
  const values = complete("@").map((item) => item.insertText);
  for (const value of ["@amount", "@department.", "@add(", "@sub(", "@sum("]) assert.ok(values.includes(value));
});
test("replaces the entire linked reference while preserving surrounding script", () => {
  const source = "(+ @department.bo 1)";
  const item = completeSteelReference(source, source.indexOf("bo") + 2, context)![0];
  assert.equal(item.insertText, "@department.bonus");
  assert.equal(source.slice(0, item.replacement.start) + item.insertText + source.slice(item.replacement.end), "(+ @department.bonus 1)");
});
test("aggregate completion advances through typed columns and connected anchors", () => {
  assert.equal(complete("@sum(")[0].insertText, "department.");
  assert.deepEqual(complete("@sum(department.").map((item) => item.insertText), ["bonus via "]);
  assert.ok(complete("@sum(department.bonus via ").some((item) => item.insertText === "department)"));
});
test("does not reinterpret ordinary Steel symbols as references", () => {
  assert.equal(completeSteelReference("(steel_get_column", 17, context), undefined);
});
