import test from "node:test";
import assert from "node:assert/strict";
import { Cause, Outcome, choosesOwner, lineOwner, locked, matchesCode, outcomeFor, statusFor, type Reason } from "./model.ts";

const reason = (outcome: Reason["outcome"], ...columns: string[]): Reason => ({
  cause: Cause.ManualLock, outcome, columns, source: null, owner: null, sourceLabel: "",
  periodId: null, protectedAt: null, protectedBy: "", note: "", sourceReplaces: false,
});

const record = { profile: "shop", table: "Orders", id: "4" };

test("keystrokes pass immediately before status arrives or when a parent cannot be read", () => {
  for (const kind of ["update", "insert"] as const) {
    let value = "";
    for (const key of "abc") {
      if (!locked({ kind, record }, ["note"], undefined, null)) value += key;
    }
    assert.equal(value, "abc");
    assert.equal(locked({ kind, record }, ["note"], { record }, null), false);
  }
});

test("a refresh keeps the last status only for the same record or parent", () => {
  const last = { record, row: { protections: [reason(Outcome.EditOnce)] } };
  for (const kind of ["update", "insert"] as const) {
    assert.equal(locked({ kind, record }, ["note"], statusFor({ ...record }, last), null), true);
    assert.equal(locked({ kind, record }, ["note"], { record, row: { protections: [] } }, null), false);
    assert.equal(statusFor({ ...record, id: "5" }, last), undefined);
    assert.equal(statusFor({ ...record, profile: "other" }, last), undefined);
  }
});

test("a new line ignores parent column locks except Sales", () => {
  const subject = { kind: "insert", record } as const;
  const column = reason(Outcome.Final, "total");
  const sales = { ...reason(Outcome.EditOnce, "state"), cause: Cause.SalesDocument };
  assert.equal(locked(subject, ["total"], { record, row: { protections: [column] } }, null), false);
  assert.equal(locked(subject, ["note"], { record, row: { protections: [column, sales] } }, null), true);
  assert.equal(outcomeFor([column, sales], [], true), Outcome.EditOnce);
  assert.equal(outcomeFor([column, reason(Outcome.ResolveFirst)], [], true), Outcome.ResolveFirst);
  assert.equal(outcomeFor([column], []), Outcome.Final);
});

test("a new line can leave a protected owner but a saved line cannot", () => {
  assert.ok(choosesOwner({ kind: "insert", record }, ["order"], "order"));
  assert.ok(!choosesOwner({ kind: "insert", record }, ["order", "note"], "order"));
  assert.ok(!choosesOwner({ kind: "insert", record }, ["note"], undefined));
  assert.ok(!choosesOwner({ kind: "update", record }, ["order"], "order"));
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
