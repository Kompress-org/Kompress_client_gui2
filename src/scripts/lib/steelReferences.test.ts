import assert from "node:assert/strict";
import test from "node:test";
import { completeSteelReference } from "./steelReferences.ts";

test("adapter forwards schema and converts Unicode offsets on the current line", async () => {
  const source = "(+ 1\n  😀 @department.bo)";
  const cursor = source.indexOf("bo") + 2;
  const result = await completeSteelReference(source, cursor, {
    currentTable: "invoice",
    columns: [{ name: "amount", type: "numeric" }],
    referenceTables: { department: [{ name: "bonus", type: "numeric" }] },
    relationships: { invoice: ["department"] },
  }, async (line, position, context) => {
    assert.equal(line, "  😀 @department.bo)");
    assert.equal(position, Array.from(line.slice(0, -1)).length);
    assert.deepEqual(context.linked_table_names, ["department"]);
    assert.deepEqual(context.available_table_names, ["department"]);
    assert.equal(context.table_column_types_by_table.department.bonus, "numeric");
    assert.deepEqual(context.table_columns_by_table.invoice, ["amount"]);
    return {
      query: { query: "@department.bo", replace_range: [4, position] },
      items: [{ display_text: "Reference: @department.bonus", value_to_store: "@department.bonus" }],
    };
  });
  const item = result![0];
  assert.equal(source.slice(0, item.replacement.start) + item.insertText + source.slice(item.replacement.end), "(+ 1\n  😀 @department.bonus)");
});

test("adapter preserves absence of a reference query for normal completions", async () => {
  assert.equal(await completeSteelReference("foo", 3, {}, async () => null), undefined);
});

test("adapter preserves an empty reference result and backend ordering", async () => {
  const query = { query: "@", replace_range: [0, 1] as [number, number] };
  assert.deepEqual(await completeSteelReference("@", 1, {}, async () => ({ query, items: [] })), []);
  const items = ["@z", "@a"].map((value) => ({ display_text: value, value_to_store: value }));
  assert.deepEqual((await completeSteelReference("@", 1, {}, async () => ({ query, items })))!.map((item) => item.insertText), ["@z", "@a"]);
});

test("shared parser requests lazy table metadata without frontend syntax parsing", async () => {
  const requested: string[] = [];
  const result = await completeSteelReference("@department.", 12, {
    currentTable: "invoice",
    relationships: { invoice: ["department"], department: [] },
  }, async (_source, _cursor, context) => {
    assert.deepEqual(context.available_table_names, ["department"]);
    assert.equal(context.table_columns_by_table.department, undefined);
    return { awaiting_table: "department", query: { query: "@department.", replace_range: [0, 12] }, items: [] };
  }, (table) => requested.push(table));
  assert.deepEqual(result, []);
  assert.deepEqual(requested, ["department"]);
});
