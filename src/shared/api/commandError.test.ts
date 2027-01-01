import assert from "node:assert/strict";
import test from "node:test";
import { grpcErrorCode } from "../../connection_management/recovery.ts";
import { saveWithReview } from "../../records/lib/ownerMoves.ts";
import { readCommandError, refusedBecause } from "./commandError.ts";

const FAILED_PRECONDITION = 9;
const ABORTED = 10;

test("a stale record is recognized by its reason and keeps the code the server sent", () => {
  for (const code of [FAILED_PRECONDITION, ABORTED]) {
    const raw = JSON.stringify({ kind: "row-stale", code, reason: "row-stale", message: "row changed" });
    for (const error of [raw, new Error(raw), JSON.parse(raw)]) {
      const details = readCommandError(error);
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

test("an error keeps its code, its reason, its key and its named values, and is never read from its text", () => {
  const sent = {
    kind: "grpc", code: 9, reason: null, message: "row-stale: the period is closed",
    message_key: "server-period-closed", args: { period: "2026" },
  };
  for (const error of [sent, JSON.stringify(sent), new Error(JSON.stringify(sent))]) {
    assert.deepEqual(readCommandError(error), sent);
    assert.equal(refusedBecause(error, "row-stale", "review-required"), false);
  }
  assert.equal(refusedBecause({ ...sent, reason: "row-id-conflict" }, "row-stale", "row-id-conflict"), true);
  for (const error of ["The record is stale", "{broken", "[]", "9", null, undefined, {}, new Error("row-stale"), { code: 9 }]) {
    assert.equal(readCommandError(error), null);
    assert.equal(refusedBecause(error, "row-stale"), false);
  }
});

test("a refusal that only has its text is one of the app itself", () => {
  // Blueprint files and a few pages name the text by its older field.
  const error = readCommandError({ i18n_key: "blueprint-file-invalid", args: { line: "3" } });
  assert.deepEqual(error, { kind: "app", code: null, reason: null, message: "", message_key: "blueprint-file-invalid", args: { line: "3" } });
  assert.equal(grpcErrorCode({ i18n_key: "blueprint-file-invalid" }), null);
});
