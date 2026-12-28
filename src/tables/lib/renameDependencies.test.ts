import assert from "node:assert/strict";
import test from "node:test";
import { AssetKind, ReadMode, type Asset, type AssetSummary, type DatasetDefinition } from "../../reporting/lib/contracts.ts";
import { newDashboard } from "../../reporting/lib/designer.ts";
import { renameDependencies, reportUsesTable } from "./renameDependencies.ts";

const summary: AssetSummary = {
  id: "1", title: "Outstanding", description: "", kind: AssetKind.Dataset, draft_revision: 1,
  published_version: 2, archived: false, updated_at: "", can_edit: true,
};

const query = (sql: string): DatasetDefinition => ({ title: "Sales", description: "", sql, columns: [], parameters: [], max_rows: 10 });
const report = (sql: string): Asset => ({
  summary, definition: { schema_version: 1, content: { Dataset: query(sql) } }, datasets: [], profile_name: "book", version: 1,
});

const sources: Parameters<typeof renameDependencies>[2] = {
  getTableDeletionPlan: async () => ({ tableRevision: 7, blockers: [], removals: [] }),
  listEnabledDocumentTemplates: async () => ({ templates: [] }),
  listReportAssets: async () => ({ assets: [], can_manage: true }),
  getReportAsset: async () => report("SELECT 1"),
  catalog: async () => [{ name: "Sales" }],
  profiles: async () => ["book"],
};

test("rename matches SQL relations without confusing columns, strings or longer names", () => {
  for (const sql of ['SELECT * FROM "SALES"', 'SELECT * FROM book."Sales"', 'SELECT 1 FROM Customer JOIN sales ON true',
    'SELECT * FROM (SELECT * FROM "book.Sales") s', 'SELECT * FROM Customer, Sales']) {
    assert.equal(reportUsesTable(report(sql), "Sales"), true, sql);
  }
  for (const sql of ['SELECT "Sales" FROM Sales_2026', "SELECT * FROM sales.Other", "SELECT 'from Sales' FROM Retail -- JOIN sales", "SELECT 1 /* FROM Sales */"]) {
    assert.equal(reportUsesTable(report(sql), "Sales"), false, sql);
  }
});

test("rename finds dashboard date tables, record actions and embedded dataset snapshots", () => {
  const definition = newDashboard("Report", "sales");
  const asset = { ...report("SELECT 1"), definition };
  if (!("Dashboard" in definition.content)) throw new Error("Missing dashboard");
  const dashboard = definition.content.Dashboard;
  dashboard.queries.push({ key: "sales", definition: { ...query("SELECT 1"), view_date: { table_name: "Orders", column_name: "Date" } } });
  dashboard.panels[0].actions.push({ label: "Open", target: { Record: { table_name: "Customers", id_field: "id" } } });
  asset.datasets.push({ dataset_id: "1", version: 2, definition: query('SELECT * FROM "Sales"') });
  for (const name of ["orders", "customers", "sales"]) assert.ok(reportUsesTable(asset, name));
  assert.equal(reportUsesTable(asset, "Other"), false);
});

test("rename ignores unrelated deletion blockers and a complete empty catalogue", async () => {
  const result = await renameDependencies("book", "Sales", {
    ...sources,
    getTableDeletionPlan: async () => ({
      tableRevision: 7,
      blockers: [{ kind: "incomingLink", table: "Lines", profileName: "book", column: "Sale", message: "" }],
      removals: [{ kind: "validationRule", column: "Date", description: "" }],
    }),
  }, () => true);
  assert.deepEqual(result, { scripts: [], reports: [], templates: [], incomplete: false, hasRows: false });
});

test("rename checks script owners and readers, template bindings and both report versions", async () => {
  const modes: ReadMode[] = [];
  const result = await renameDependencies("book", "Sales", {
    ...sources,
    getTableDeletionPlan: async () => ({
      tableRevision: 7,
      blockers: [{ kind: "scriptReads", table: "Lines", profileName: "book", column: "Sale", message: "" }],
      removals: [{ kind: "script", column: "Total", description: "" }],
    }),
    catalog: async () => [{ name: "Sales", group: { TemplateRootTable: "Invoice" } }],
    listEnabledDocumentTemplates: async () => ({ templates: [
      { template_name: "Receipt", input_table_name: "sales" },
      { template_name: "Note", input_table_name: "Other", field_bindings: [{ source_table_name: "SALES" }] },
    ] }),
    listReportAssets: async () => ({ assets: [summary], can_manage: true }),
    getReportAsset: async (_asset, mode) => { modes.push(mode); return report(mode === ReadMode.Published ? "SELECT * FROM sales" : "SELECT 1"); },
  }, () => true);
  assert.deepEqual(modes, [ReadMode.Draft, ReadMode.Published]);
  assert.deepEqual(result.scripts, ["book.Sales.Total", "book.Lines.Sale"]);
  assert.deepEqual(result.templates.sort(), ["Invoice", "Note", "Receipt"]);
  assert.deepEqual(result.reports, ["Outstanding"]);
  assert.equal(result.incomplete, false);
});

test("rename warns on incomplete metadata and stops report reads for stale selections", async () => {
  let reads = 0;
  let active = true;
  const result = await renameDependencies("book", "Sales", {
    ...sources,
    getTableDeletionPlan: async () => { throw new Error("unavailable"); },
    listReportAssets: async () => { active = false; return { assets: [summary], can_manage: true }; },
    getReportAsset: async () => { reads++; return report("SELECT 1"); },
  }, () => active);
  assert.equal(result.incomplete, true);
  assert.equal(reads, 0);
});
