import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedQuery } from "../api";
import { receipt } from "./testDocument.ts";

const { invoiceForLink } = loadSource("modules/einvoicing/received/invoiceLink") as typeof import("./invoiceLink");
const { invoiceWay } = loadSource("modules/einvoicing/received/way") as typeof import("./way");
const { einvoicingApi, InboxView } = loadSource("modules/einvoicing/api") as typeof import("../api");
const { recordsApi } = loadSource("records/api") as typeof import("../../../records/api");
const metadata = loadSource("records/lib/recordPrefetch") as typeof import("../../../records/lib/recordPrefetch");
const { createWorkspaceCache } = loadSource("workspace/workspaceCache") as typeof import("../../../workspace/workspaceCache");
const { workspaceApi } = loadSource("workspace/api") as typeof import("../../../workspace/api");

const read = [{ object: "data:global/e_inbox", action: "read" }];
const year = "rok_2026";
const invoice = receipt({ document_id: "E-554", record_id: "901", id: "54", channel: "P & S" });
const route = "/einvoicing/received?channel=P+%26+S&id=54";
const parent = (name: string) => ({ name, link_target: "received_invoices" });

function setup(t: TestContext) {
  const cache = createWorkspaceCache({} as Parameters<typeof createWorkspaceCache>[0]);
  cache.resetWorkspaceCacheIfScopeChanged("books");
  const session = cache.getSession()!;
  session.profileTree.set({ shared_profile_name: "global", enabled_modules: { global: { module_ids: ["einvoicing"] } } });
  session.profileDetails(year).set({ tables: [
    { name: "received_invoices", global: true },
    { name: "Lines", global: true, columns: [parent("Doklad")] },
    { name: "VAT", global: true, columns: [parent("Bill")] },
    { name: "Other", global: true, columns: [{ name: "Bill", link_target: "Orders" }] },
    { name: "Local", global: false, columns: [parent("Doklad")] },
    { name: "Unknown", global: true },
  ] });
  const requests: string[] = [];
  const queries: ReceivedQuery[] = [];
  t.mock.method(metadata, "fetchTableMetadata", async (_session: unknown, _revision: number, profile: string, catalog: string, table: string) => {
    requests.push(`metadata ${profile}/${catalog}/${table}`);
    const columns = session.profileDetails(year).get()?.tables?.find(candidate => candidate.name === table)?.columns;
    return { structure: { columns: columns ?? [{ name: "Bill", link_target: "Other" }] } };
  });
  t.mock.method(recordsApi, "getRecord", async (profile: string, table: string, id: string) => {
    requests.push(`${profile}/${table}/${id}`);
    if (table === "Lines") return { row: { data: { Doklad: "901", Bill: "15" } } };
    if (table === "VAT") return { data: { Bill: "901" } };
    return { row_display_values: ["E-554", "Northwind"] };
  });
  t.mock.method(einvoicingApi, "einvoicingReceived", async (query: ReceivedQuery) => {
    queries.push(query);
    return query.before_id === "0" ? { documents: [{ ...invoice, record_id: "900" }], next_before_id: "60" }
      : { documents: [invoice], next_before_id: "0" };
  });
  return { session, requests, queries, find: (table: string, id = "13", permissions = read) => invoiceForLink(session, permissions, year, table, id) };
}

test("the invoice breadcrumb uses the document name and its channel and inbox id", () => {
  assert.deepEqual(invoiceWay(invoice), [{ label: "Received", to: "/einvoicing" }, { label: "E-554", to: route }]);
});

test("a received invoice is found by row id across pages of the same display name", async t => {
  const { requests, queries, find } = setup(t);
  assert.equal(await find("received_invoices", "901"), route);
  assert.deepEqual(requests, ["global/received_invoices/901"]);
  assert.deepEqual(queries, ["0", "60"].map(before_id => ({ profile_name: "global", view: InboxView.All, before_id,
    channel: "", text: "E-554", received_from: "", received_to: "", year: "", page_size: 200 })));
});

test("a line and a VAT row follow their own link to the invoice", async t => {
  const { requests, find } = setup(t);
  for (const table of ["Lines", "VAT"]) {
    assert.equal(await find(table), route);
    assert.deepEqual(requests.splice(0), [`metadata global/${year}/${table}`, `global/${table}/13`, "global/received_invoices/901"]);
  }
});

test("ordinary links need no request and an unknown shared table is never read without an invoice link", async t => {
  const { requests, queries, find } = setup(t);
  for (const table of ["Local", "Other", "Absent"]) assert.equal(await find(table), undefined);
  assert.deepEqual(requests, []);
  assert.equal(await find("Unknown"), undefined);
  assert.deepEqual(requests, [`metadata global/${year}/Unknown`]);
  assert.deepEqual(queries, []);
});

test("without inbox read access or the shared module the link stays a record", async t => {
  const { session, requests, queries, find } = setup(t);
  assert.equal(await find("Lines", "13", [{ object: `data:${year}/e_inbox`, action: "read" }]), undefined);
  t.mock.method(workspaceApi, "getModuleConfiguration", async (scope: unknown) => ({ scope, effective_modules: [] }));
  assert.equal(await find("received_invoices", "901", [...read, { object: "struct:profile", action: "manage" }]), undefined);
  session.profileTree.set({ shared_profile_name: "global", enabled_modules: { [year]: { module_ids: ["einvoicing"] } } });
  assert.equal(await find("VAT"), undefined);
  assert.deepEqual(requests, []);
  assert.deepEqual(queries, []);
});

test("a missing document or a failed lookup leaves the original record link available", async t => {
  const { find } = setup(t);
  assert.equal(await find("received_invoices", "999"), undefined);
  t.mock.method(einvoicingApi, "einvoicingReceived", async () => { throw new Error("offline"); });
  assert.equal(await find("Lines"), undefined);
});
