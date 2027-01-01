import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { linkedNow, linkExisting } = loadSource("records/linkExisting/linkExisting") as typeof import("./linkExisting");
const { recordsApi } = loadSource("records/api") as typeof import("../api");
const prefetch = loadSource("records/lib/recordPrefetch") as typeof import("../lib/recordPrefetch");
const review = loadSource("records/components/OwnerMoveReview") as typeof import("../components/OwnerMoveReview");
const warnings = loadSource("records/components/runRecordInteractions") as typeof import("../components/runRecordInteractions");

const target = { profile: "2026", table: "Receipts", record: "5", column: "Line", value: "7001" };
/** One receipt whose link holds `line`, and what became of it. */
function world(t: TestContext, line: string, { rules = [], proceed = true, saved = true }: { rules?: { enabled: boolean }[]; proceed?: boolean; saved?: boolean } = {}) {
  const columns = [{ name: "Number", field_type: "text", data_type: "text" }, { name: "Line", field_type: "link(received_lines)", data_type: "bigint", link_target: "received_lines" }];
  const link = { id: line, status: 0, effective: { source_revision: "1", data: {}, row_display_values: ["Demo table"] } };
  t.mock.method(prefetch, "fetchTableMetadata", async () => ({ structure: { columns }, details: { tables: [{ name: "Receipts", columns }] }, scripts: [], rawValidations: [], columnInfo: [], currencySources: [],
    carry: { effective: [], defaults_changed: false }, interactions: rules, moneyCurrencies: {}, hasLedger: false }));
  t.mock.method(recordsApi, "getRecord", async () => ({ row: { id: "5", data: { id: "5", row_revision: "3", Number: "P-1", Line: line }, resolved_links: line ? { Line: link } : {} } }));
  t.mock.method(warnings, "runRecordInteractions", async () => proceed ? { status: "proceed" } : { status: "cancel", focusColumn: null });
  const writes: unknown[][] = [];
  t.mock.method(review, "saveRecordWithReview", async (...args: unknown[]) => { writes.push([args[0], args[1], args[3], args[4], args[5]]); return saved ? {} : null; });
  const asked: string[] = [];
  return { writes, asked, run: (answer = true, changes = {}) => linkExisting(null, { ...target, ...changes }, async linked => { asked.push(linked); return answer; }) };
}

test("a free link is written alone, with the revision the person saw", async t => {
  const { run, writes, asked } = world(t, "");
  assert.equal(await run(), true);
  assert.deepEqual([writes, asked], [[["2026", "Receipts", "5", { Line: "7001" }, "3"]], []]);
});

test("a record that is linked to something else is changed only after a question that names it", async t => {
  const { run, writes, asked } = world(t, "7002");
  assert.equal(await run(false), false);
  assert.deepEqual([writes, asked], [[], ["Demo table"]]);
  assert.equal(await run(true), true);
  assert.equal(writes.length, 1);
});

test("a record that has the link already is left alone", async t => {
  const { run, writes, asked } = world(t, "7001");
  assert.equal(await run(), true);
  assert.deepEqual([writes, asked], [[], []]);
});

test("the warnings of the table and the reviews before a save can still stop it", async t => {
  const warned = world(t, "", { rules: [{ enabled: true }], proceed: false });
  assert.equal(await warned.run(), false);
  assert.deepEqual(warned.writes, []);
  assert.equal(await world(t, "", { saved: false }).run(), false);
  await assert.rejects(world(t, "").run(true, { column: "Gone" }), /no longer has the column Gone/);
});

test("a link without a name is told from a free one and never named by its number", () => {
  const other = (id: string) => linkedNow({ fields: [{ dataKey: "Line" }], values: [id], linkDisplayMap: {} } as unknown as Parameters<typeof linkedNow>[0], "Line", "7001")!.other;
  assert.deepEqual([other("7002"), other(""), other("7001")], ["", undefined, undefined]);
});
