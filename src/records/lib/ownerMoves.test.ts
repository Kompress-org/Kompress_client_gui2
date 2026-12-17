import assert from "node:assert/strict";
import test from "node:test";
import { LinkMode } from "../../tables/lib/linkMode.ts";
import type { RecordStatus } from "./lifecycle.ts";
import { planOwnerMoves, reviewedMoveData, moveGuard, type MoveInput, type MoveReader } from "./ownerMoves.ts";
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
  id: "1", revision: 5, baseline: { Card: "9", Vendor: "4" },
  data: { Card: destination, Vendor: "6", Cost: "30" },
};
const status: RecordStatus = {
  supported: true, dynamic: true, state: "open", manual: false, retired: null, inherited: false,
  ownerTable: null, ownerId: null, ownerRetired: false, ownerColumn: "Card", revision: "5",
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

test("a move previews direct and nested copied changes and pins the destination version", async () => {
  const moves = await planOwnerMoves("Receipts", fields, [input], read());
  assert.equal(moves[0].oldId, "9");
  assert.equal(moves[0].newId, destination);
  assert.deepEqual(moves[0].changes, [
    { column: "Cost", type: "text", before: "30", after: "35" },
    { column: "SKU", type: "text", before: "ABC", after: "DEF" },
  ]);
  assert.deepEqual(reviewedMoveData(input.data, moves, "1"), {
    Card: { id: destination, version: "4" }, Vendor: "6",
  });
  assert.equal(input.data.Cost, "30");
  assert.throws(() => reviewedMoveData({ ...input.data, Card: "99" }, moves, "1"));
});

test("a new manual override is shown, and unrelated links cannot trigger a move", async () => {
  const data = { ...input.data, Cost: "42" };
  const moves = await planOwnerMoves("Receipts", fields, [{ ...input, data }], read());
  assert.equal(moves[0].changes[0].after, "42");
  assert.equal(reviewedMoveData(data, moves, "1").Cost, "42");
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

test("confirmation sends the exact destination revision and even unchanged projected values", async () => {
  const { read: readRow, ...reader } = read();
  const moves = await planOwnerMoves("Receipts", fields, [input], {
    ...reader, read: async (table, id, version) => {
      const row = await readRow(table, id, version);
      if (table === "Cards") row.data.Price = "30";
      return row;
    },
  });
  const guard = moveGuard(moves[0])!;
  assert.equal(guard.destinationId, destination);
  assert.equal(guard.destinationRevision, "20");
  assert.deepEqual({ ...guard.expectedValues }, { Cost: "30", SKU: "DEF" });
  assert.equal(moveGuard(), null);
});
