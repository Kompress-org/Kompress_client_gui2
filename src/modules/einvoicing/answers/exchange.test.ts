import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { Answers, Entry } from "./model";
import type { Outcome } from "./outcome";

const { Delivery, Finding, Status, submission, View } = loadSource("modules/einvoicing/answers/model") as typeof import("./model");
const { createExchange } = loadSource("modules/einvoicing/answers/exchange") as typeof import("./exchange");
const { End, isFinished, needsContact, outcomeOf, outcomeText } = loadSource("modules/einvoicing/answers/outcome") as typeof import("./outcome");
const { translate: tr } = loadSource("i18n") as typeof import("../../../i18n");

const entry = (status: Entry["answer"]["status"], delivery: Entry["delivery"], changes: Partial<Entry> = {}): Entry => ({
  answer: { status, reason_code: null, reason: "" }, created_at: "2026-12-01T10:00:00Z", delivery, saved_decision: null, resolution: null,
  retry_after_seconds: null, from_postman: false, ...changes,
});
const answers = (approval: 0 | 1 | 2 | 3, changes: Partial<Answers> = {}): Answers => ({
  allowed: Object.values(Status), can_decide: true, revision: "r1", state: View.Current, history_read: 1, can_resolve: false, problem: null,
  decision: { approval, decided_at: "", decided_by: "", note: "" }, summary: { environment: 2, latest: null, answer_by: "" }, history: [], ...changes,
});
const target = { profile_name: "global", channel: "One", id: "7" };
const words = { side: "supplier", kind: "invoice" } as const;
const quiet = submission(true, Status.Accepted, false, "", null, "");
const loud = submission(true, Status.Accepted, true, "", null, "");
const rejection = submission(true, Status.Rejected, true, "", 7, "Too much");
const question = submission(false, Status.Disputed, true, "", 14, "Why?");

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
  const exchange = createExchange(target, view => updates.push(view), {
    read: () => next("read", reads), send: () => next("send", writes), record: () => next("record", writes),
  });
  return { asked, updates, exchange };
}
async function confirm(reads: (Answers | string)[], writes: (Answers | string)[], request = quiet) {
  const { asked, exchange, updates } = postman(reads, writes);
  await exchange.read();
  const outcome = await exchange.send(request);
  return { asked, outcome, state: exchange.current(), updates };
}

test("a decision without a message is saved and says that nobody was told", async () => {
  const { asked, outcome, updates, state } = await confirm([answers(1)], [answers(2)]);
  assert.deepEqual(asked, ["read", "send"]);
  assert.deepEqual(outcome, { end: End.Untold, decision: 2 });
  assert.equal(outcomeText(outcome!, words), "Approved. The supplier was not told.");
  assert.ok(isFinished(outcome!) && updates.length === 2 && !state.work && !state.error);
});

test("every end of a message keeps the saved decision apart from it", () => {
  const before = answers(1);
  const saved = { approval: 3, decided_at: "", decided_by: "", note: "" } as const;
  const end = (delivery: Entry["delivery"], request = rejection, view = answers(3)) =>
    outcomeOf(before, { ...view, history: [entry(request.answer.status, delivery, { answer: request.answer, saved_decision: view.decision.approval === 3 ? saved : null })] }, request)!;
  const texts: [Entry["delivery"], string, boolean, boolean][] = [
    [Delivery.Sent, "Rejected. The supplier has been told.", true, false],
    [Delivery.Sandbox, "Rejected. Test only, nothing went to the supplier.", true, false],
    [Delivery.Queued, "Rejected. The message is waiting at iPoštár and will be sent by itself.", true, false],
    [Delivery.NotSupported, "Rejected. This supplier cannot receive answers through Peppol, so they do not know yet. Contact them another way.", false, true],
    [Delivery.NotPeppol, "Rejected. This document did not arrive through Peppol. Contact the supplier another way.", false, true],
    [Delivery.Failed, "Rejected. The message was not sent.", false, false],
    [Delivery.Invalid, "Rejected. Not sent. The answer did not pass Peppol validation.", false, false],
    [Delivery.Unknown, "Rejected. It is not known whether the message went out. Check it on iPoštár’s website.", false, false],
  ];
  for (const [delivery, text, finished, contact] of texts) {
    const outcome = end(delivery);
    assert.deepEqual([outcomeText(outcome, words), isFinished(outcome), needsContact(outcome)], [text, finished, contact]);
  }
  assert.equal(outcomeText(end(Delivery.Forbidden), words), `Rejected. The message was not sent. ${tr("postman-answer-forbidden")}`);
  // A question decides nothing.
  assert.equal(outcomeText(end(Delivery.Sent, question, answers(1)), { ...words, side: "customer" }), "The customer has been told.");
  // The answer listed by the postman is not the one that was just sent.
  assert.equal(outcomeOf(before, answers(1, { history: [entry(Status.Rejected, Delivery.Sent, { from_postman: true })] }), rejection), undefined);
});

