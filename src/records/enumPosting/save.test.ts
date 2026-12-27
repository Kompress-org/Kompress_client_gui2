import assert from "node:assert/strict";
import test from "node:test";
import { saveEnumPosting, type EnumPosting } from "./save.ts";

const posting: EnumPosting = { table: "Decisions", link: "Order", date: "Day", value: "Choice", options: ["e", "k", "s", "fs"] };
const id = "9007199254740993";
const shown = "9007199254740994";
const hit = { id: "72", content_json: JSON.stringify({ row_revision: "9007199254740995", Order: id, Note: "kept" }) };

function fixture(hits: typeof hit[], before = shown) {
  const calls: unknown[][] = [];
  const revisions = [before, "9007199254740997"];
  const api = {
    async searchTableByColumn(...args: unknown[]) {
      calls.push(["search", ...args]);
      return { hits, total_count: hits.length };
    },
    async createRecord(...args: unknown[]) {
      calls.push(["create", ...args]);
      return { success: true };
    },
    async getRecord(...args: unknown[]) {
      calls.push(["reload", ...args]);
      return { data: { State: "k", row_revision: revisions.shift() ?? shown } };
    },
  };
  const update: Parameters<typeof saveEnumPosting>[1] = async (...args) => {
    calls.push(["update", ...args]);
    return { success: true, updated_id: hit.id, row_revision: "9007199254740996", message: "", value_overrides: [] };
  };
  return { calls, api, update };
}

test("enum posting creates a row with today's local date and reloads the target revision", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-26T23:30:00Z") });
  const { calls, api, update } = fixture([]);
  const saved = await saveEnumPosting(api, update, "Year", "Orders", id, shown, posting, "k", "Europe/Bratislava");
  assert.deepEqual(calls, [
    ["search", "Year", "Decisions", "Order", id, 2],
    ["reload", "Year", "Orders", id],
    ["create", "Year", "Decisions", { Order: id, Day: "2026-12-27", Choice: "k" }],
    ["reload", "Year", "Orders", id],
  ]);
  assert.equal(saved?.revision, "9007199254740997");
});

test("enum posting replaces only the letter and date using the posting revision and shows the actual result", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-26T23:30:00Z") });
  const { calls, api, update } = fixture([hit]);
  const saved = await saveEnumPosting(api, update, "Year", "Orders", id, shown, posting, "s", "UTC");
  assert.deepEqual(calls[2], ["update", "Year", "Decisions", [], "72", { Day: "2026-12-26", Choice: "s" }, "9007199254740995"]);
  assert.equal(saved?.record.data.State, "k");
  assert.equal(saved?.revision, "9007199254740997");
});

test("enum posting leaves the current record alone on refusal or cancellation", async () => {
  const { calls, api } = fixture([hit]);
  for (const i18n_key of ["server-connect-sending", "server-connect-sent", "server-connect-after-send"]) {
    const error = { kind: "grpc", i18n_key };
    await assert.rejects(saveEnumPosting(api, async () => { throw error; }, "Year", "Orders", id, shown, posting, "fs"), error);
  }
  assert.equal(await saveEnumPosting(api, async () => null, "Year", "Orders", id, shown, posting, "s"), undefined);
  assert.deepEqual(calls.map(call => call[0]), ["search", "reload", "search", "reload", "search", "reload", "search", "reload"]);
});

test("enum posting never writes for a new row, unknown option or ambiguous lookup", async () => {
  const { calls, api, update } = fixture([hit, { ...hit, id: "73" }]);
  await saveEnumPosting(api, update, "Year", "Orders", "", shown, posting, "k");
  await saveEnumPosting(api, update, "Year", "Orders", id, shown, posting, "fs!");
  await assert.rejects(saveEnumPosting(api, update, "Year", "Orders", id, shown, posting, "k"));
  assert.deepEqual(calls.map(call => call[0]), ["search"]);
});

test("enum posting keeps the shown revision when somebody else changed the record", async () => {
  const { api, update } = fixture([hit], "9007199254740995");
  const saved = await saveEnumPosting(api, update, "Year", "Orders", id, shown, posting, "k", "UTC");
  assert.equal(saved?.record.data.State, "k");
  assert.equal(saved?.revision, shown);
});

test("a named exception pins the public option and automatic releases it without rewriting its date", async () => {
  const { calls, api, update } = fixture([hit]);
  const calculated = { ...posting, overridable: true, choices: [
    { state: "s", value: "Zrušiť", reserved: false }, { state: "fs", value: "Odoslané", reserved: true },
  ] };
  await saveEnumPosting(api, update, "Year", "Orders", id, shown, calculated, "fs");
  assert.deepEqual(calls, []);
  await saveEnumPosting(api, update, "Year", "Orders", id, shown, calculated, "s");
  assert.deepEqual(calls[2][5], { Choice: { mode: "manual", value: "Zrušiť" } });
  await saveEnumPosting(api, update, "Year", "Orders", id, shown, calculated, null);
  assert.deepEqual(calls[6][5], { Choice: { mode: "automatic" } });
});
