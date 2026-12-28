import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedDocument } from "../api";
import type { Answers } from "../answers/model";
import { providerWarning, receipt, similarWarning } from "./testDocument.ts";

const { approvalApi, approvalProblem, approveDocuments, leftOutTexts, splitForApproval } = loadSource("modules/einvoicing/received/approval") as typeof import("./approval");
const { Status, View } = loadSource("modules/einvoicing/answers/model") as typeof import("../answers/model");
const { ProviderCapability, emptyChannel } = loadSource("modules/einvoicing/postman/model") as typeof import("../postman/model");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");

const able = { ...emptyChannel("global"), capabilities: [ProviderCapability.InvoiceAnswers] };
const answers = (approval: 1 | 2 | 3, changes: Partial<Answers> = {}): Answers => ({
  allowed: [], can_decide: approval === 1, revision: "r", state: View.Current, history_read: 1, can_resolve: false, problem: null,
  decision: { approval, decided_at: "", decided_by: "", note: "" }, summary: { environment: 2, latest: null, answer_by: "" }, history: [], ...changes,
});
const limit = { kind: 4, message: "Too many requests", until: "", since: "" } as const;

test("a bulk approval leaves out whatever a person has to look at and what does not wait", () => {
  const items = {
    plain: receipt({ id: "1" }), noted: receipt({ id: "2", warnings: [providerWarning(0)] }),
    iban: receipt({ id: "3", warnings: [providerWarning(3), providerWarning(1)] }), sender: receipt({ id: "4", warnings: [providerWarning(3)] }),
    similar: receipt({ id: "10", warnings: [providerWarning(2), similarWarning] }), supplier: receipt({ id: "11", warnings: [providerWarning(2)] }),
    unchecked: receipt({ id: "5", warnings: [{ kind: { UncheckedWarnings: {} } }] }),
    approved: receipt({ id: "6", provider_approval: 2 }), rejected: receipt({ id: "7", provider_approval: 3 }),
    broken: receipt({ id: "8", not_fetched: true }), silent: receipt({ id: "9", channel: "Other" }),
  };
  const { ready, left } = splitForApproval(Object.values(items), item => item.channel === "Other" ? emptyChannel("global") : able);
  assert.deepEqual(ready.map(({ id }) => id), ["1", "2"]);
  for (const { reason } of left) assert.doesNotMatch(translate(leftOutTexts[reason]), /⟪/);
  assert.deepEqual(left.map(({ item, reason }) => [item.id, reason]),
    [["3", "iban"], ["4", "sender"], ["10", "similar"], ["11", "supplier"], ["5", "unchecked"], ["6", "decided"], ["7", "decided"], ["8", "decided"], ["9", "decided"]]);
});

test("only a decision the postman confirmed counts as approved", () => {
  assert.equal(approvalProblem(answers(2)), "");
  assert.equal(approvalProblem(answers(2, { state: View.DecisionUncertain })), translate("postman-decision-uncertain"));
  assert.equal(approvalProblem(answers(1, { state: View.DecisionNotSaved, problem: limit })), limit.message);
  assert.equal(approvalProblem(answers(1, { state: View.Changed })), translate("postman-answer-changed"));
  assert.equal(approvalProblem(answers(1)), translate("postman-decision-not-saved"));
});

async function approve(items: ReceivedDocument[], read: (id: string) => Answers, decide: (id: string) => Answers, goOn = () => true) {
  const sent: string[] = [];
  const updated: string[] = [];
  const steps: number[] = [];
  const results = await approveDocuments("global", items, {
    api: { read: async ({ id }) => read(id), approve: async ({ id }) => { sent.push(id); return decide(id); } },
    progress: done => steps.push(done), goOn, update: ({ id }) => updated.push(id),
  });
  return { sent, updated, steps, results: results.map(({ item, error }) => [item.id, error]) };
}
const three = ["1", "2", "3"].map(id => receipt({ id }));

test("one approval that fails is told and the others go on", async () => {
  const done = await approve(three, () => answers(1), id => { if (id === "2") throw "The invoice is gone"; return answers(2); });
  assert.deepEqual(done.sent, ["1", "2", "3"]);
  assert.deepEqual(done.updated, ["1", "3"]);
  assert.deepEqual(done.steps, [1, 2, 3]);
  assert.deepEqual([done.results[0][1], done.results[2][1]], ["", ""]);
  assert.match(String(done.results[1][1]), /\S/);
});

test("an invoice decided meanwhile is not decided again", async () => {
  const done = await approve(three.slice(0, 2), id => answers(id === "1" ? 2 : 3), () => assert.fail("nothing may be sent"));
  assert.deepEqual(done.sent, []);
  assert.equal(done.results[0][1], "");
  assert.notEqual(done.results[1][1], "");
});

test("a postman that cannot be asked is not asked for the rest, which is told too", async () => {
  const done = await approve(three, () => answers(1), id => id === "2" ? answers(1, { state: View.DecisionNotSaved, problem: limit }) : answers(2));
  assert.deepEqual(done.sent, ["1", "2"]);
  assert.deepEqual(done.results, [["1", ""], ["2", limit.message], ["3", translate("received-not-tried")]]);
  assert.equal((await approve(three, () => answers(1), () => answers(2), () => false)).sent.length, 0);
});

test("a bulk approval decides without a word to the supplier", async t => {
  const transport = loadSource("shared/api/transport") as { invoke: (command: string, input: Record<string, unknown>) => Promise<unknown> };
  let asked: Record<string, unknown> = {};
  t.mock.method(transport, "invoke", async (_command: string, input: Record<string, unknown>) => { asked = input; return answers(2); });
  const target = { profile_name: "global", channel: "Old", id: "1" };
  await approvalApi.approve(target, answers(1));
  assert.deepEqual(asked, {
    target, revision: "r", answer: { status: Status.Accepted, reason_code: null, reason: "" }, notifySupplier: false, approvalNote: "",
  });
});
