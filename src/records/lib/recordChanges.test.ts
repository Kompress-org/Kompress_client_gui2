import assert from "node:assert/strict";
import test from "node:test";
import { LinkMode } from "../../tables/lib/linkMode.ts";
import type { RecordStatus } from "./lifecycle.ts";
import { saveWithReview, additionalChanges, changedRateDates, changeReviewStatus, type RecordChangePreview, planRecordChanges, reviewedChangeData, changeGuard, type ChangeInput, type ChangeReader } from "./recordChanges.ts";
import type { FieldDefinition } from "./state.ts";

function field(dataKey: string, extra: Partial<FieldDefinition>): FieldDefinition {
  return { dataKey, originalDisplayName: dataKey, displayName: dataKey, dataType: "text", isLink: false, isComputed: false, ...extra };
}

const fields = [
  field("Card", { isLink: true, linkTargetTable: "Cards" }),
  field("Cost", { linkedValue: { linkColumn: "Card", sourceColumn: "Price", mode: LinkMode.Copied, overridable: true } }),
  field("Product", { isLink: true, linkTargetTable: "Products", linkedValue: { linkColumn: "Card", sourceColumn: "Item", mode: LinkMode.Lookup } }),
  field("SKU", { linkedValue: { linkColumn: "Product", sourceColumn: "Code", mode: LinkMode.Copied } }),
  field("Text", { linkedValue: { linkColumn: "Card", sourceColumn: "Description", mode: LinkMode.Lookup } }),
  field("Vendor", { isLink: true, linkTargetTable: "Suppliers" }),
];
const destination = "9223372036854775807";
const input: ChangeInput = {
  id: "1", revision: "5", baseline: { Card: "9", Vendor: "4" },
  data: { Card: destination, Vendor: "6", Cost: { mode: "manual", value: "30" } },
};
const status: RecordStatus = {
  supported: true, dynamic: true, state: "open", manual: false, retired: null, inherited: false,
  ownerTable: null, ownerId: null, ownerRetired: false, ownerColumn: "Card", reviewLinkColumns: [], revision: "5",
};

function read(source: Partial<RecordStatus> = {}, target: Partial<RecordStatus> = {}): ChangeReader {
  return {
    status: async table => table === "Receipts" ? { ...status, ...source } : { ...status, revision: "20", ...target },
    read: async (table): Promise<Awaited<ReturnType<ChangeReader["read"]>>> => table === "Receipts"
      ? { data: { Card: "9", row_revision: "5", Cost: "30", SKU: "ABC" }, row_version: 3 }
      : { data: { Price: "35", Item: "7", row_revision: "20" }, row_version: 4, resolved_links: {
          Item: { id: "7", saved: { version: "2", data: { Code: "DEF" } } },
        } },
    blocked: table => new Error(table),
  };
}

test("company labels follow server-declared review columns", async () => {
  const company = field("Vendor", { isLink: true, linkTargetTable: "company_directory" });
  const selected = { ...input, data: { Vendor: { id: "4", version: "3" } } };
  assert.deepEqual(await planRecordChanges("Receipts", [company], [selected], read()), []);
  const [move] = await planRecordChanges("Receipts", [company], [selected], read({ reviewLinkColumns: ["Vendor"] }));
  assert.equal(move.references.get("Vendor"), "company_directory");
});

test("a move retains manual overrides and pins the destination for server review", async () => {
  const moves = await planRecordChanges("Receipts", fields, [input], read());
  assert.equal(moves[0].owner?.oldId, "9");
  assert.equal(moves[0].owner?.newId, destination);
  assert.deepEqual(reviewedChangeData(input.data, moves, "1"), {
    Card: { id: destination, version: "4" }, Vendor: "6", Cost: { mode: "manual", value: "30" },
  });
  assert.deepEqual(input.data.Cost, { mode: "manual", value: "30" });
  assert.throws(() => reviewedChangeData({ ...input.data, Card: "99" }, moves, "1"));
});

test("a new manual override is shown, and unrelated links cannot trigger a move", async () => {
  const data = { ...input.data, Cost: { mode: "manual", value: "42" } };
  const moves = await planRecordChanges("Receipts", fields, [{ ...input, data }], read());
  assert.deepEqual(reviewedChangeData(data, moves, "1").Cost, { mode: "manual", value: "42" });
  assert.deepEqual(await planRecordChanges("Receipts", fields, [
    { ...input, id: "" }, { ...input, data: { Card: "9", Vendor: "6" } },
  ], read()), []);
});

test("stale, unavailable, locked, sealed and retired sources or destinations prevent confirmation", async () => {
  for (const invalid of [
    read({ inherited: true }), read({ state: "sealed" }), read({}, { state: "locked" }),
    read({}, { retired: "2026-12-17T10:00:00Z" }), read({ revision: "6" }), read({}, { revision: "21" }),
    { ...read(), read: async () => ({ data: { row_revision: "5" }, row_version: 0 }) },
  ]) await assert.rejects(planRecordChanges("Receipts", fields, [input], invalid));
});

