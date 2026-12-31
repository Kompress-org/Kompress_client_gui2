import assert from "node:assert/strict";
import test from "node:test";
import type { TextSourceTable } from "../lib/invoiceHydration.ts";
import type { InvoiceTemplateSummary } from "../lib/invoiceTemplates.ts";
import { attachmentLinkKey } from "../lib/templateDraft.ts";
import { templatePlan } from "./plan.ts";

const column = (name: string, linkTarget?: string) => ({ name, fieldType: linkTarget ? `link(${linkTarget})` : "text", linkTarget });
const shared = (name: string, issued: "main" | "list", ...links: ReturnType<typeof column>[]): TextSourceTable =>
  ({ profileName: "global", name, issued, columns: [column("Number"), column("Item"), ...links] });
const tables = [
  shared("einvoices", "main"),
  shared("einvoice_lines", "list", column("Invoice", "einvoices")),
  shared("einvoice_references", "list", column("Invoice", "einvoices"), column("Original", "einvoices")),
];
const fields = ["einvoices.Number", "einvoice_lines[].einvoice_lines.Item"];
const lines = { collection_path: "einvoice_lines[]", table_name: "einvoice_lines", parent_link: "Invoice" };
const plan = (options: Partial<Parameters<typeof templatePlan>[0]>) => templatePlan({ fields, profile: "rok_2026", tables, ...options });
const active = (values: Partial<InvoiceTemplateSummary>) => ({ inputTableName: "einvoices", boundFields: fields, ...values }) as InvoiceTemplateSummary;

test("a file for the shared invoices is ready to save in a year without any question", () => {
  assert.deepEqual(plan({}), { kind: "save", root: "einvoices", tables: { root_table: "einvoices", lists: [lines] } });
});

test("only a list with several links to its parent asks for one", () => {
  const reads = [...fields, "refs[].einvoice_references.Number"];
  const question = plan({ fields: reads });
  assert.equal(question.kind, "links");
  if (question.kind !== "links") return;
  assert.deepEqual(question.lists.map(list => [list.table, list.links]), [["einvoice_references", ["Invoice", "Original"]]]);
  const answered = plan({ fields: reads, links: { [attachmentLinkKey(question.root, question.lists[0])]: "Invoice" } });
  assert.deepEqual(answered, { kind: "save", root: "einvoices", tables: { root_table: "einvoices", lists: [
    lines, { collection_path: "refs[]", table_name: "einvoice_references", parent_link: "Invoice" },
  ] } });
});

test("a new version keeps its columns, and new fields keep the saved links", () => {
  assert.deepEqual(plan({ active: active({}) }), { kind: "save", root: "einvoices" });
  const saved = { root_table: "einvoices", lists: [lines] };
  assert.deepEqual(plan({ fields: [...fields, "einvoices.Item"], active: active({ existingTables: saved }) }),
    { kind: "save", root: "einvoices", tables: saved });
  assert.equal(plan({ active: active({ existingTables: saved, lostFields: ["einvoices.Number"] }) }).kind, "save");
  const moved = plan({ fields: [...fields, "einvoices.Item"], active: active({ existingTables: { ...saved, root_table: "Zakazka" } }) });
  assert.equal(moved.kind, "changed");
});

test("a file that does not fit the tables says which name is wrong", () => {
  assert.deepEqual(plan({ fields: ["einvoices.Missing"] }), { kind: "problem", match: { kind: "unknown", path: "einvoices.Missing" } });
  assert.deepEqual(plan({ tables: tables.map(table => ({ ...table, issued: undefined })) }),
    { kind: "problem", match: { kind: "shared", table: "einvoices", path: "einvoices.Number" } });
});
