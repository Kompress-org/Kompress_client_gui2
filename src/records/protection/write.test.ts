import test from "node:test";
import assert from "node:assert/strict";
import { Cause, Outcome, covers, type Edit, type Pass } from "./model.ts";
import { EditSession, type Prompt } from "./write.ts";

const record = { profile: "shop", table: "Lines", id: "8" };
const subject = { kind: "update", record } as const;
const edit: Edit = { kind: "update", id: record.id, revision: "3", data: { note: "corrected" } };
const pass: Pass = { ...subject, revision: "3", confirmation: { challenge: "fresh", code: "5FAG" }, reasons: [{
  cause: Cause.ManualLock, outcome: Outcome.EditOnce, columns: [], owner: null, source: null, sourceLabel: "",
  protectedAt: null, protectedBy: "", note: "", sourceReplaces: false,
}] };
const unexpected = async (): Promise<never> => assert.fail("unexpected action");
const actions = { subject, edit, normal: unexpected, apply: unexpected, preview: unexpected, confirm: unexpected, ask: unexpected };
const session = () => new EditSession(() => {});

test("cancel, navigation and one completed save drop the confirmation even across an open question", async () => {
  const gate = session();
  const signal = gate.signal;
  const question = gate.allow({ ...subject, columns: ["note"] }, async request => {
    assert.equal(request.signal, signal);
    return pass;
  });
  gate.drop();
  assert.ok(signal.aborted);
  assert.equal(await question, false);
  assert.equal(gate.pass, null);
  gate.pass = pass;
  assert.ok(!covers(pass, { ...subject, record: { ...record, id: "9" } }, ["note"]));
  assert.ok(!covers({ ...pass, reasons: [...pass.reasons, { ...pass.reasons[0], columns: ["price"], outcome: Outcome.Final }] }, subject, ["price"]));
  assert.equal(await gate.write({ ...actions, apply: async () => "saved" }), "saved");
  assert.equal(gate.pass, null);
  assert.equal(await gate.write({ ...actions, normal: async () => "ordinary" }), "ordinary");
});

test("stale confirmation reviews again and resubmits the unchanged edit with the new code", async () => {
  const gate = session();
  gate.pass = pass;
  const calls: string[] = [];
  await gate.write({ ...actions, apply: async (change, code) => {
    assert.equal(change, edit);
    calls.push(code.code);
    if (code === pass.confirmation) throw JSON.stringify({ kind: "protection-stale" });
    return true;
  }, ask: async request => {
    assert.ok(request.stale);
    assert.deepEqual(request.columns, ["note"]);
    return { ...pass, confirmation: { challenge: "new", code: "BB82" } };
  } });
  assert.deepEqual(calls, ["5FAG", "BB82"]);
});

test("review required previews and applies with the same confirmation and the reviewed token", async () => {
  const gate = session();
  gate.pass = pass;
  const calls: (string | null)[] = [];
  const preview = { preview_token: "token", changes: [], records: [], refreshed_sources: [], underlying_copies: [], owner: null, hidden_records: 0 };
  await gate.write({ ...actions, apply: async (_, confirmation, token) => {
    assert.equal(confirmation, pass.confirmation);
    calls.push(token);
    if (!token) throw { kind: "review-required" };
    return true;
  }, preview: async (_, confirmation) => {
    assert.equal(confirmation, pass.confirmation);
    return preview;
  }, confirm: async shown => shown === preview });
  assert.deepEqual(calls, [null, "token"]);
  gate.pass = pass;
  const cancelled = await gate.write({ ...actions, apply: async (_edit, _confirmation, token) => {
    assert.equal(token, null);
    throw { kind: "review-required" };
  }, preview: async () => preview, confirm: async () => {
    gate.drop();
    return true;
  } });
  assert.equal(cancelled, null);
  assert.equal(gate.pass, null);
});

test("a line insert uses the owner's confirmation and a delete uses the line's own confirmation", async () => {
  for (const change of [
    { kind: "insert", data: { order: "4" }, operation: { id: "op", created_at: "2026-03-01T10:00:00Z" } },
    { kind: "delete", id: "8", revision: "3" },
  ] satisfies Edit[]) {
    const gate = session();
    const target = { kind: change.kind, record: change.kind === "insert" ? { ...record, table: "Orders", id: "4" } : record };
    gate.pass = { ...pass, ...target };
    assert.equal(await gate.write({ ...actions, subject: target, edit: change,
      apply: async (value, code) => value === change && code === pass.confirmation }), true);
  }
});

test("a late lock uses refusal metadata and bulk or unrelated writes never get a pass", async () => {
  for (const bulk of [true, false]) for (const other of [true, false]) {
    const gate = session();
    if (bulk) gate.pass = pass;
    const target = other ? { ...record, id: "12" } : record;
    const ask = async (prompt: Prompt) => {
      assert.deepEqual(prompt.record, target);
      assert.equal(!!prompt.explainOnly, bulk || other);
      return pass;
    };
    const result = await gate.write({ ...actions, bulk, ask,
      normal: async () => { throw { kind: "record-protected", record: target }; },
      apply: async () => true });
    assert.equal(result, bulk || other ? null : true);
  }
});
