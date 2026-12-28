import assert from "node:assert/strict";
import test from "node:test";
import { columnDraftChanges, hasTableDraft, losesDesignEdits } from "./designDraft.ts";

const posting = { link_column: "Product", target_column: "Stock", date_column: "Issued" };
const columns = [{ column_id: "7", unique: false, ledger_postings: [posting] }];
const clean = { settings: false, presentation: false, rename: false, aliasColumns: [] };

test("manual table drafts protect names, partial columns and settings but not an empty or completed form", () => {
  const empty = { created: false, name: "  ", columns: [], pending: false, defaultsChanged: false };
  assert.equal(hasTableDraft(empty), false);
  for (const edit of [{ name: "Orders" }, { columns: [{ name: "Value" }] }, { pending: true }, { defaultsChanged: true }]) {
    assert.ok(hasTableDraft({ ...empty, ...edit }));
  }
  assert.equal(hasTableDraft({ ...empty, name: "Orders", created: true }), false);
  assert.ok(hasTableDraft({ ...empty, name: "Orders", created: true, pending: true }));
});

test("opening a ledger editor is clean while modified postings and staged uniqueness survive detection", () => {
  const unchanged = columnDraftChanges(columns, {}, { columnId: "7", postings: [{ ...posting, direction: 0 }] });
  assert.deepEqual(unchanged, { uniqueDirty: false, ledgerDirty: false });
  for (const postings of [[], [{ ...posting, direction: 1 }], [{ ...posting, target_column: "Other" }]]) {
    assert.equal(columnDraftChanges(columns, {}, { columnId: "7", postings }).ledgerDirty, true);
  }
  assert.equal(columnDraftChanges(columns, { "7": true }, null).uniqueDirty, true);
  assert.equal(columnDraftChanges(columns, { "7": false }, null).uniqueDirty, false);
});

test("column visibility warns only for settings a reload replaces and saves exclude their own edits", () => {
  assert.equal(losesDesignEdits(clean), false);
  assert.equal(losesDesignEdits({ ...clean, settings: true }), true);
  const rename = { ...clean, rename: true };
  const display = { ...clean, presentation: true };
  const alias = { ...clean, aliasColumns: ["7"] };
  for (const dirty of [rename, display, alias]) assert.equal(losesDesignEdits(dirty), true);
  assert.equal(losesDesignEdits(rename, "rename"), false);
  assert.equal(losesDesignEdits(display, "presentation"), false);
  assert.equal(losesDesignEdits(alias, { aliasColumn: "7" }), false);
  assert.equal(losesDesignEdits(alias, { aliasColumn: "5" }), true);
  assert.equal(losesDesignEdits({ ...display, settings: true }, "presentation"), true);
});
