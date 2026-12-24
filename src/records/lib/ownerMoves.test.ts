import assert from "node:assert/strict";
import test from "node:test";
import { saveWithReview, type OwnerMovePreview } from "./ownerMoves.ts";

const preview: OwnerMovePreview = {
  preview_token: "reviewed", changes: [], underlying_copies: [], refreshed_sources: [],
  owner: null, hidden_records: 1,
  records: [{ table_name: "Invoices", id: "9223372036854775807", changes: [], blocked_columns: [] }],
};
const required = JSON.stringify({ kind: "review-required" });
const unexpected = async (): Promise<never> => assert.fail("Unexpected question or preview");
const direct = { preview: unexpected, confirm: unexpected, confirmProfiles: unexpected };

test("a direct save needs no preview or question", async () => {
  const result = await saveWithReview({
    ...direct, save: async (profiles, token) => {
      assert.equal(profiles, null);
      assert.equal(token, null);
      return "stored";
    },
  });
  assert.equal(result, "stored");
});

test("review confirms the displayed preview with its token", async () => {
  const calls: string[] = [];
  const result = await saveWithReview({
    save: async (_, token) => {
      calls.push(token ?? "save");
      if (token === null) throw required;
      return "stored";
    },
    preview: async () => { calls.push("preview"); return preview; },
    confirm: async shown => { calls.push("confirm"); assert.deepEqual(shown, preview); return true; },
    confirmProfiles: unexpected,
  });
  assert.equal(result, "stored");
  assert.deepEqual(calls, ["save", "preview", "confirm", "reviewed"]);
});

test("cancelling or viewing a blocked preview leaves the draft unsaved", async () => {
  for (const token of ["reviewed", ""]) {
    let asked = false;
    const result = await saveWithReview({
      save: async (_, token) => { assert.equal(token, null); throw required; },
      preview: async () => ({ ...preview, preview_token: token }),
      confirm: async () => { asked = true; return token === ""; },
      confirmProfiles: unexpected,
    });
    assert.equal(asked, true);
    assert.equal(result, null);
  }
});

test("a stale row passes through without a question", async () => {
  const stale = new Error(JSON.stringify({ kind: "row-stale" }));
  await assert.rejects(saveWithReview({ ...direct, save: async () => { throw stale; } }), error => error === stale);
});

test("profile approval during preview restarts the save with those profiles", async () => {
  const saves: [string[] | null, string | null][] = [];
  const result = await saveWithReview({
    save: async (profiles, token) => {
      saves.push([profiles, token]);
      if (token === null) throw required;
      return "stored";
    },
    preview: async profiles => {
      if (!profiles) throw { kind: "versioned-update-confirmation", affected_profiles: ["office"] };
      assert.deepEqual(profiles, ["office"]);
      return preview;
    },
    confirm: async () => true,
    confirmProfiles: async profiles => { assert.deepEqual(profiles, ["office"]); return true; },
  });
  assert.equal(result, "stored");
  assert.deepEqual(saves, [[null, null], [["office"], null], [["office"], "reviewed"]]);
});
