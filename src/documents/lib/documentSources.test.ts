import assert from "node:assert/strict";
import test from "node:test";
import { DocumentState, type DocumentSnapshot, type DocumentSource } from "./documentSnapshot.ts";
import { issuedTemplate, issueSources, sourcePathLabel, sourceMember } from "./documentSources.ts";

const root: DocumentSource = {
  profile_name: "books", table_name: "invoices", record_id: "9007199254740993", member_index: 0, table_def_id: "9223372036854775807",
};
const issue: DocumentSnapshot = {
  document_id: "9", state: DocumentState.Issued, document_version: 1, document_revision: 4, draft_revision: 4,
  template_revision_id: "9007199254740997", archive_entry_id: "13",
  issued_versions: [
    { document_version: 1, first_revision: 1, issued_revision: 4, template_version: 2 },
    { document_version: 2, first_revision: 5, issued_revision: 6, template_version: 3 },
  ],
  draft: { prospective_version: 3, first_revision: 7, document_revision: 7, draft_revision: 1 },
  data_json: '{"number":"A-1"}', source_records: [root],
  created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-03T10:00:00Z", issued_at: "2026-12-03T10:00:00Z",
};

test("sources follow the chosen issue even after archiving, another issue and a pending draft", () => {
  assert.equal(issueSources(issue)?.templateVersion, 2);
  const second = { ...issue, document_version: 2, document_revision: 6, source_records: [{ ...root, member_index: 1 }] };
  assert.equal(issueSources(second)?.templateVersion, 3);
  assert.equal(issueSources(second)?.root.member_index, 1);
  assert.equal(issueSources({ ...issue, document_revision: 7, document_version: 3, state: DocumentState.Draft }), null);
  assert.equal(issueSources({ ...issue, document_revision: 3, state: DocumentState.Draft }), null);
});

test("the template must match both the captured revision ID and the issue’s release number", () => {
  const template = { id: issue.template_revision_id, template_id: "17", template_name: "invoice", format: "text" as const, source_code: "{{number}}", template_version: 2 };
  const version = issueSources(issue)?.templateVersion;
  assert.equal(issuedTemplate(template, issue.template_revision_id, version), template);
  assert.equal(issuedTemplate({ ...template, id: "9007199254740996" }, issue.template_revision_id, version), null);
  assert.equal(issuedTemplate({ ...template, template_version: 3 }, issue.template_revision_id, version), null);
  assert.equal(issuedTemplate({ ...template, source_code: "" }, issue.template_revision_id, version), null);
  assert.equal(issuedTemplate(undefined, issue.template_revision_id, version), null);
});

test("the same source can contribute different captured values and profiles without duplicate rows", () => {
  const product = { ...root, table_name: "products", record_id: "23", member_index: 3 };
  const later = { ...product, member_index: 4 };
  const shared = { ...product, profile_name: "shared" };
  const result = issueSources({ ...issue, source_records: [root, root, product, later, product, shared] });
  assert.equal(result?.root, root);
  assert.deepEqual(result?.groups, [
    { profile: "books", table: "products", rows: [product, later] },
    { profile: "shared", table: "products", rows: [shared] },
  ]);
});

test("source navigation preserves exact 64-bit IDs and never substitutes live records", () => {
  const members = [{ tableId: root.table_def_id!, id: root.record_id }];
  assert.equal(sourceMember(root, members), 0);
  for (const member_index of [undefined, null, -1, 0.1, 1]) {
    assert.equal(sourceMember({ ...root, member_index }, members), undefined);
  }
  assert.equal(sourceMember({ ...root, record_id: "1" }, members), undefined);
  assert.equal(sourceMember({ ...root, table_def_id: "2" }, members), undefined);
});

test("two lines using the same product version retain their own origin and stable link path", () => {
  const line = { ...root, table_name: "Lines", record_id: "17" };
  const second = { ...line, record_id: "18" };
  const product = (origin_index: number): DocumentSource => ({
    ...root, table_name: "Products", record_id: "57", member_index: origin_index === 1 ? 0 : 1,
    via: {
      origin_index, source_revision: "2",
      links: [{ column_id: "9007199254740997", column_name: "Article" }, { column_id: "8", column_name: "Stock" }],
    },
  });
  const rows = [root, line, product(1), second, product(3), product(1)];
  const groups = issueSources({ ...issue, source_records: rows })!.groups;
  assert.deepEqual(groups.find((group) => group.table === "Products")?.rows, [product(1), product(3)]);
  assert.equal(sourcePathLabel(product(3), rows), "Lines #18 › Article › Stock");
  const snapshots = ["10.00", "15.00"].map(price => ({ tableId: root.table_def_id!, id: "57", price }));
  assert.equal(snapshots[sourceMember(product(1), snapshots)!].price, "10.00");
  assert.equal(snapshots[sourceMember(product(3), snapshots)!].price, "15.00");
  assert.equal(sourceMember({ ...product(3), member_index: null }, snapshots), undefined);
});