test("a message a colleague sent meanwhile is never reported as ours", async () => {
  const theirs = entry(Status.Accepted, Delivery.Sent), ours = entry(Status.Rejected, Delivery.Sent, { answer: rejection.answer });
  // Peter approved the invoice and told the supplier while Anna was writing why she rejects it.
  const late = await confirm([answers(1)], [answers(2, { state: View.Changed, history: [theirs] })], rejection);
  assert.deepEqual(late.outcome, { end: End.Changed, decision: 0 });
  // Two people rejected it with other words.
  const other = entry(Status.Rejected, Delivery.Sent, { answer: { ...rejection.answer, reason: "Not ours" } });
  assert.equal(outcomeOf(answers(1), answers(3, { state: View.Changed, history: [other] }), rejection)!.end, End.Changed);
  // The words are the same for almost every reason. The supplier heard of the quantity and never of the price.
  const quantity = await confirm([answers(1)], [answers(3, { state: View.Changed, history: [entry(Status.Rejected, Delivery.Sent, { answer: { ...rejection.answer, reason_code: 8 } })] })], rejection);
  assert.deepEqual(quantity.outcome, { end: End.Changed, decision: 0 });
  // Hers went out and a later one of somebody else does not hide it.
  assert.equal(outcomeOf(answers(1), answers(3, { history: [ours, entry(Status.Rejected, Delivery.Failed)] }), rejection)!.entry, ours);
  // She told nobody, but the supplier knows it from him.
  for (const state of [View.Changed, View.Current]) assert.equal(outcomeOf(answers(1), answers(2, { state, history: [theirs] }), quiet)!.end, End.Changed);
});

test("a postman that can not be asked first changes nothing and keeps the request possible later", async () => {
  const problem = { kind: 5, message: "No answer", until: "", since: "" } as const;
  const { asked, outcome, state } = await confirm([answers(1)], [answers(1, { state: View.Offline, allowed: [], can_decide: false, problem })], rejection);
  assert.deepEqual(asked, ["read", "send"]);
  assert.deepEqual([outcome!.end, isFinished(outcome!)], [End.Stopped, false]);
  assert.equal(outcomeText(outcome!, words), "The postman cannot be reached. Nothing was saved or sent.");
  assert.equal(state.view!.problem, problem);
});

test("a decision about a document iPoštár does not have any more is saved, a message to the supplier is not", async () => {
  const gone = (approval: 1 | 3, changes: Partial<Entry>) => answers(approval, { state: View.NotFound, allowed: [], history: [entry(Status.Rejected, Delivery.NotFound, changes)] });
  const saved = { approval: 3, decided_at: "2026-12-28T20:00:00Z", decided_by: "Anna", note: "Incorrect price." } as const;
  // It can also disappear while the person decides.
  for (const before of [answers(1), answers(1, { state: View.NotFound, allowed: [] })]) {
    const { outcome } = await confirm([before], [gone(3, { saved_decision: saved })], submission(true, Status.Rejected, false, "Incorrect price.", null, ""));
    assert.deepEqual(outcome, { end: End.Untold, decision: 3 });
  }
  const told = await confirm([answers(1)], [gone(1, { answer: rejection.answer })], rejection);
  assert.deepEqual([told.outcome!.end, told.outcome!.decision], [End.NotSent, 0]);
  assert.equal(outcomeText(told.outcome!, words), `The message was not sent. ${tr("postman-answer-missing")}`);
  // Without the right it stays an invoice that can not be decided.
  assert.equal((await confirm([answers(1)], [answers(1, { state: View.NotFound, allowed: [], can_decide: false })])).outcome!.end, End.Stopped);
});

