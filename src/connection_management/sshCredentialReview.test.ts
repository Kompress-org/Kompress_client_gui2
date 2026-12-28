import assert from "node:assert/strict";
import test from "node:test";
import { credentialChange, remainingCredentialChange, reviewSshChange } from "./sshCredentialReview.ts";
import { runGuardedAction } from "../shared/utils/guardedAction.ts";

test("saving, offline saving and trusting a retry review stored SSH credentials before any write", async () => {
  for (const operation of ["test", "offline", "retry"] as const) {
    for (const change of ["replace", "clear"] as const) {
      const calls: string[] = [];
      const save = (allow: boolean) => runGuardedAction(() => true,
        () => reviewSshChange(change, operation, false, async () => "password", async (risk) => {
          calls.push(risk);
          return allow;
        }), () => calls.push("write"));
      assert.equal(await save(false), false);
      assert.deepEqual(calls, [change]);
      assert.equal(await save(true), true);
      assert.deepEqual(calls, [change, change, "write"]);
    }
  }
});

test("SSH review distinguishes unchanged, new and stored credentials and fails closed on lookup errors", async () => {
  assert.equal(credentialChange("auto", false, false, false), null);
  assert.equal(credentialChange("auto", true, false, false), "clear");
  assert.equal(credentialChange("private_key", false, false, true), null);
  assert.equal(credentialChange("private_key", false, true, false), "replace");
  assert.equal(credentialChange("password", false, false, true), "replace");
  assert.equal(await reviewSshChange(null, "test", false, async () => assert.fail(), async () => assert.fail()), true);
  assert.equal(await reviewSshChange("replace", "test", true, async () => "auto", async () => assert.fail()), true);
  assert.equal(await reviewSshChange(null, "test", true, async () => "private_key", async (risk) => risk !== "rollback"), false);
  await assert.rejects(reviewSshChange("clear", "retry", false, async () => { throw new Error("locked"); }, async () => assert.fail()), /locked/);
});

test("retry and offline save skip persisted SSH changes and recheck credentials removed by rollback", async () => {
  for (const operation of ["retry", "offline"] as const) {
    for (const original of ["replace", "clear"] as const) {
      const retained = remainingCredentialChange(original, false);
      assert.equal(retained, null);
      assert.equal(await reviewSshChange(retained, operation, false, async () => assert.fail(), async () => assert.fail()), true);

      const removed = remainingCredentialChange(original, true);
      assert.equal(removed, original);
      assert.equal(await reviewSshChange(removed, operation, true, async () => "auto", async () => assert.fail()), true);
      assert.equal(await reviewSshChange(removed, operation, true, async () => "password", async risk => {
        assert.equal(risk, original);
        return false;
      }), false);
    }
  }
});
