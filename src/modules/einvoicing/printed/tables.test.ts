import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../../shared/test/loadSource.ts";

const { invoiceTables } = loadSource("modules/einvoicing/printed/tables") as typeof import("./tables");
const { emptyChannel } = loadSource("modules/einvoicing/postman/model") as typeof import("../postman/model");

test("a year sees the shared invoice tables of every layout, but only with the right to read them", async t => {
  const setup = { ...emptyChannel("global"), name: "Slovak eFaktúra", mapping: "Invoice", layouts: [{ type_codes: ["381"], format: "", mapping: "Credit" }] };
  const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
  let refusal: string | undefined;
  t.mock.method(transport, "invoke", async (command: string, args: { payload: { name: string } }) => {
    if (command === "einvoicing_list_channels") return [{ channel: setup, account: null }];
    if (refusal) throw refusal;
    return { mapping: { table_name: "einvoices", nodes: [{ repeat_table: "" }, { repeat_table: args.payload.name === "Credit" ? "einvoice_vat" : "einvoice_lines" }] }, link_rules: [] };
  });
  const tree = (modules: string[]) => ({ shared_profile_name: "global", enabled_modules: { global: { module_ids: modules } } });
  assert.deepEqual(await invoiceTables(tree(["einvoicing"])), { profile: "global", main: ["einvoices", "einvoices"], lists: ["einvoice_lines", "einvoice_vat"] });
  const nothing = { profile: "global", main: [], lists: [] };
  assert.deepEqual(await invoiceTables(tree([])), nothing);
  refusal = JSON.stringify({ kind: "grpc", code: 7 });
  assert.deepEqual(await invoiceTables(tree(["einvoicing"])), nothing);
  refusal = JSON.stringify({ kind: "grpc", code: 14 });
  await assert.rejects(invoiceTables(tree(["einvoicing"])), cause => cause === refusal);
});

test("rok_2026 attaches the invoice number and nested line properties from the XML mapping definition", async t => {
  const { invoiceTableRole } = loadSource("modules/einvoicing/printed/tables") as typeof import("./tables");
  const { attachmentMapping, matchTextTemplateTables } = loadSource("documents/lib/invoiceHydration") as typeof import("../../../documents/lib/invoiceHydration");
  const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
  const channel = { ...emptyChannel("global"), mapping: "Peppol invoice", layouts: [] };
  const mapping = {
    name: channel.mapping, profile_name: "global", table_name: "einvoices",
    nodes: ["", "einvoice_lines", "einvoice_line_properties"].map(repeat_table => ({ repeat_table })),
  };
  let available = true;
  t.mock.method(transport, "invoke", async (command: string) => {
    if (command === "einvoicing_list_channels") return [{ channel, account: null }];
    assert.equal(command, "xml_get_mapping");
    return { mapping: available ? mapping : null, link_rules: [] };
  });
  const tree = { shared_profile_name: "global", enabled_modules: { global: { module_ids: ["einvoicing"] } } };
  const issued = await invoiceTables(tree);
  const field = (name: string, linkTarget?: string) => ({ name, fieldType: linkTarget ? `link(${linkTarget})` : "text", linkTarget });
  const tables = [
    { name: "einvoices", columns: [field("Number")] },
    { name: "einvoice_lines", columns: [field("Item"), field("Invoice", "einvoices")] },
    { name: "einvoice_line_properties", columns: [field("Value"), field("Line", "einvoice_lines")] },
  ].map(table => ({ ...table, profileName: "global", issued: invoiceTableRole(issued, "global", table.name) }));
  const paths = ["einvoices.Number", "items[].einvoice_lines.Item", "items[].properties[].einvoice_line_properties.Value"];
  assert.equal(matchTextTemplateTables(paths, "rok_2026", tables).kind, "existing");
  assert.deepEqual(attachmentMapping(paths, tables, "rok_2026", {}, "").existingTables, { root_table: "einvoices", lists: [
    { collection_path: "items[]", table_name: "einvoice_lines", parent_link: "Invoice" },
    { collection_path: "items[].properties[]", table_name: "einvoice_line_properties", parent_link: "Line" },
  ] });
  available = false;
  await assert.rejects(invoiceTables(tree), { i18n_key: "invoice-mapping-missing", args: { name: channel.mapping } });
});
