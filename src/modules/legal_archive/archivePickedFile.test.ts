import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { Entry } from "./api";

const { archivePickedFile } = loadSource("modules/legal_archive/archivePickedFile") as typeof import("./archivePickedFile");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService");
afterEach(() => registerInteractionDialogHandler(null));

test("legal archive asks about the chosen file before reading and rechecks the profile before storing", async () => {
  const path = "C:\\private\\terms.PDF";
  const content = Uint8Array.of(1, 2, 3);
  for (const answer of ["cancel", null, "stale", "changed-during-read", "confirm"]) {
    const calls: string[] = [];
    let active = true;
    registerInteractionDialogHandler(async dialog => {
      calls.push("ask");
      assert.match(String(dialog.description), /terms.PDF.*application\/pdf.*Books.*ten years by default/);
      assert.doesNotMatch(String(dialog.description), /private/);
      if (answer === "stale") active = false;
      return answer === "cancel" || answer === null ? answer : "confirm";
    });
    await archivePickedFile("Books", path, () => active, async input => {
      calls.push("read");
      assert.equal(input, path);
      if (answer === "changed-during-read") active = false;
      return content;
    }, async (profile, file) => {
      calls.push("store");
      assert.equal(profile, "Books");
      assert.deepEqual(file, { title: "terms.PDF", media_type: "application/pdf", content });
      return { id: "8" } as Entry;
    });
    assert.deepEqual(calls, answer === "confirm" ? ["ask", "read", "store"] : answer === "changed-during-read" ? ["ask", "read"] : ["ask"]);
  }
});
