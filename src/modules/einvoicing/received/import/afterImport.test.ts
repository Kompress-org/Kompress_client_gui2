import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../../shared/test/loadSource.ts";
import type { Answers, Submission } from "../../answers/model";
import { providerWarning, receipt, similarWarning } from "../testDocument.ts";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { approvalProblem, approveImported, approvesToo, Doubt, doubtOf, isTicked, offersTick } = loadSource("modules/einvoicing/received/import/afterImport") as typeof import("./afterImport");
const { Result, useApproveToo } = loadSource("modules/einvoicing/received/import/ApproveToo") as typeof import("./ApproveToo");
const { storedFiles } = loadSource("modules/einvoicing/received/import/SaveFiles") as typeof import("./SaveFiles");
const { createExchange } = loadSource("modules/einvoicing/answers/exchange") as typeof import("../../answers/exchange");
const { View } = loadSource("modules/einvoicing/answers/model") as typeof import("../../answers/model");
const { translate: tr } = loadSource("i18n") as typeof import("../../../../i18n");

const unchecked = { kind: { UncheckedWarnings: {} } };
const account = { ibans: ["SK31"] };
const unchanged = { account: null, vouched: null };

test("the tick stands there only for an invoice that waits and a person who may decide", () => {
  assert.ok(offersTick(receipt(), true) && !offersTick(receipt(), false));
  // Nobody knows yet whether a rejection went out. It must not be approved beside it.
  const unknown = { answer: { status: 5, reason_code: 7, reason: "Too much" }, created_at: "2026-12-26T10:00:00Z", delivery: 9, saved_decision: null, resolution: null, retry_after_seconds: null, from_postman: false } as const;
  assert.ok(!offersTick(receipt({ answer_summary: { environment: 2, latest: unknown, answer_by: "" } }), true));
  assert.ok(!offersTick(receipt(), true, answers(1, { can_decide: false, can_resolve: true, history: [unknown] })));
  for (const other of [receipt({ provider_approval: 0 }), receipt({ provider_approval: 2 }), receipt({ provider_approval: 3 }), receipt({ answer_summary: null })]) assert.ok(!offersTick(other, true));
});

test("the tick is set only when nobody has any doubt", () => {
  assert.equal(doubtOf([], unchanged), Doubt.None);
  for (const warning of [providerWarning(2), providerWarning(3), providerWarning(0), similarWarning, unchecked]) assert.equal(doubtOf([warning], unchanged), Doubt.Some);
  assert.equal(doubtOf([providerWarning(2), providerWarning(1)], unchanged), Doubt.Account);
  // Our own invoices know it before the postman does.
  assert.equal(doubtOf([], { account, vouched: null }), Doubt.Account);
  // An account on an invoice somebody accepted needs no tick any more, the postman's warning is one to read as every other.
  assert.deepEqual([doubtOf([], { account: null, vouched: {} }), doubtOf([providerWarning(1)], { account: null, vouched: {} })], [Doubt.None, Doubt.Some]);
  // One that was only written may have been seen by nobody.
  assert.equal(doubtOf([], { account: null, vouched: { unseen: true } }), Doubt.Some);
  assert.deepEqual([isTicked(Doubt.None, undefined), isTicked(Doubt.Some, undefined), isTicked(Doubt.Account, undefined)], [true, false, false]);
  assert.deepEqual([isTicked(Doubt.None, false), isTicked(Doubt.Account, true)], [false, true]);
});

test("a warning that comes up at Allow stops an approval that did not speak about it", () => {
  const { None, Some, Account } = Doubt;
  assert.ok(approvesToo(None, undefined, None) && approvesToo(Some, true, Some) && approvesToo(Account, true, Account));
  assert.ok(!approvesToo(None, false, None) && !approvesToo(Some, undefined, Some));
  // The account changed while the plain tick stood there, set by the program or by the person.
  assert.ok(!approvesToo(None, undefined, Account) && !approvesToo(None, true, Account) && !approvesToo(Some, true, Account));
  // Another warning came up, and only a person who set the tick has read it.
  assert.ok(!approvesToo(None, undefined, Some) && approvesToo(None, true, Some));
});

