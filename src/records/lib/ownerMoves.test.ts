import assert from "node:assert/strict";
import test from "node:test";
import { LinkMode } from "../../tables/lib/linkMode.ts";
import type { RecordStatus } from "./lifecycle.ts";
import { canSaveWithoutRefresh, planOwnerMoves, reviewedMoveData, moveGuard, type MoveInput, type MoveReader } from "./ownerMoves.ts";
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
const input: MoveInput = {
  id: "1", revision: "5", baseline: { Card: "9", Vendor: "4" },
  data: { Card: destination, Vendor: "6", Cost: { mode: "manual", value: "30" } },
};
const status: RecordStatus = {
  supported: true, dynamic: true, state: "open", manual: false, retired: null, inherited: false,
  ownerTable: null, ownerId: null, ownerRetired: false, ownerColumn: "Card", reviewLinkColumns: [], revision: "5",
};

function read(source: Partial<RecordStatus> = {}, target: Partial<RecordStatus> = {}): MoveReader {
  return {
    status: async table => table === "Receipts" ? { ...status, ...source } : { ...status, revision: "20", ...target },
    read: async (table): Promise<Awaited<ReturnType<MoveReader["read"]>>> => table === "Receipts"
      ? { data: { Card: "9", row_revision: "5", Cost: "30", SKU: "ABC" }, row_version: 3 }
      : { data: { Price: "35", Item: "7", row_revision: "20" }, row_version: 4, resolved_links: {
          Item: { id: "7", saved: { version: "2", data: { Code: "DEF" } } },
        } },
    blocked: table => new Error(table),
  };
}

test("a company selection only needs additional review for server-declared effects", async () => {
  const company = field("Vendor", { isLink: true, linkTargetTable: "company_directory" });
  const selected = { ...input, data: { Vendor: { id: "4", version: "3" } } };
  assert.deepEqual(await planOwnerMoves("Receipts", [company], [selected], read()), []);
  const [move] = await planOwnerMoves("Receipts", [company], [selected], read({ reviewLinkColumns: ["Vendor"] }));
  assert.equal(move.references.get("Vendor"), "company_directory");
});

test("a move retains manual overrides and pins the destination for server review", async () => {
  const moves = await planOwnerMoves("Receipts", fields, [input], read());
  assert.equal(moves[0].owner?.oldId, "9");
  assert.equal(moves[0].owner?.newId, destination);
  assert.deepEqual(reviewedMoveData(input.data, moves, "1"), {
    Card: { id: destination, version: "4" }, Vendor: "6", Cost: { mode: "manual", value: "30" },
  });
  assert.deepEqual(input.data.Cost, { mode: "manual", value: "30" });
  assert.throws(() => reviewedMoveData({ ...input.data, Card: "99" }, moves, "1"));
});

test("a new manual override is shown, and unrelated links cannot trigger a move", async () => {
  const data = { ...input.data, Cost: { mode: "manual", value: "42" } };
  const moves = await planOwnerMoves("Receipts", fields, [{ ...input, data }], read());
  assert.deepEqual(reviewedMoveData(data, moves, "1").Cost, { mode: "manual", value: "42" });
  assert.deepEqual(await planOwnerMoves("Receipts", fields, [
    { ...input, id: "" }, { ...input, data: { Card: "9", Vendor: "6" } },
  ], read()), []);
});

test("stale, unavailable, locked, sealed and retired sources or destinations prevent confirmation", async () => {
  for (const invalid of [
    read({ inherited: true }), read({ state: "sealed" }), read({}, { state: "locked" }),
    read({}, { retired: "2026-12-17T10:00:00Z" }), read({ revision: "6" }), read({}, { revision: "21" }),
    { ...read(), read: async () => ({ data: { row_revision: "5" }, row_version: 0 }) },
  ]) await assert.rejects(planOwnerMoves("Receipts", fields, [input], invalid));
});

test("only confirmation carries the server preview token for the selected destination", async () => {
  const [move] = await planOwnerMoves("Receipts", fields, [input], read());
  assert.equal(moveGuard(move)?.previewToken, null);
  const guard = moveGuard(move, "reviewed-balances")!;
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
  const [move] = await planOwnerMoves("Receipts", fields, [{ ...input, revision: destination }], reader);
  assert.equal(move.owner?.newId, destination);
  const rounded = JSON.parse(destination);
  await assert.rejects(planOwnerMoves("Receipts", fields, [{ ...input, revision: rounded }], reader));
});

test("ordinary replacements use one server review and preserve the price the user explicitly entered", async () => {
  const ordinary = read({ ownerColumn: null, reviewLinkColumns: ["Card", "Vendor"] });
  ordinary.read = async () => assert.fail("ordinary references do not require editable owners");
  const data = { ...input.data, Card: { id: destination, version: "3" }, Cost: { mode: "manual", value: "30" } };
  const moves = await planOwnerMoves("Receipts", fields, [{ ...input, data }], ordinary);
  assert.equal(moves.length, 1);
  assert.equal(moves[0].owner, null);
  assert.deepEqual([...moves[0].references], [["Card", "Cards"], ["Vendor", "Suppliers"]]);
  assert.equal(reviewedMoveData(data, moves, "1"), data);
  assert.deepEqual(moveGuard(moves[0]), { owner: null, previewToken: null });
  assert.deepEqual(moveGuard(moves[0], "confirmed"), { owner: null, previewToken: "confirmed" });
});

