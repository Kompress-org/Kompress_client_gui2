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
    return { table_name: "einvoices", nodes: [{ repeat_table: "" }, { repeat_table: args.payload.name === "Credit" ? "einvoice_vat" : "einvoice_lines" }] };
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