test("a change or a refusal at the postman is told and nothing is claimed", async () => {
  const end = async (view: Answers, request = quiet) => (await confirm([answers(1)], [view], request)).outcome!.end;
  assert.equal(await end(answers(1, { state: View.Changed })), End.Changed);
  assert.equal(await end(answers(1, { state: View.DecisionNotSaved })), End.Unsaved);
  assert.equal(await end(answers(2, { state: View.DecisionUncertain })), End.Uncertain);
  assert.equal(await end(answers(1)), End.Unsaved);
  assert.equal(await end(answers(1), question), End.NotSent);
});

test("a write whose reply was lost is looked up once and never sent again", async () => {
  // It went through.
  const through = await confirm([answers(1), answers(2)], ["The server is gone"]);
  assert.deepEqual(through.asked, ["read", "send", "read"]);
  assert.deepEqual([through.outcome!.end, through.state.error], [End.Untold, ""]);
  // The message is there, but nobody knows whether it left.
  const open = await confirm([answers(1), answers(1, { can_resolve: true, allowed: [], history: [entry(Status.Accepted, Delivery.Unknown)] })], ["The server is gone"], loud);
  assert.deepEqual(open.asked, ["read", "send", "read"]);
  assert.equal(open.outcome!.end, End.Unknown);
  // There is no trace of it, so the refusal is told and the person decides.
  const refused = await confirm([answers(1), answers(1)], ["Choose a valid reason"], rejection);
  assert.deepEqual([refused.asked.length, refused.outcome, refused.state.error], [3, undefined, "Choose a valid reason"]);
  assert.ok(refused.state.view!.can_decide);
});

test("when even the state can not be read after a lost reply, nothing can be confirmed until it can", async () => {
  for (const [request, end] of [[quiet, End.Uncertain], [loud, End.Unknown]] as const) {
    const { asked, outcome, state } = await confirm([answers(1), "Still gone"], ["The server is gone"], request);
    assert.deepEqual(asked, ["read", "send", "read"]);
    assert.equal(outcome!.end, end);
    assert.deepEqual([state.view!.allowed, state.view!.can_decide, state.view!.can_resolve, state.error], [[], false, false, "The server is gone"]);
    // The postman is off for our server too.
    const offline = await confirm([answers(1), answers(1, { state: View.Offline, allowed: [], can_decide: false })], ["The server is gone"], request);
    assert.equal(offline.outcome!.end, end);
  }
});

test("only one question or write runs at a time and a closed dialog takes no late reply", async () => {
  let release = (_view: Answers) => {};
  const updates: Answers[] = [];
  let reads = 0;
  const exchange = createExchange(target, view => updates.push(view), {
    read: () => { reads++; return new Promise<Answers>(resolve => { release = resolve; }); },
    send: async () => assert.fail("nothing may be sent before the state is known"), record: async () => assert.fail(),
  });
  const first = exchange.read();
  const second = exchange.read();
  assert.equal(await exchange.send(quiet), undefined);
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

test("what a person found on the postman’s website closes the open message", async () => {
  const unknown = entry(Status.Rejected, Delivery.Unknown);
  const before = answers(3, { can_resolve: true, allowed: [], history: [entry(Status.Received, Delivery.Sent), unknown] });
  const resolution = (finding: 1 | 2) => ({ finding, recorded_by: "Anna", recorded_at: "2026-12-02T10:00:00Z" });
  const found = async (finding: 1 | 2, delivery: Entry["delivery"]): Promise<Outcome | undefined> => {
    const { exchange } = postman([before], [answers(3, { history: [before.history[0], { ...unknown, delivery, resolution: resolution(finding) }] })]);
    await exchange.read();
    return exchange.record(finding);
  };
  const sent = await found(Finding.Sent, Delivery.Sent);
  assert.equal(outcomeText(sent!, words), "Rejected. The supplier has been told.");
  const missing = await found(Finding.NotSent, Delivery.NotSent);
  assert.equal(outcomeText(missing!, words), "Rejected. The message was not sent.");
});
