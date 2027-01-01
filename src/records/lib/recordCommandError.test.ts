import assert from "node:assert/strict";
import test from "node:test";
import { grpcErrorCode } from "../../connection_management/recovery.ts";
import { saveWithReview } from "./ownerMoves.ts";
import { parseRecordCommandError } from "./recordCommandError.ts";

const FAILED_PRECONDITION = 9;
const ABORTED = 10;

test("a stale record is recognized by its reason and keeps the code the server sent", () => {
  for (const code of [FAILED_PRECONDITION, ABORTED]) {
    const raw = JSON.stringify({ kind: "row-stale", code, reason: "row-stale", message: "row changed" });
    for (const error of [raw, new Error(raw), JSON.parse(raw)]) {
      const details = parseRecordCommandError(error);
      assert.equal(details?.kind, "row-stale");
      assert.equal(details?.code, code);
      assert.equal(details?.reason, "row-stale");
    }
    // Comparing with the saved record is the user's decision, so the connection layer never repeats it.
    assert.equal(grpcErrorCode(raw), null);
  }
});

test("a save asks for its review whichever status the server refused it with", async () => {
  for (const code of [FAILED_PRECONDITION, ABORTED]) {
    const tokens: (string | null)[] = [];
    const saved = await saveWithReview({
      save: async (token) => {
        tokens.push(token);
        if (token === null) throw JSON.stringify({ kind: "review-required", code, reason: "review-required" });
        return "stored";
      },
      preview: async () => ({ preview_token: "reviewed", changes: [], underlying_copies: [], records: [], owner: null, hidden_records: 0, refreshed_sources: [] }),
      confirm: async () => true,
    });
    assert.equal(saved, "stored");
    assert.deepEqual(tokens, [null, "reviewed"]);
  }
});