/** The hook as the page has it when the person set the tick and confirms the import. */
function atAllow(facts: Partial<Parameters<typeof useApproveToo>[1]["facts"]>, warnings: Parameters<typeof doubtOf>[0] = []) {
  let asked = 0, clicked = false;
  let hook!: ReturnType<typeof useApproveToo>;
  const nothing = { work: "" as const, error: "" };
  const exchange = { ...nothing, current: () => nothing, read: async () => { asked++; }, send: async () => undefined, record: async () => undefined };
  function Page() {
    hook = useApproveToo(receipt(), { mayAnswer: true, answers: exchange, facts: { ...unchanged, details: null, settled: true, error: "", retry() {}, ...facts }, open() {} }, false);
    if (!clicked) { clicked = true; (hook.tick as ReactElement<{ onChange: (ticked: boolean) => void }>).props.onChange(true); }
    return hook.tick ?? null;
  }
  const html = renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(Page)));
  hook.allowing(warnings);
  hook.imported();
  return { html, approves: asked > 0 };
}

test("the tick works only after the account was compared with our own invoices", () => {
  const ready = atAllow({});
  assert.ok(ready.html.includes('data-state="checked"') && !ready.html.includes("disabled=") && ready.approves);
  // The comparison still runs, or our list could not be read. An account the postman warned of waits for it too.
  for (const facts of [{ settled: false }, { settled: false, error: "The list could not be read" }, { settled: false, account }]) {
    const { html, approves } = atAllow(facts);
    assert.ok(!approves, "approved without the comparison");
    assert.ok(html.includes("disabled=") && html.includes('data-state="unchecked"') && html.includes(tr("received-import-not-compared")), JSON.stringify(facts));
  }
  assert.ok(!atAllow({}, [providerWarning(1)]).approves, "the account changed at Allow");
  assert.ok(atAllow({ vouched: {} }, [providerWarning(1)]).approves, "the postman warns of an account that was accepted before");
});

/** The page while the import is being written. `after` is what is known about the account and the warnings once it is written. */
function duringWrite(ticked: boolean, after: Partial<Parameters<typeof useApproveToo>[1]["facts"]> = {}, item = receipt()) {
  const nothing = { work: "" as const, error: "" };
  const exchange = { ...nothing, current: () => nothing, read: async () => {}, send: async () => undefined, record: async () => undefined };
  const follows: boolean[] = [];
  let step = 0;
  function Page() {
    const facts = { ...unchanged, details: null, settled: true, error: "", retry() {}, ...step > 1 && after };
    const hook = useApproveToo(item, { mayAnswer: true, answers: exchange, facts, open() {} }, true);
    follows.push(hook.follows);
    // The person sets the tick, confirms the import and it is written.
    const set = () => (hook.tick as ReactElement<{ onChange: (ticked: boolean) => void }> | undefined)?.props.onChange(ticked);
    if (step++ === 0) set();
    else if (step === 2) { hook.allowing([]); set(); }
    else if (step === 3) hook.imported();
    return hook.result ?? null;
  }
  const html = renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(Page)));
  return { html, follows: follows[2] };
}

test("an approval that waits for the comparison says so and does not speak of a new warning", () => {
  const waiting = duringWrite(true, { settled: false }).html;
  assert.ok(waiting.includes(tr("received-import-held-not-compared")) && !waiting.includes(tr("received-import-new-warning")));
  const changed = duringWrite(true, { account }).html;
  assert.ok(changed.includes(tr("received-import-new-warning")) && !changed.includes(tr("received-import-held-not-compared")));
});

test("whoever leaves during the write is told that it finishes, and of the approval only when there is one", () => {
  assert.deepEqual([duringWrite(true).follows, duringWrite(false).follows], [true, false]);
  const say = (approves: string) => tr("received-import-writing", { approves });
  for (const approves of ["yes", "no"]) assert.match(say(approves), /will finish even if you leave now/);
  assert.ok(/unapproved/.test(say("yes")) && !/approve/.test(say("no")));
});

const answers = (approval: 1 | 2 | 3, changes: Partial<Answers> = {}): Answers => ({
  allowed: [], can_decide: approval === 1, revision: "r", state: View.Current, history_read: 1, can_resolve: false, problem: null,
  decision: { approval, decided_at: "", decided_by: "", note: "" }, summary: { environment: 2, latest: null, answer_by: "" }, history: [], ...changes,
});
const down = { kind: 5, message: "iPoštár did not answer", until: "", since: "" } as const;

test("only a decision the postman confirmed counts as approved", () => {
  assert.equal(approvalProblem(answers(2)), "");
  assert.equal(approvalProblem(answers(2, { state: View.DecisionUncertain })), tr("postman-decision-uncertain"));
  assert.equal(approvalProblem(answers(1, { state: View.DecisionNotSaved, problem: down })), down.message);
  assert.equal(approvalProblem(answers(1, { state: View.Changed })), tr("postman-answer-changed"));
  assert.equal(approvalProblem(answers(1)), tr("postman-decision-not-saved"));
});

