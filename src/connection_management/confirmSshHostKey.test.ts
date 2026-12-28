import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadSource } from "../shared/test/loadSource.ts";

const { confirmSshHostKey } = loadSource("connection_management/confirmSshHostKey") as typeof import("./confirmSshHostKey");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("../shared/utils/confirmService");
afterEach(() => registerInteractionDialogHandler(null));

test("SSH trust requires an explicit reconnect choice with endpoint and both fingerprints visible", async () => {
  const endpoint = "ssh://user@example.com:2200/localhost:50051";
  const mismatch = { hostPort: "example.com:2200", expected: "SHA256:prior", actual: "SHA256:offered" };
  for (const answer of ["cancel", null, "confirm", "trust"]) {
    for (const locked of [false, true]) {
      registerInteractionDialogHandler(async dialog => {
        assert.equal(dialog.aboveConnectionLock, locked);
        assert.match(String(dialog.description), /replaces the saved key and reconnects/);
        assert.equal(dialog.body, `SSH host · ${mismatch.hostPort}\n${endpoint}\n\nExpected host key: SHA256:prior\n\nCurrent host key: SHA256:offered`);
        assert.deepEqual(dialog.buttons.map(b => b.label), ["Cancel", "Trust SSH host key and reconnect"]);
        return answer;
      });
      assert.equal(await confirmSshHostKey(endpoint, mismatch, locked), answer === "trust");
    }
  }
});