test("clearing, assigning and accepting versions require review while echoing a bare id does not", async () => {
  const ordinary = read({ ownerColumn: null, reviewLinkColumns: ["Card"] });
  const moves = await planOwnerMoves("Receipts", fields, [
    { ...input, data: { Card: "" } },
    { ...input, id: "2", baseline: { Card: "" }, data: { Card: "5" } },
    { ...input, id: "3", data: { Card: { id: "9", version: "1" }, Cost: { mode: "manual", value: "32" } } },
    { ...input, id: "4", data: { Card: "9", Cost: { mode: "manual", value: "32" } } },
    { ...input, id: "", data: { Card: "5" } },
  ], ordinary);
  assert.deepEqual(moves.map(move => move.id), ["1", "2", "3"]);
  await assert.rejects(planOwnerMoves("Receipts", fields, [input], read({
    ownerColumn: null, reviewLinkColumns: ["Card"], revision: "6",
  })));
});

test("refreshing all copies from the same owner is reviewed without moving the child", async () => {
  const data = { Card: { id: "9", version: destination } };
  const reader = read({ reviewLinkColumns: ["Card"] });
  reader.read = async () => assert.fail("unchanged owner needs no move");
  const moves = await planOwnerMoves("Receipts", fields, [{ ...input, data }], reader);
  assert.equal(moves[0].owner, null);
  assert.deepEqual([...moves[0].references], [["Card", "Cards"]]);
  assert.deepEqual(reviewedMoveData(data, moves, "1"), data);
  assert.deepEqual(moveGuard(moves[0], "confirmed"), { owner: null, previewToken: "confirmed" });
});

test("review guards the effective owner while preserving automatic, reset and manual writes", async () => {
  for (const mode of ["manual", "reset", "automatic"]) {
    const Card = mode === "manual" ? { mode, value: destination } : { mode };
    const data = { Card, Cost: { mode: "reset" } };
    const moves = await planOwnerMoves("Receipts", fields, [{ ...input, data, effectiveLinks: { Card: destination } }], read());
    assert.deepEqual(moveGuard(moves[0], "confirmed").owner, { id: destination, revision: "20" });
    assert.deepEqual(reviewedMoveData(data, moves, "1"), {
      Card: mode === "manual" ? { mode, value: { id: destination, version: "4" } } : { mode },
      Cost: data.Cost,
    });
  }
});

test("a blocked refresh can be dropped only for unrelated edits with an accepted rate", async () => {
  const invoice = [...fields, field("Invoice", { exchangeRate: {
    source_currency: "USD", source_currency_column: "", date_column: "Date", target_currency: "EUR", owner_rate_column: "",
  }, conversionInputs: ["Date"] }), field("Net", { conversion: { column: "", rate_column: "Invoice" } })];
  const draft = { ...input, baseline: { ...input.baseline, Invoice: "12", Net: "110.00", Date: "2026-11-02" },
    data: { Note: "Keep me" }, refreshRateColumns: ["Invoice"] };
  assert.equal(canSaveWithoutRefresh(invoice, draft), true);
  const ordinary = { ...draft, refreshRateColumns: undefined };
  assert.deepEqual(await planOwnerMoves("Receipts", invoice, [ordinary], read()), []);
  assert.deepEqual(ordinary.data, { Note: "Keep me" });
  assert.equal(canSaveWithoutRefresh(invoice, ordinary), false);
  assert.equal(canSaveWithoutRefresh(invoice, { ...draft, id: "" }), false);
  assert.equal(canSaveWithoutRefresh(invoice, { ...draft, baseline: { ...draft.baseline, Invoice: "" } }), false);
  for (const data of [{ Net: "120.00" }, { Date: "2026-11-03" }, { Card: destination }, { Vendor: { id: "4", version: "3" } }]) {
    assert.equal(canSaveWithoutRefresh(invoice, { ...draft, data }), false);
  }
});

test("a rate refresh and an owner reset share a guard without replacing a manual copy", async () => {
  const data = { Card: { mode: "reset" }, Cost: { mode: "manual", value: "30" } };
  const moves = await planOwnerMoves("Receipts", fields, [{
    ...input, data, effectiveLinks: { Card: destination }, refreshRateColumns: ["Invoice"],
  }], read());
  assert.equal(moves.length, 1);
  assert.equal(moves[0].reviewRates, true);
  assert.deepEqual(reviewedMoveData(data, moves, "1"), data);
  const guard = { owner: { id: destination, revision: "20" }, refreshRateColumns: ["Invoice"] };
  assert.deepEqual(moveGuard(moves[0]), { ...guard, previewToken: null });
  assert.deepEqual(moveGuard(moves[0], "confirmed"), { ...guard, previewToken: "confirmed" });
});

test("an owner and an independent product changed together share one review", async () => {
  const moves = await planOwnerMoves("Receipts", fields, [input], read({ reviewLinkColumns: ["Card", "Vendor"] }));
  assert.equal(moves.length, 1);
  assert.equal(moves[0].owner?.ownerColumn, "Card");
  assert.deepEqual([...moves[0].references], [["Vendor", "Suppliers"]]);
  assert.deepEqual(moveGuard(moves[0], "confirmed").owner, { id: destination, revision: "20" });
});
