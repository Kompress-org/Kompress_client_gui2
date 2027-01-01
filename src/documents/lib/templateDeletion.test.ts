import assert from "node:assert/strict";
import test from "node:test";
import { invoiceTemplatesFromResponse, libraryTemplates } from "./invoiceTemplates.ts";
import { deleteAfterReview, profileOutside, templateDeletionReview } from "./templateDeletion.ts";
import type { TemplateDeletionResponse } from "../api.ts";

const root = {
  table_definition_id: "9007199254740993", schema_id: "9007199254740995", profile_name: "global", table_name: "Orders",
  table_revision: "9007199254740997", applied_template_revision_id: "41", attachment_id: "9007199254740999",
  attachment_profile_name: "Year", attachment_schema_id: "9007199254741001", has_rows: false,
  collection_path: "", parent_link_column_id: null,
};
const lines = { ...root, table_definition_id: "72", table_name: "Lines", collection_path: "items",
  parent_link_column_id: "9007199254741003", has_rows: true };
const generated = {
  table_definition_id: "7", schema_id: "8", profile_name: "New", table_name: "Orders",
  table_revision: "9", applied_template_revision_id: "40", review_token: "reviewed Orders",
};
const preview = { preview_snapshot_ids: [], deletion_tables: [generated], retained_tables: [root, lines] };

test("shared deletion reviews the published revision and echoes both preview lists exactly", async () => {
  for (const format of ["text", "typst"]) {
    const item = { template_name: "Invoice", input_table_name: "Orders", format };
    const catalogue = invoiceTemplatesFromResponse({ templates: [{ ...item, id: "9007199254741005" }] });
    const enabled = invoiceTemplatesFromResponse({ templates: [{ ...item, id: "41" }] });
    const [row] = libraryTemplates(catalogue, enabled, "");
    assert.equal(row.current.templateRevisionId, "41");
    assert.equal(row.published.templateRevisionId, "9007199254741005");
    const calls: string[] = [];
    await deleteAfterReview(() => true, async () => {
      calls.push("review");
      return templateDeletionReview(preview);
    }, async (plan, changed) => {
      calls.push("confirm");
      assert.ok(plan.hasData && !changed);
      return true;
    }, async plan => {
      calls.push("delete");
      assert.equal(plan.deleting, preview.deletion_tables);
      assert.equal(plan.retained, preview.retained_tables);
    });
    assert.deepEqual(calls, ["review", "confirm", "delete"]);
  }
});

test("reused empty tables do not trigger the uncertain usage warning", () => {
  for (const retained_tables of [[], [root, { ...lines, has_rows: false }]]) {
    assert.equal(templateDeletionReview({ preview_snapshot_ids: [], deletion_tables: [], retained_tables }).hasData, false);
  }
  assert.equal(templateDeletionReview({ preview_snapshot_ids: [], deletion_tables: [], retained_tables: [root, lines] }).hasData, true);
});

test("incomplete or conflicting previews cannot authorize deletion", () => {
  for (const response of [null, {}, { deletion_tables: [] }, { retained_tables: [] },
    { ...preview, deletion_tables: [generated, generated] }, { ...preview, retained_tables: [root, root] },
    { ...preview, retained_tables: [{ ...root, table_definition_id: "7" }] },
    { ...preview, retained_tables: [{ ...lines, parent_link_column_id: null }] },
    { ...preview, retained_tables: [{ ...root, has_rows: "true" }] },
    { ...preview, deletion_tables: [{ ...generated, table_revision: 10 }] },
    { ...preview, deletion_tables: [{ ...generated, review_token: "" }] },
    { ...preview, deletion_tables: [{ ...generated, review_token: undefined }] }]) {
    assert.throws(() => templateDeletionReview(response as TemplateDeletionResponse), { i18n_key: "template-workspace-delete-stale" });
  }
});

test("keeping the template or switching context discards a pending deletion review", async () => {
  const plan = templateDeletionReview(preview);
  const never = async () => assert.fail("stale or cancelled action continued");
  let current = true;
  await deleteAfterReview(() => current, async () => plan, async () => false, never);
  await deleteAfterReview(() => current, async () => plan, async () => { current = false; return true; }, never);
  current = true;
  await deleteAfterReview(() => current, async () => { current = false; return plan; }, never, never);
});

