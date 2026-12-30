import assert from "node:assert/strict";
import test from "node:test";
import { invoiceTemplatesFromResponse, libraryTemplates } from "./invoiceTemplates.ts";
import { approveTemplateDeletion, templateDeletionReview } from "./templateDeletion.ts";

const root = {
  table_definition_id: "9007199254740993", schema_id: "9007199254740995", profile_name: "global", table_name: "Orders",
  table_revision: "9007199254740997", applied_template_version_id: "41", attachment_id: "9007199254740999",
  attachment_profile_name: "Year", attachment_schema_id: "9007199254741001", has_rows: false,
  collection_path: "", parent_link_column_id: null,
};
const lines = { ...root, table_definition_id: "72", table_name: "Lines", collection_path: "items",
  parent_link_column_id: "9007199254741003", has_rows: true };
const generated = {
  table_definition_id: "7", schema_id: "8", profile_name: "New", table_name: "Orders",
  table_revision: "9", applied_template_version_id: "40", removed_navigations: [{
    table_definition_id: "10", profile_name: "global", table_name: "Customers", table_revision: "11",
    column_id: "12", column_name: "Orders", link_table_definition_id: "7", link_column_id: "13", link_column_name: "Customer",
  }],
};
const item = { template_name: "Invoice", input_table_name: "Orders", id: "42", can_delete: true };
const [template] = invoiceTemplatesFromResponse({ templates: [{ ...item, deletion_tables: [] }] });
const [active] = invoiceTemplatesFromResponse({ templates: [{ ...item, id: "41", existing_tables: {
  root_table: "Orders", lists: [{ collection_path: "items", table_name: "Lines", parent_link: "Order" }],
} }] });

test("shared deletion reviews reused tables, generated tables and outgoing back-links separately", () => {
  for (const format of ["text", "typst"]) {
    const catalogue = invoiceTemplatesFromResponse({ templates: [{ ...item, format, deletion_tables: [generated] }] });
    const [row] = libraryTemplates(catalogue, [active], "active", "", "Year");
    assert.ok(row.canDelete && row.published.deletionTables);
    const retained = [root, lines, { ...root, attachment_id: "77", attachment_profile_name: "Other", attachment_schema_id: "13" }];
    const plan = templateDeletionReview({ retained_tables: retained }, row.published.deletionTables, row.published, active, "Year");
    assert.deepEqual(plan, { deleting: [generated], retained, hasData: true });
    assert.equal(libraryTemplates(catalogue, [active], "active", "", "New")[0].canDelete, false);
  }
});

test("reused empty tables do not trigger the uncertain usage warning", () => {
  const [row] = libraryTemplates([template], [active], "active", "", "Year");
  assert.ok(row.canDelete);
  const empty = [root, { ...lines, has_rows: false }];
  assert.deepEqual(templateDeletionReview({ retained_tables: empty }, [], template, active, "Year"),
    { deleting: [], retained: empty, hasData: false });
  assert.deepEqual(templateDeletionReview({ retained_tables: [] }, [], template, undefined, "Year"),
    { deleting: [], retained: [], hasData: false });
});

test("invalid or stale attachment reviews cannot authorize deletion", () => {
  for (const retained_tables of [undefined, [], [lines], [root], [root, lines, lines], [root, { ...lines, has_rows: "true" }],
    [root, { ...lines, applied_template_version_id: "42" }], [root, { ...lines, parent_link_column_id: null }],
    [root, { ...lines, attachment_id: 1 }], [root, { ...lines, table_name: "Other" }],
    [root, { ...lines, table_definition_id: "7" }], [root, { ...lines, attachment_schema_id: "99" }]]) {
    assert.equal(templateDeletionReview({ retained_tables }, [generated], template, active, "Year"), undefined);
  }
  const malformed = { ...generated, removed_navigations: [{ ...generated.removed_navigations[0], link_table_definition_id: "99" }] };
  const catalogue = invoiceTemplatesFromResponse({ templates: [{ ...item, deletion_tables: [malformed] }] });
  assert.equal(libraryTemplates(catalogue, [active], "active", "", "Year")[0].canDelete, false);
});

test("keeping the template or switching context discards a pending deletion review", async () => {
  const review = { deleting: [generated], retained: [root, lines], hasData: true };
  let current = true;
  const active = () => current;
  assert.equal(await approveTemplateDeletion(active, async () => review, async () => false), undefined);
  assert.equal(await approveTemplateDeletion(active, async () => review, async plan => {
    assert.equal(plan, review);
    current = false;
    return true;
  }), undefined);
  current = true;
  assert.equal(await approveTemplateDeletion(active, async () => { current = false; return review; },
    async () => assert.fail("stale review opened a dialog")), undefined);
  current = true;
  assert.equal(await approveTemplateDeletion(active, async () => review, async () => true), review);
});

test("local deletion reviews only the selected profile and never deletes source tables", () => {
  const local = { ...active, profileLocal: true };
  const retained = [root, lines].map(table => ({ ...table, profile_name: "Year", schema_id: table.attachment_schema_id }));
  const response = { retained_tables: retained };
  assert.deepEqual(templateDeletionReview(response, [], local, local, "Year"), { deleting: [], retained, hasData: true });
  assert.equal(templateDeletionReview(response, [], local, local, "Other"), undefined);
  assert.equal(templateDeletionReview(response, [generated], local, local, "Year"), undefined);
  assert.equal(templateDeletionReview({ retained_tables: [] }, [], local, local, "Year"), undefined);
  const extra = { ...root, attachment_id: "88", attachment_profile_name: "Other", table_definition_id: "22" };
  assert.equal(templateDeletionReview({ retained_tables: [...retained, extra] }, [], local, local, "Year"), undefined);
});