test("only confirmation carries the server preview token for the selected destination", async () => {
  const [move] = await planRecordChanges("Receipts", fields, [input], read());
  assert.equal(changeGuard(move)?.previewToken, null);
  const guard = changeGuard(move, "reviewed-balances")!;
  assert.equal(guard.owner?.id, destination);
  assert.equal(guard.owner?.revision, "20");
  assert.equal(guard.previewToken, "reviewed-balances");
  assert.equal(Object.hasOwn(guard, "expectedValues"), false, "only the server computes the move's values");
});

test("move review preserves a full-width revision and rejects rounded JavaScript numbers", async () => {
  const reader = read({ revision: destination });
  const original = reader.read;
  reader.read = async (table, id) => {
    const row = await original(table, id);
    if (table === "Receipts") row.data.row_revision = destination;
    return row;
  };
  const [move] = await planRecordChanges("Receipts", fields, [{ ...input, revision: destination }], reader);
  assert.equal(move.owner?.newId, destination);
  const rounded = JSON.parse(destination);
  await assert.rejects(planRecordChanges("Receipts", fields, [{ ...input, revision: rounded }], reader));
});

test("a server review of ordinary replacements preserves the price the user explicitly entered", async () => {
  const ordinary = read({ ownerColumn: null, reviewLinkColumns: ["Card", "Vendor"] });
  ordinary.read = async () => assert.fail("ordinary references do not require editable owners");
  const data = { ...input.data, Card: { id: destination, version: "3" }, Cost: { mode: "manual", value: "30" } };
  const moves = await planRecordChanges("Receipts", fields, [{ ...input, data }], ordinary);
  assert.equal(moves.length, 1);
  assert.equal(moves[0].owner, null);
  assert.deepEqual([...moves[0].references], [["Card", "Cards"], ["Vendor", "Suppliers"]]);
  assert.equal(reviewedChangeData(data, moves, "1"), data);
  assert.deepEqual(changeGuard(moves[0]), { owner: null, previewToken: null });
  assert.deepEqual(changeGuard(moves[0], "confirmed"), { owner: null, previewToken: "confirmed" });
});

test("review labels include cleared, assigned and refreshed links and omit unchanged bare ids", async () => {
  const ordinary = read({ ownerColumn: null, reviewLinkColumns: ["Card"] });
  const moves = await planRecordChanges("Receipts", fields, [
    { ...input, data: { Card: "" } },
    { ...input, id: "2", baseline: { Card: "" }, data: { Card: "5" } },
    { ...input, id: "3", data: { Card: { id: "9", version: "1" }, Cost: { mode: "manual", value: "32" } } },
    { ...input, id: "4", data: { Card: "9", Cost: { mode: "manual", value: "32" } } },
    { ...input, id: "", data: { Card: "5" } },
  ], ordinary);
  assert.deepEqual(moves.map(move => move.id), ["1", "2", "3"]);
  await assert.rejects(planRecordChanges("Receipts", fields, [input], read({
    ownerColumn: null, reviewLinkColumns: ["Card"], revision: "6",
  })));
});

test("refreshing all copies from the same owner is reviewed without moving the child", async () => {
  const data = { Card: { id: "9", version: destination } };
  const reader = read({ reviewLinkColumns: ["Card"] });
  reader.read = async () => assert.fail("unchanged owner needs no move");
  const moves = await planRecordChanges("Receipts", fields, [{ ...input, data }], reader);
  assert.equal(moves[0].owner, null);
  assert.deepEqual([...moves[0].references], [["Card", "Cards"]]);
  assert.deepEqual(reviewedChangeData(data, moves, "1"), data);
  assert.deepEqual(changeGuard(moves[0], "confirmed"), { owner: null, previewToken: "confirmed" });
});

test("review guards the effective owner while preserving automatic and manual writes", async () => {
  for (const mode of ["manual", "automatic"]) {
    const Card = mode === "manual" ? { mode, value: destination } : { mode };
    const data = { Card, Cost: { mode: "automatic" } };
    const moves = await planRecordChanges("Receipts", fields, [{ ...input, data, effectiveLinks: { Card: destination } }], read());
    assert.deepEqual(changeGuard(moves[0], "confirmed").owner, { id: destination, revision: "20" });
    assert.deepEqual(reviewedChangeData(data, moves, "1"), {
      Card: mode === "manual" ? { mode, value: { id: destination, version: "4" } } : { mode },
      Cost: data.Cost,
    });
  }
});

test("a rate refresh and an owner reset share a guard without replacing a manual copy", async () => {
  const data = { Card: { mode: "automatic" }, Cost: { mode: "manual", value: "30" } };
  const moves = await planRecordChanges("Receipts", fields, [{
    ...input, data, effectiveLinks: { Card: destination }, refreshRateColumns: ["Invoice"],
  }], read());
  assert.equal(moves.length, 1);
  assert.equal(moves[0].reviewRates, true);
  assert.deepEqual(reviewedChangeData(data, moves, "1"), data);
  const guard = { owner: { id: destination, revision: "20" }, refreshRateColumns: ["Invoice"] };
  assert.deepEqual(changeGuard(moves[0]), { ...guard, previewToken: null });
  assert.deepEqual(changeGuard(moves[0], "confirmed"), { ...guard, previewToken: "confirmed" });
});

