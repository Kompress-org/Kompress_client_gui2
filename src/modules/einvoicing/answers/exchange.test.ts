import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { Answers, Entry } from "./model";

const { Delivery, Finding, Status, View } = loadSource("modules/einvoicing/answers/model") as typeof import("./model");
const { createExchange } = loadSource("modules/einvoicing/answers/exchange") as typeof import("./exchange");
const { decidedOutcome, End, messageOutcome, needsContact, outcomeText } = loadSource("modules/einvoicing/answers/outcome") as typeof import("./outcome");
const { translate: tr } = loadSource("i18n") as typeof import("../../../i18n");

const entry = (status: Entry["answer"]["status"], delivery: Entry["delivery"], changes: Partial<Entry> = {}): Entry => ({
  answer: { status, reason_code: null, reason: "" }, created_at: "2026-12-01T10:00:00Z", delivery, saved_decision: null, resolution: null,
  retry_after_seconds: null, from_postman: false, decision_only: false, ...changes,
});
const answers = (approval: 0 | 1 | 2 | 3, changes: Partial<Answers> = {}): Answers => ({
  allowed: Object.values(Status), can_decide: true, answer_token: "r1", state: View.Current, history_read: 1, can_resolve: false, problem: null,
  decision: { approval, decided_at: "", decided_by: "", note: "" }, summary: { environment: 2, latest: null, answer_by: "" }, history: [], ...changes,
});
const target = { profile_name: "global", channel: "One", id: "7" };
const words = { side: "supplier", kind: "invoice" } as const;
const unknown = entry(Status.Rejected, Delivery.Unknown);
const before = answers(3, { can_resolve: true, allowed: [], history: [entry(Status.Received, Delivery.Sent), unknown] });
const resolved = (finding: 1 | 2, delivery: Entry["delivery"]) =>
  answers(3, { history: [before.history[0], { ...unknown, delivery, resolution: { finding, recorded_by: "Anna", recorded_at: "2026-12-02T10:00:00Z" } }] });

/** A postman that answers in the given order. A text is a refusal or a lost reply. */
function postman(reads: (Answers | string)[], writes: (Answers | string)[] = []) {
  const asked: string[] = [];
  const next = async (kind: string, replies: (Answers | string)[]) => {
    asked.push(kind);
    const reply = replies.shift();
    if (reply === undefined) assert.fail(`nobody expected another ${kind}`);
    if (typeof reply === "string") throw reply;
    return reply;
  };
  const updates: Answers[] = [];
  const exchange = createExchange(target, view => updates.push(view), { read: () => next("read", reads), record: () => next("record", writes) });
  return { asked, updates, exchange };
}

test("a saved decision says at once what the supplier learns and never waits for the end of a message", () => {
  assert.equal(outcomeText(decidedOutcome({ tellSupplier: null }), words), "The supplier was not told.");
  assert.equal(outcomeText(decidedOutcome({ tellSupplier: unknown.answer }), words), "The message to the supplier is on its way. You do not have to wait for it.");
});

test("every end of a message says whether the supplier knows and whether they have to be told another way", () => {
  const texts: [Entry["delivery"], string, boolean][] = [
    [Delivery.Sent, "The supplier has been told.", false],
    [Delivery.Sandbox, "Test only, nothing went to the supplier.", false],
    [Delivery.Queued, "The message is waiting at iPoštár and will be sent by itself.", false],
    [Delivery.NotSupported, "This supplier cannot receive answers through Peppol, so they do not know yet. Contact them another way.", true],
    [Delivery.NotPeppol, "This document did not arrive through Peppol. Contact the supplier another way.", true],
    [Delivery.Failed, "The supplier was not told, the message did not go out.", false],
    [Delivery.Invalid, "Not sent. The answer did not pass Peppol validation.", false],
    [Delivery.Unknown, "It is not known whether the message went out. Check it on iPoštár’s website.", false],
    [Delivery.Forbidden, `The supplier was not told, the message did not go out. ${tr("postman-answer-forbidden")}`, false],
  ];
  for (const [delivery, text, contact] of texts) {
    const outcome = messageOutcome(entry(Status.Rejected, delivery));
    assert.deepEqual([outcomeText(outcome, words), needsContact(outcome)], [text, contact]);
  }
  assert.equal(outcomeText(messageOutcome(entry(Status.Disputed, Delivery.Sent)), { ...words, side: "customer" }), "The customer has been told.");
});

test("what a person found on the postman’s website closes the open message", async () => {
  for (const [finding, delivery, text] of [[Finding.Sent, Delivery.Sent, "The supplier has been told."], [Finding.NotSent, Delivery.NotSent, "The supplier was not told, the message did not go out."]] as const) {
    const { exchange, asked, updates } = postman([before], [resolved(finding, delivery)]);
    await exchange.read();
    assert.equal(outcomeText((await exchange.record(finding))!, words), text);
    assert.deepEqual([asked, updates.length, exchange.current().work], [["read", "record"], 2, ""]);
  }
});

test("a finding whose reply was lost is looked up once and never sent again", async () => {
  const through = postman([before, resolved(Finding.Sent, Delivery.Sent)], ["The server is gone"]);
  await through.exchange.read();
  assert.deepEqual([(await through.exchange.record(Finding.Sent))!.end, through.exchange.current().error, through.asked], [End.Told, "", ["read", "record", "read"]]);
  // There is no trace of it, so the refusal is told.
  const refused = postman([before, before], ["Not allowed"]);
  await refused.exchange.read();
  assert.deepEqual([await refused.exchange.record(Finding.Sent), refused.exchange.current().error], [undefined, "Not allowed"]);
  // When even the state can not be read, nothing can be confirmed until it can.
  const gone = postman([before, "Still gone"], ["The server is gone"]);
  await gone.exchange.read();
  assert.equal((await gone.exchange.record(Finding.Sent))!.end, End.Unknown);
  const { view, error } = gone.exchange.current();
  assert.deepEqual([view!.allowed, view!.can_resolve, error], [[], false, "The server is gone"]);
});

test("only one question or write runs at a time and a closed page takes no late reply", async () => {
  let release = (_view: Answers) => {};
  const updates: Answers[] = [];
  let reads = 0;
  const exchange = createExchange(target, view => updates.push(view), {
    read: () => { reads++; return new Promise<Answers>(resolve => { release = resolve; }); }, record: async () => assert.fail("nothing may be recorded before the state is known"),
  });
  const first = exchange.read();
  const second = exchange.read();
  assert.equal(await exchange.record(Finding.Sent), undefined);
  release(answers(1));
  await Promise.all([first, second]);
  assert.deepEqual([reads, updates.length, exchange.current().work], [1, 1, ""]);
  const late = exchange.read();
  exchange.close();
  release(answers(2));
  await late;
  assert.equal(updates.length, 1);
  // A page mounted again starts anew.
  exchange.open();
  const again = exchange.read();
  release(answers(3));
  await again;
  assert.equal(exchange.current().view!.decision.approval, 3);
});
