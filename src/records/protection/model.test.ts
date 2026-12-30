import test from "node:test";
import assert from "node:assert/strict";
import { Cause, Outcome, lineOwner, matchesCode, outcomeFor, type Reason } from "./model.ts";

const reason = (outcome: Reason["outcome"], ...columns: string[]): Reason => ({
  cause: Cause.ManualLock, outcome, columns, source: null, owner: null, sourceLabel: "",
  protectedAt: null, protectedBy: "", note: "", sourceReplaces: false,
});

test("only reasons covering the requested fields compete and an issued invoice wins", () => {
  const reasons = [reason(Outcome.EditOnce, "note", "price"), reason(Outcome.Final, "price"),
    reason(Outcome.ResolveFirst, "date")];
  assert.equal(outcomeFor(reasons, ["customer"]), Outcome.Open);
  assert.equal(outcomeFor(reasons, ["note"]), Outcome.EditOnce);
  assert.equal(outcomeFor(reasons, ["date", "note"]), Outcome.ResolveFirst);
  assert.equal(outcomeFor(reasons, ["price", "date"]), Outcome.Final);
  assert.equal(outcomeFor(reasons, []), Outcome.Final);
  assert.equal(outcomeFor([...reasons, reason(Outcome.CreateCopy)], ["price"]), Outcome.CreateCopy);
});

test("a pasted code needs exactly four characters and ignores letter case", () => {
  const challenge = { challenge: "a", code: "3NZB" };
  assert.ok(matchesCode("3nZb", challenge));
  for (const value of ["3nZ", "3nzb ", "3NZ2", "3nzb5", ""]) assert.ok(!matchesCode(value, challenge));
  assert.ok(!matchesCode("3NZB", null));
});

test("an insert follows only the declared owner link and preserves its full id", () => {
  const fields = [{ dataKey: "order", linkTargetTable: "Orders" }, { dataKey: "product", linkTargetTable: "Products" }];
  const values = { order: "9223372036854775807", product: "3" };
  assert.deepEqual(lineOwner("a", "order", fields, values), { profile: "a", table: "Orders", id: values.order });
  assert.equal(lineOwner("a", null, fields, values), null);
  assert.equal(lineOwner("a", "order", fields, { product: "3" }), null);
});