/** The approval after an import that is already written. */
async function approve(reads: (Answers | string)[], writes: (Answers | string)[], note = "", times = 1) {
  const asked: (string | Submission)[] = [];
  const take = (replies: (Answers | string)[]) => {
    const reply = replies.shift();
    if (reply === undefined) assert.fail("nothing more may be asked or sent");
    if (typeof reply === "string") throw reply;
    return reply;
  };
  const exchange = createExchange({ profile_name: "global", channel: "One", id: "7" }, () => {}, {
    read: async () => { asked.push("read"); return take(reads); },
    send: async (_target, _view, request) => { asked.push(request); return take(writes); },
    record: async () => assert.fail(),
  });
  const problems: string[] = [];
  for (let i = 0; i < times; i++) problems.push(await approveImported(exchange, note));
  return { asked, problems };
}
const sent = (asked: (string | Submission)[]) => asked.filter(item => typeof item !== "string");

test("after the import the invoice is approved without a word to the supplier", async () => {
  const { asked, problems } = await approve([answers(1)], [answers(2)], "New account verified: SK31");
  assert.deepEqual(problems, [""]);
  assert.deepEqual(asked, ["read", { answer: { status: 6, reason_code: null, reason: "" }, notifySupplier: false, approvalNote: "New account verified: SK31" }]);
});

test("an approval that fails after the import says why and works on the next try", async () => {
  const offline = answers(1, { state: View.Offline, can_decide: false, problem: down });
  const { asked, problems } = await approve([offline, answers(1)], [answers(2)], "", 2);
  assert.deepEqual(problems, [down.message, ""]);
  assert.equal(sent(asked).length, 1);
  const refused = await approve([answers(1), answers(1)], [answers(1, { state: View.DecisionNotSaved, problem: down }), answers(2)], "", 2);
  assert.deepEqual(refused.problems, [down.message, ""]);
});

test("an approval whose reply was lost is looked up and not sent twice", async () => {
  const found = await approve([answers(1), answers(2)], ["The connection is gone"]);
  assert.deepEqual([found.problems, sent(found.asked).length], [[""], 1]);
  // Nobody can read the state. The next try reads it first and finds the invoice approved.
  const lost = await approve([answers(1), "Still gone", answers(2)], ["The connection is gone"], "", 2);
  assert.equal(lost.problems[0], `The connection is gone ${tr("postman-decision-uncertain")}`);
  assert.deepEqual([lost.problems[1], sent(lost.asked).length], ["", 1]);
});

test("an invoice iPoštár does not have any more is approved with us after the import", async () => {
  const gone = (approval: 1 | 2) => answers(approval, { state: View.NotFound, can_decide: true });
  assert.deepEqual((await approve([gone(1)], [gone(2)])).problems, [""]);
  assert.deepEqual((await approve([answers(1, { state: View.NotFound, can_decide: false })], [])).problems, [tr("postman-answer-missing")]);
});

test("an invoice decided meanwhile is not decided again", async () => {
  assert.deepEqual((await approve([answers(2)], [])).problems, [""]);
  const rejected = await approve([answers(3)], []);
  assert.deepEqual([rejected.problems, sent(rejected.asked)], [[tr("postman-decision-not-saved")], []]);
});

test("the page says that the invoice is in the tables but not approved, and offers it again", () => {
  const show = (ended: Parameters<typeof Result>[0]["ended"], item = receipt()) =>
    renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(Result, { ended, item, again() {}, open() {} })));
  const failed = show({ kind: "failed", problem: down.message, verified: false });
  for (const text of [tr("received-import-unapproved"), down.message, tr("postman-fetch-again")]) assert.ok(failed.includes(text), text);
  const held = show({ kind: "held", compared: true });
  assert.ok(held.includes(tr("received-import-unapproved")) && held.includes(tr("received-import-new-warning")) && held.includes(`>${tr("received-approve")}</button>`));
  assert.equal(show({ kind: "held", compared: true }, receipt({ provider_approval: 2 })), "");
  assert.ok(show({ kind: "approved" }).includes("Approved. The supplier was not told."));
});

test("only files that exist are offered for saving", () => {
  assert.deepEqual(storedFiles(receipt()), ["pdf", "Inbox", "Evidence"]);
  assert.deepEqual(storedFiles(receipt({ copies: [{ kind: 1, state: 3 }, { kind: 2, state: 3 }], provider_document_id: "" })), ["Inbox"]);
});
