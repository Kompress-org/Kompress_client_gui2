import assert from "node:assert/strict";
import test from "node:test";
import { DocumentState, type DocumentSnapshot, type DocumentSource } from "./documentSnapshot.ts";
import { issuedTemplate, issueSources, sourcePathLabel, sourceRecordTarget } from "./documentSources.ts";

const root: DocumentSource = {
  profile_name: "books", table_name: "invoices", record_id: "9007199254740993", row_version: "9007199254740995",
};
const issue: DocumentSnapshot = {
  document_id: "9", state: DocumentState.Finalized, document_version: 1, version_number: 4, draft_version: 4,
  template_version_id: "9007199254740997", archive_entry_id: "13",
  history: [
    { document_version: 1, first_revision: 1, last_revision: 4, finalized: true, template_version: 2 },
    { document_version: 2, first_revision: 5, last_revision: 6, finalized: true, template_version: 3 },
    { document_version: 3, first_revision: 7, last_revision: 7, finalized: false },
  ],
  data_json: '{"number":"A-1"}', source_records: [root],
  created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-03T10:00:00Z", finalized_at: "2026-12-03T10:00:00Z",
};

test("sources follow the chosen issue even after archiving, another issue and a pending draft", () => {
  assert.equal(issueSources(issue)?.templateVersion, 2);
  const second = { ...issue, document_version: 2, version_number: 6, source_records: [{ ...root, row_version: "9007199254740996" }] };
  assert.equal(issueSources(second)?.templateVersion, 3);
  assert.equal(issueSources(second)?.root.row_version, "9007199254740996");
  assert.equal(issueSources({ ...issue, version_number: 7, document_version: 3, state: DocumentState.Draft }), null);
  assert.equal(issueSources({ ...issue, version_number: 3, state: DocumentState.Draft }), null);
});

test("an invoice opens the saved linked job and each of its lines at their issued versions", () => {
  const job = { ...root, table_name: "Zákazka", record_id: "11", row_version: "3" };
  const first = { ...root, table_name: "Tovar", record_id: "22", row_version: "4" };
  const second = { ...first, record_id: "23", row_version: "6" };
  const source_records = [root, job, first, second];
  const saved = issueSources({ ...issue, source_records });
  assert.deepEqual(saved?.groups.flatMap(group => group.rows.map(row => sourceRecordTarget(row, source_records))), [
    { profile: "books", table: "Zákazka", id: "11", version: "3" },
    { profile: "books", table: "Tovar", id: "22", version: "4" },
    { profile: "books", table: "Tovar", id: "23", version: "6" },
  ]);
});

test("the template must match both the captured revision ID and the issue’s release number", () => {
  const template = { id: issue.template_version_id, template_name: "invoice", format: "text" as const, source_code: "{{number}}", version: 2 };
  const version = issueSources(issue)?.templateVersion;
  assert.equal(issuedTemplate(template, issue.template_version_id, version), template);
  assert.equal(issuedTemplate({ ...template, id: "9007199254740996" }, issue.template_version_id, version), null);
  assert.equal(issuedTemplate({ ...template, version: 3 }, issue.template_version_id, version), null);
  assert.equal(issuedTemplate({ ...template, source_code: "" }, issue.template_version_id, version), null);
  assert.equal(issuedTemplate(undefined, issue.template_version_id, version), null);
});

test("the same source can contribute different saved versions and profiles without duplicate rows", () => {
  const product = { ...root, table_name: "products", record_id: "23", row_version: "3" };
  const later = { ...product, row_version: "4" };
  const shared = { ...product, profile_name: "shared" };
  const result = issueSources({ ...issue, source_records: [root, root, product, later, product, shared] });
  assert.equal(result?.root, root);
  assert.deepEqual(result?.groups, [
    { profile: "books", table: "products", rows: [product, later] },
    { profile: "shared", table: "products", rows: [shared] },
  ]);
});

test("source navigation preserves exact 64-bit IDs and never substitutes live records", () => {
  assert.deepEqual(sourceRecordTarget(root), {
    profile: "books", table: "invoices", id: "9007199254740993", version: "9007199254740995",
  });
  for (const row_version of [undefined, null, "", "0", "-1", "9223372036854775808"]) {
    assert.equal(sourceRecordTarget({ ...root, row_version }), null);
  }
  assert.equal(sourceRecordTarget({ ...root, record_id: "0" }), null);
  assert.equal(sourceRecordTarget({ ...root, profile_name: "" }), null);
  assert.equal(sourceRecordTarget({ ...root, table_name: "" }), null);
});

test("two lines using the same product version retain their own origin and stable link path", () => {
  const line = { ...root, table_name: "Lines", record_id: "17" };
  const second = { ...line, record_id: "18" };
  const product = (origin_index: number): DocumentSource => ({
    ...root, table_name: "Products", record_id: "57", row_version: "1",
    via: {
      origin_index, position_version: "2",
      links: [{ column_id: "9007199254740997", column_name: "Article" }, { column_id: "8", column_name: "Stock" }],
    },
  });
  const rows = [root, line, product(1), second, product(3), product(1)];
  const groups = issueSources({ ...issue, source_records: rows })!.groups;
  assert.deepEqual(groups.find((group) => group.table === "Products")?.rows, [product(1), product(3)]);
  assert.equal(sourcePathLabel(product(3), rows), "Lines #18 › Article › Stock");
  for (const [index, id] of [[1, "17"], [3, "18"]] as const) {
    assert.deepEqual(sourceRecordTarget(product(index), rows), {
      profile: "books", table: "Products", id: "57", version: "1", positionVersion: "2",
      via: { profile: "books", table: "Lines", id, version: root.row_version, path: [], sourcePathIds: ["9007199254740997", "8"] },
    });
  }
  assert.equal(sourceRecordTarget(product(1)), null);
  assert.equal(sourceRecordTarget(product(1), [root, { ...line, row_version: null }]), null);
  assert.equal(sourceRecordTarget(product(2), rows), null);
});
