import assert from "node:assert/strict";
import test from "node:test";
import { Aggregate, Comparison, guidedSql, readGuidedQuery, type GuidedQuery } from "./guidedQuery.ts";

const query = (): GuidedQuery => ({ table: 'Sales "2026"', columns: ["Amount, net", "FROM"], groups: [], totals: [], filters: [] });

test("quoted aliases and SQL-looking filter text round trip without changing the query", () => {
  const value = query();
  value.filters = [{ column: "Customer", comparison: Comparison.Equal, value: "O'Brien' OR 1=1 -- AND 'x'" },
    { column: 'note"field', comparison: Comparison.Contains, value: "50%_ AND GROUP BY" }];
  assert.deepEqual(readGuidedQuery(guidedSql(value)), value);
  assert.ok(guidedSql(value).includes("'O''Brien'' OR 1=1 -- AND ''x'''"));
});

test("grouping and multiple aggregates survive JSON export and reopening", () => {
  const value = { ...query(), columns: [], groups: ["Customer", "Date"], totals: [
    { operation: Aggregate.Sum, column: "Amount, net" }, { operation: Aggregate.Count, column: "" },
  ] };
  assert.deepEqual(readGuidedQuery(guidedSql(value)), value);
});

test("custom SQL is never interpreted as editable guided SQL", () => {
  for (const sql of ['SELECT * FROM "Sales" JOIN "Private" USING (id)', 'SELECT * FROM "Sales"; DROP TABLE x',
    'SELECT * FROM "Sales" WHERE "x" = \'a\' OR TRUE', 'WITH x AS (SELECT 1) SELECT * FROM x',
    'SELECT SUM("Amount") AS "custom_name" FROM "Sales"']) assert.equal(readGuidedQuery(sql), null, sql);
});

test("every comparison retains quotes and comparison semantics", () => {
  for (const comparison of Object.values(Comparison)) {
    const value = { ...query(), filters: [{ column: "Amount", comparison, value: "10" }] };
    assert.deepEqual(readGuidedQuery(guidedSql(value)), value);
  }
});


test("aggregate aliases do not collide with grouped columns", () => {
  const value = { ...query(), columns: [], groups: ["total_1"], totals: [{ operation: Aggregate.Count, column: "" }] };
  assert.ok(guidedSql(value).includes('AS "total_1_"'));
  assert.deepEqual(readGuidedQuery(guidedSql(value)), value);
});


test("average uses decimal arithmetic and remains editable", () => {
  for (const operation of Object.values(Aggregate)) {
    const value = { ...query(), columns: [], totals: [{ operation, column: "Amount, net" }] };
    const sql = guidedSql(value);
    if (operation === Aggregate.Average) assert.ok(sql.includes('AVG(CAST("Amount, net" AS DECIMAL(38, 10)))'));
    assert.deepEqual(readGuidedQuery(sql), value);
  }
});
