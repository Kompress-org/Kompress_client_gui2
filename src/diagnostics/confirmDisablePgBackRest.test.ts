import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../shared/test/loadSource.ts";

const { confirmDisablePgBackRest } = loadSource("diagnostics/confirmDisablePgBackRest") as typeof import("./confirmDisablePgBackRest");

test("disabling pgBackRest distinguishes managed operations from retained backups and WAL archiving", async () => {
  for (const answer of [false, true]) {
    const result = await confirmDisablePgBackRest("erp.example", "production", async request => {
      assert.equal(request.confirmLabel, "Disable pgBackRest");
      assert.match(String(request.description), /erp.example.*production.*stops managed pgBackRest actions and health checks/);
      assert.match(String(request.description), /Existing backups stay in place and WAL archiving continues/);
      return answer;
    }, () => true);
    assert.equal(result, answer);
  }
  assert.equal(await confirmDisablePgBackRest("old.example", "production", async () => true, () => false), false);
});
