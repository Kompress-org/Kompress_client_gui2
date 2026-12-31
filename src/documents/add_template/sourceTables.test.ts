import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { templateSourceTables } = loadSource("documents/add_template/sourceTables") as typeof import("./sourceTables");

test("templateSourceTables passes owner_link_column through for dynamic tables", () => {
  const tables = templateSourceTables({
    tables: [
      {
        name: "einvoice_references",
        profile_name: "global",
        global: true,
        table_kind: 1,
        owner_link_column: "Invoice",
        columns: [
          { name: "Invoice", field_type: "link(einvoices)", link_target: "einvoices" },
          { name: "Original invoice", field_type: "link(einvoices)", link_target: "einvoices" },
        ],
      },
      {
        name: "CustomChild",
        table_kind: 1,
        ownerLinkColumn: "Parent",
        columns: [{ name: "Parent", field_type: "link(Orders)", link_target: "Orders" }],
      },
      {
        name: "Orders",
        table_kind: 1,
        columns: [{ name: "Number", field_type: "text" }],
      },
    ],
  }, "rok_2026", { profile: "global", main: ["einvoices"], lists: ["einvoice_references"] });

  assert.equal(tables[0].ownerLink, "Invoice");
  assert.equal(tables[0].issued, "list");
  assert.equal(tables[1].ownerLink, "Parent");
  assert.equal(tables[2].ownerLink, undefined);
});