test("an owner and an independent product changed together share one review", async () => {
  const moves = await planRecordChanges("Receipts", fields, [input], read({ reviewLinkColumns: ["Card", "Vendor"] }));
  assert.equal(moves.length, 1);
  assert.equal(moves[0].owner?.ownerColumn, "Card");
  assert.deepEqual([...moves[0].references], [["Vendor", "Suppliers"]]);
  assert.deepEqual(changeGuard(moves[0], "confirmed").owner, { id: destination, revision: "20" });
});

test("a reference replacement goes directly to the server and its confirmation response opens review", async () => {
  for (const outcome of ["saved", "cancel", "confirm", "reject"]) {
    const calls: string[] = [];
    const replacement = { ...input, data: { Vendor: "6" } };
    const draft = structuredClone(replacement);
    const attempt = saveWithReview(draft, async (data, guard) => {
      assert.deepEqual(data, replacement.data);
      calls.push(guard?.previewToken ?? "save");
      if (outcome === "reject") throw new Error("locked");
      if (outcome !== "saved" && !guard) throw { kind: "rate-review-required" };
      return "saved";
    }, async () => {
      calls.push("preview");
      const [move] = await planRecordChanges("Receipts", fields, [draft], read({ reviewLinkColumns: ["Vendor"] }));
      assert.equal(move.references.get("Vendor"), "Suppliers");
      return outcome === "cancel" ? null : { data: draft.data, guard: changeGuard(move, "token") };
    });
    if (outcome === "reject") await assert.rejects(attempt, /locked/);
    else assert.equal(await attempt, outcome === "cancel" ? null : "saved");
    assert.deepEqual(calls, outcome === "confirm" ? ["save", "preview", "token"] : outcome === "cancel" ? ["save", "preview"] : ["save"]);
    assert.deepEqual(draft, replacement);
  }
});

test("separate previews that change the same invoice total cannot promise a combined result", () => {
  const preview: RecordChangePreview = {
    affected_records: [{ table_name: "Invoice", id: destination, row_revision: "6", field_states: {}, changes: [], waiting_amounts: 0 }],
    unlisted_records: 0, dependencies: [], changes: [], ledgers: [], conversions: [], underlying_copies: [], refreshed_sources: [], preview_token: "one",
  };
  assert.equal(changeReviewStatus([preview]).blocked, false);
  assert.equal(changeReviewStatus([preview, { ...preview, preview_token: "two" }]).blocked, true);
});

test("the reviewed invoice keeps its live Due and only suppresses exact repeats", () => {
  const change = (column: string, amount: string) => ({
    column, field_type: "money" as const, before: null, after: { Money: { currency: "EUR", amount } },
  });
  const total = change("Total", "90.00");
  const due = change("Due", "50.00");
  const record = {
    table_name: "Invoice", id: "1", row_revision: "6", field_states: {}, waiting_amounts: 0, changes: [total, due],
  };
  assert.deepEqual(additionalChanges(record, [change("Total", "90.00")]), [due]);
  assert.deepEqual(additionalChanges(record, [change("Total", "95.00")]), [total, due]);
});

test("only an edited date upstream of the reviewed rate can be reverted", () => {
  const draft = { ...input, baseline: { Date: "2026-11-10", Delivery: "2026-11-10" },
    data: { Date: "2026-11-12", Delivery: "2026-11-15", Note: "Keep me" } };
  const preview: RecordChangePreview = {
    affected_records: [], unlisted_records: 0, ledgers: [], underlying_copies: [], refreshed_sources: [], preview_token: "one",
    changes: ["Date", "Delivery"].map(column => ({ column, field_type: "date", before: null, after: null })),
    conversions: [{ table_name: "Lines", id: destination, rate_column: "Sale", amount_column: "Net",
      before_rate: null, after_rate: null, before_waiting: false, waiting: false, before: null, after: null }],
    dependencies: [
      { table_name: "Lines", id: destination, column: "Sale", input_table: "Invoice", input_id: "1", input_column: "Billing" },
      { table_name: "Invoice", id: "1", column: "Billing", input_table: "Invoice", input_id: "1", input_column: "Date" },
      { table_name: "Invoice", id: "1", column: "Due", input_table: "Invoice", input_id: "1", input_column: "Delivery" },
    ],
  };
  assert.deepEqual(changedRateDates("Invoice", draft, preview), ["Date"]);
  assert.deepEqual(changedRateDates("Invoice", { ...draft, id: "2" }, preview), []);
  assert.deepEqual(changedRateDates("Invoice", { ...draft, data: draft.baseline }, preview), []);
  assert.equal(draft.data.Note, "Keep me");
});