test("a stale commit requires explicit approval of the fresh preview", async () => {
  const first = templateDeletionReview({ preview_snapshot_ids: [], deletion_tables: [], retained_tables: [root] });
  const second = templateDeletionReview(preview);
  for (const approveAgain of [false, true]) {
    const reviews = [first, second];
    const submitted: typeof first[] = [];
    const result = await deleteAfterReview(() => true, async () => reviews.shift()!, async (plan, changed) => {
      assert.equal(plan, changed ? second : first);
      return !changed || approveAgain;
    }, async plan => {
      submitted.push(plan);
      if (plan === first) throw JSON.stringify({ kind: "grpc", code: 10 });
    });
    assert.deepEqual(submitted, approveAgain ? [first, second] : [first]);
    assert.equal(result, approveAgain ? second : undefined);
  }
});

test("a script added to a generated table needs a new review although its table revision stayed", async () => {
  const reviews = [preview, { ...preview, deletion_tables: [{ ...generated, review_token: "with the new script" }] }];
  const submitted: string[] = [];
  const confirmed: boolean[] = [];
  await deleteAfterReview(() => true, async () => templateDeletionReview(reviews.shift()!), async (_plan, changed) => {
    confirmed.push(changed);
    return true;
  }, async plan => {
    submitted.push(plan.deleting[0].review_token);
    if (submitted.length === 1) throw { kind: "grpc", code: 10 };
  });
  // The reviewed token goes back as it came. Only the next approval carries the next one.
  assert.deepEqual(submitted, ["reviewed Orders", "with the new script"]);
  assert.deepEqual(confirmed, [false, true]);
  assert.ok(!("review_token" in templateDeletionReview(preview).retained[0]));
});

test("a server blocker before or after approval is returned directly without retry", async () => {
  const blocker = { kind: "grpc", code: 9, args: { profile: "Year", table: "Orders" } };
  for (const blockedAtPreview of [true, false]) {
    const calls: string[] = [];
    await assert.rejects(deleteAfterReview(() => true, async () => {
      calls.push("review");
      if (blockedAtPreview) throw blocker;
      return templateDeletionReview(preview);
    }, async () => { calls.push("confirm"); return true; }, async () => {
      calls.push("delete");
      throw blocker;
    }), error => error === blocker);
    assert.deepEqual(calls, blockedAtPreview ? ["review"] : ["review", "confirm", "delete"]);
  }
});

test("local deletion reviews only the selected profile and never deletes source tables", () => {
  const retained = [root, lines].map(table => ({ ...table, profile_name: "Year", schema_id: table.attachment_schema_id }));
  const response = { deletion_tables: [], retained_tables: retained, preview_snapshot_ids: [] };
  assert.deepEqual(templateDeletionReview(response, "Year"), { deleting: [], retained, previewSnapshotIds: [], hasData: true });
  assert.throws(() => templateDeletionReview(response, "Other"));
  assert.throws(() => templateDeletionReview(preview, "Year"));
  const extra = { ...root, attachment_id: "88", attachment_profile_name: "Other", table_definition_id: "22" };
  assert.throws(() => templateDeletionReview({ ...response, retained_tables: [...retained, extra] }, "Year"));
});

test("profile deletion echoes the exact preview snapshots and requires renewed approval when they change", async () => {
  const first = ["9007199254740993", "9007199254740995"];
  const second = ["9007199254740993", "9007199254740997"];
  const reviews = [first, second];
  const submitted: string[][] = [];
  const result = await deleteAfterReview(() => true, async () => templateDeletionReview({
    deletion_tables: [], retained_tables: [root], preview_snapshot_ids: reviews.shift()!,
  }, "Year"), async (plan, changed) => {
    assert.equal(plan.previewSnapshotIds, changed ? second : first);
    assert.equal(plan.previewSnapshotIds.length, 2);
    return true;
  }, async plan => {
    submitted.push(plan.previewSnapshotIds);
    if (submitted.length === 1) throw { kind: "grpc", code: 10 };
  });
  assert.deepEqual(submitted, [first, second]);
  assert.equal(result?.previewSnapshotIds, second);
});

test("missing, duplicate or unsafe draft IDs and shared draft removal are rejected", () => {
  const local = { deletion_tables: [], retained_tables: [root] };
  for (const ids of [undefined, ["0"], ["1", "1"], [9007199254740992]]) {
    assert.throws(() => templateDeletionReview({ ...local, preview_snapshot_ids: ids as string[] }, "Year"));
  }
  assert.throws(() => templateDeletionReview({ ...preview, preview_snapshot_ids: ["22"] }));
});

test("a deletion that reaches another profile is known before it is confirmed", () => {
  const plan = templateDeletionReview(preview);
  const inScope = (...profiles: string[]) => (name: string) => profiles.includes(name);
  assert.equal(profileOutside(plan, inScope("global", "New", "Year")), undefined);
  assert.equal(profileOutside(plan, inScope("global", "Year")), "New", "a table of another profile would be deleted");
  assert.equal(profileOutside(plan, inScope("global", "New")), "Year", "a shared table is still attached to it there");
});
