import assert from "node:assert/strict";
import test from "node:test";
import { changedPanelCount, hasActionSetup, hasCustomSql, hasPanelSetup, hasQuerySetup, initialSql, replacesQuerySetup } from "./draftChanges.ts";
import { newDataset, newPanel, newParameter } from "./designer.ts";

test("analytics starter replacement and navigation protect custom SQL only", () => {
  const catalog = [{ starterQuery: 'SELECT *\nFROM "orders"\nLIMIT 100;' }];
  for (const sql of ["", "  ", initialSql, catalog[0].starterQuery]) assert.equal(hasCustomSql(sql, catalog), false);
  assert.equal(hasCustomSql(catalog[0].starterQuery.replace("100", "40"), catalog), true);
});

test("report query removal and table replacement distinguish generated SQL from configured queries", () => {
  const { content } = newDataset("query_1");
  assert.ok("Dataset" in content);
  const query = { key: "query_1", definition: content.Dataset };
  assert.equal(hasQuerySetup(query), false);
  assert.equal(replacesQuerySetup(query.definition), false);
  const guided = { ...query.definition, sql: 'SELECT * FROM "orders"' };
  assert.equal(hasQuerySetup({ ...query, definition: guided }), true);
  assert.equal(replacesQuerySetup(guided), false);
  assert.equal(replacesQuerySetup({ ...guided, parameters: [newParameter("code")] }), true);
  assert.equal(replacesQuerySetup({ ...guided, sql: 'SELECT "amount" FROM "orders"' }), true);
});

test("panel, action and layout resets protect changed settings and ignore defaults", () => {
  const panel = newPanel("orders", "New panel");
  assert.equal(hasPanelSetup(panel, "New panel", "orders"), false);
  assert.equal(hasPanelSetup({ ...panel, width: 12 }, "New panel", "orders"), true);
  assert.equal(hasActionSetup({ label: "New", target: { Filter: { bindings: [] } } }, "New"), false);
  assert.equal(hasActionSetup({ label: "New", target: { Record: { table_name: "orders", id_field: "id" } } }, "New"), true);
  const panels = [panel, newPanel("other", "Other")];
  const layout = panels.map(({ id, width, height }) => ({ panel_id: id, width, height, hidden: false }));
  assert.equal(changedPanelCount(panels, layout), 0);
  assert.equal(changedPanelCount(panels, [{ ...layout[0], hidden: true }, layout[1]]), 1);
  assert.equal(changedPanelCount(panels, [...layout].reverse()), 2);
});
