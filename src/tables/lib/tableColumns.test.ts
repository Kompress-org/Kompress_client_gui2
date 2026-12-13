import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { editableTableColumns, tableDefinition, tableParts } from "./tableColumns.ts";

describe("tableColumns", () => {
  it("splits profile.table selections cleanly", () => {
    assert.deepEqual(tableParts("main.Items"), { profile: "main", table: "Items" });
    assert.equal(tableParts("Items"), null);
    assert.equal(tableParts(".Items"), null);
    assert.equal(tableParts("main."), null);
  });

  it("extracts editable columns and fixed currencies while skipping system and child columns", () => {
    const structure = {
      columns: [
        { name: "id", data_type: "bigint" },
        { name: "__internal", data_type: "text" },
        { name: "Items_children", child_reference: true },
        { name: "PC", data_type: "numeric" },
        { name: "Note", data_type: "text" },
      ],
      money_groups: [{ currency: { kind: "fixed", code: "EUR" }, amounts: ["PC"] }],
    };
    const details = {
      tables: [
        {
          name: "Products",
          columns: [
            { name: "PC", field_type: "money" },
            { name: "Note", field_type: "text" },
          ],
        },
      ],
    };

    assert.equal(tableDefinition(details, "Products")?.name, "Products");
    assert.deepEqual(editableTableColumns(structure, details, "Products"), [
      { name: "PC", fieldType: "money", storageType: "numeric", currency: "EUR" },
      { name: "Note", fieldType: "text", storageType: "text", currency: null },
    ]);
  });
});
