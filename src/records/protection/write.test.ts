import test from "node:test";
import assert from "node:assert/strict";
import { Cause, Outcome, covers, type Edit, type Pass } from "./model.ts";
import { EditSession, type Prompt } from "./write.ts";
import { reviewProtection } from "./review.ts";
import { RecordDelivery, type RecordStatus } from "../lib/lifecycle.ts";
import { loadSource } from "../../shared/test/loadSource.ts";

const record = { profile: "shop", table: "Lines", id: "8" };
const subject = { kind: "update", record } as const;
const edit: Edit = { kind: "update", id: record.id, revision: "3", data: { note: "corrected" } };
const pass: Pass = { ...subject, revision: "3", confirmation: { challenge: "fresh", code: "5FAG" }, reasons: [{
  cause: Cause.ManualLock, outcome: Outcome.EditOnce, columns: [], owner: null, source: null, sourceLabel: "",
  periodId: null, protectedAt: null, protectedBy: "", note: "", sourceReplaces: false,
}] };
const unexpected = async (): Promise<never> => assert.fail("unexpected action");
const actions = { subject, edit, normal: unexpected, apply: unexpected, preview: unexpected, confirm: unexpected, ask: unexpected };
const session = () => new EditSession(() => {});

const status = async (): Promise<RecordStatus> => ({
  supported: true, dynamic: true, state: "open", manual: false, retired: null, inherited: false,
  ownerTable: null, ownerId: null, ownerLinkColumn: null, ownerRetired: false, protections: [],
  deliveryState: RecordDelivery.None, deliveryReason: "", revision: "3",
});

test("OPEN after a refusal asks about the calculated field despite a stricter unrelated one", async () => {
  const reasons = [{ ...pass.reasons[0], columns: ["total"] },
    { ...pass.reasons[0], cause: Cause.FilledFromRecord, outcome: Outcome.ResolveFirst, columns: ["customer"] }];
  const calls: string[][] = [];
  const result = await session().write({ ...actions,
    normal: async () => { throw { kind: "record-protected", record }; },
    ask: async prompt => {
      const shown = await reviewProtection(prompt, { status, review: async (target, revision, columns, newLine) => {
        assert.deepEqual(target, record);
        assert.equal(revision, pass.revision);
        assert.equal(newLine, false);
        calls.push(columns);
        return columns.includes("total") ? { outcome: Outcome.EditOnce, reasons, confirmation: pass.confirmation }
          : { outcome: Outcome.Open, reasons, confirmation: null };
      } });
      assert.deepEqual(shown.reasons, [reasons[0]]);
      assert.equal(shown.review.confirmation, pass.confirmation);
      return { ...pass, reasons: shown.review.reasons };
    },
    apply: async (change, code) => change === edit && code === pass.confirmation,
  });
  assert.equal(result, true);
  assert.deepEqual(calls, [["note"], ["note", "total"]]);
});

test("OPEN after a refusal explains the whole record when no code can help", async () => {
  const reasons = [{ ...pass.reasons[0], cause: Cause.BankMatch, outcome: Outcome.ResolveFirst, columns: ["total"] }];
  const shown = await reviewProtection({ ...subject, columns: ["note"], refused: true }, { status,
    review: async (_, _revision, columns) => ({ outcome: columns.length ? Outcome.Open : Outcome.ResolveFirst, reasons, confirmation: null }) });
  assert.equal(shown.review.outcome, Outcome.ResolveFirst);
  assert.deepEqual(shown.reasons, reasons);
});

test("a confirmation from an earlier revision is left out and the refusal asks for a new code", async () => {
  const gate = session();
  gate.pass = { ...pass, revision: "2" };
  const calls: string[] = [];
  const result = await gate.write({ ...actions,
    normal: async () => { calls.push("normal"); throw { kind: "record-protected", record }; },
    ask: async () => pass,
    apply: async (_, code) => { calls.push(code.code); return true; } });
  assert.equal(result, true);
  assert.deepEqual(calls, ["normal", pass.confirmation.code]);
});

test("a stricter calculation after confirmation explains the whole record without retrying", async () => {
  const gate = session();
  gate.pass = pass;
  const result = await gate.write({ ...actions,
    apply: async () => { throw { kind: "record-protected", record }; },
    ask: async prompt => {
      assert.deepEqual(prompt.columns, []);
      assert.ok(prompt.explainOnly);
      return pass;
    },
  });
  assert.equal(result, null);
});

test("a shared table refusal reviews and retries in the submitted profile", async () => {
  const global = { ...record, profile: "global" };
  const result = await session().write({ ...actions,
    normal: async () => { throw { kind: "record-protected", record: global }; },
    ask: async prompt => {
      assert.equal(prompt.record, record);
      assert.ok(!prompt.explainOnly);
      return pass;
    },
    apply: async (_, code) => code === pass.confirmation,
  });
  assert.equal(result, true);
  assert.ok(!covers({ ...pass, record: global }, subject, ["note"]));
});

test("saving only a free field does not send the confirmation for another field", async () => {
  const gate = session();
  gate.pass = { ...pass, reasons: [{ ...pass.reasons[0], columns: ["price"] }] };
  assert.equal(await gate.write({ ...actions, normal: async () => "ordinary" }), "ordinary");
  assert.equal(gate.pass, null);
});

test("only an insert asks for a new line review of the parent", async () => {
  for (const kind of ["insert", "delete"] as const) {
    await reviewProtection({ record, kind, columns: [] }, { status, review: async (_, _revision, columns, newLine) => {
      assert.deepEqual(columns, []);
      assert.equal(newLine, kind === "insert");
      return { outcome: Outcome.Open, reasons: [], confirmation: null };
    } });
  }
});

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

test("protected updates, owner previews and new lines send the same price choices", async t => {
  const { protectionApi } = loadSource("records/protection/api") as typeof import("./api");
  const transport = loadSource("shared/api/transport") as typeof import("../../shared/api/transport");
  const { PricingChoiceKind } = loadSource("modules/pricing/lib/pricing") as typeof import("../../modules/pricing/lib/pricing");
  const choices = [{ binding_id: "9223372036854775807", kind: PricingChoiceKind.Manual,
    fingerprint: "a".repeat(64), reason: "Agreed price", conversion_options: null }];
  const calls: (string | null)[] = [];
  t.mock.method(transport, "invoke", async (command: string, args: {
    edit: Edit; pricingChoices: typeof choices; confirmation: Pass["confirmation"]; reviewToken: string | null;
  }, mode: string) => {
    assert.equal(command, "protected_change");
    assert.equal(mode, "editor");
    assert.equal(args.pricingChoices, choices);
    assert.equal(args.confirmation, pass.confirmation);
    calls.push(args.reviewToken);
    if (args.edit.kind === "update" && args.reviewToken === null) throw { kind: "review-required" };
    if (args.reviewToken === "") return { preview_token: "reviewed" };
    return { success: true };
  });
  for (const change of [
    { kind: "update", id: record.id, revision: "3", data: { price: "12.50" } },
    { kind: "insert", data: { order: "4", price: "12.50" }, operation: { id: "op", created_at: "2026-03-01T10:00:00Z" } },
  ] satisfies Edit[]) {
    const gate = session();
    const target = { kind: change.kind, record: change.kind === "insert" ? { ...record, table: "Orders", id: "4" } : record };
    gate.pass = { ...pass, ...target };
    const result = await gate.write({ ...actions, ...protectionApi.changes(record.profile, record.table, choices),
      subject: target, edit: change, confirm: async () => true });
    assert.ok(result?.success);
  }
  assert.deepEqual(calls, [null, "", "reviewed", null]);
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
