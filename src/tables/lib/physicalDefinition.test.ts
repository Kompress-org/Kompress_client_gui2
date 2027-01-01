import assert from "node:assert/strict";
import test from "node:test";
import { initialPhysicalEntries, nonnegativeLedgerColumns, physicalReplacement, physicalRoot, type NewPhysicalColumn, type PhysicalColumn } from "./physicalDefinition.ts";
import { LinkMode } from "./linkMode.ts";

function existing(column_id: string, name: string, extra: Partial<PhysicalColumn> = {}): PhysicalColumn {
  return { column_id, name, field_type: "text", generated_from: "", system: false, removable: true, ...extra };
}
const added: NewPhysicalColumn = {
  name: "X", field_type: "text", linked_value: null, indexed: true,
  quantity_ledger: false, boolean_ledger: 0, required: false, unique: false, rounded: false, currency: "",
};

test("replacement sends native serde variants in the requested A X B order", () => {
  const [a, b] = initialPhysicalEntries([existing("101", "A"), existing("102", "B")]);
  assert.deepEqual(physicalReplacement([a, { kind: "new", key: "new", column: added }, b]), {
    columns: [
      { column: { ExistingColumnId: "101" } },
      { column: { NewColumn: { name: "X", field_type: "text", quantity_ledger: false, boolean_ledger: 0, currency: "", required: false, rounding: 0 } } },
      { column: { ExistingColumnId: "102" } },
    ],
  });
});

test("new numeric ledger restrictions are independent and ordinary columns are skipped", () => {
  const columns = [
    { ...added, name: "Stock", field_type: "int", quantity_ledger: true },
    { ...added, name: "Mass", field_type: "numeric", quantity_ledger: true, allow_negative_balance: false },
    { ...added, name: "Credit", field_type: "money", quantity_ledger: true, allow_negative_balance: true },
    { ...added, name: "Available", field_type: "boolean", boolean_ledger: 1 },
    added,
  ];
  assert.deepEqual(nonnegativeLedgerColumns(columns), ["Stock", "Mass"]);
});

test("retained IDs ignore renamed and physical-looking aliases", () => {
  const entries = initialPhysicalEntries([existing("101", "102"), existing("102", "Renamed")]);
  assert.deepEqual(physicalReplacement(entries).columns, [
    { column: { ExistingColumnId: "101" } }, { column: { ExistingColumnId: "102" } },
  ]);
});

test("system fields and generated companions are not sent as separate retained columns", () => {
  const columns = [existing("1", "id", { system: true }), existing("2", "Phone.with.dots"),
    existing("3", "Extension", { generated_from: "Phone.with.dots" })];
  assert.deepEqual(initialPhysicalEntries(columns).map((row) => row.column.name), ["Phone.with.dots"]);
  assert.equal(physicalRoot(columns[2], columns).column_id, "2");
});

test("stored linked values remain roots while their own companions follow them", () => {
  const columns = [existing("1", "partner"), existing("2", "Address", {
    generated_from: "partner.address", linked_value: { link_column: "partner", source_column: "address", mode: LinkMode.Lookup },
  }), existing("3", "Address country", {
    generated_from: "Address", linked_value: { link_column: "partner", source_column: "country", mode: LinkMode.Lookup },
  }), existing("4", "Unrelated", {
    generated_from: "Address", linked_value: { link_column: "other", source_column: "country", mode: LinkMode.Lookup },
  })];
  assert.deepEqual(initialPhysicalEntries(columns).map((row) => row.column.name), ["partner", "Address", "Unrelated"]);
});

test("identities past 2^53 are retained exactly", () => {
  const rows = initialPhysicalEntries([existing("9007199254740992", "A"), existing("9007199254740993", "B")]);
  assert.deepEqual(physicalReplacement(rows).columns, [
    { column: { ExistingColumnId: "9007199254740992" } }, { column: { ExistingColumnId: "9007199254740993" } },
  ]);
});

test("invalid and duplicate identities are rejected before invocation", () => {
  for (const id of ["0", "-1", "unknown", "1e3", "9223372036854775808"]) {
    assert.throws(() => physicalReplacement(initialPhysicalEntries([existing(id, "A")])), /physical-invalid-identity/);
  }
  const [a] = initialPhysicalEntries([existing("101", "A")]);
  assert.throws(() => physicalReplacement([a, a]), /physical-invalid-identity/);
});

test("linked values send inferred-type definitions and removals omit only removed IDs", () => {
  const [a] = initialPhysicalEntries([existing("101", "A")]);
  const result = physicalReplacement([a, { kind: "new", key: "projection", column: {
    ...added, linked_value: { link_column: "partner", source_column: "name", mode: LinkMode.Copied },
  } }]);
  assert.deepEqual(result.columns[1], { column: { NewColumn: {
    name: "X", linked_value: { link_column: "partner", source_column: "name", mode: LinkMode.Copied }, required: false,
  } } });
  assert.deepEqual(physicalReplacement([]), { columns: [] });
});


test("physical replacement preserves the new LINK column mode", () => {
  for (const link_mode of [0, 1] as const) {
    const replacement = physicalReplacement([{ kind: "new", key: "link", column: {
      ...added, field_type: "link(customers)", link_mode,
    } }]);
    assert.equal((replacement.columns[0].column.NewColumn as { link_mode?: number } | undefined)?.link_mode, link_mode);
  }
});
