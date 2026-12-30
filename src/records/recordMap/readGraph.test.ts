import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { MapColumn, MapPage, MapRow, MapTable } from "./data.ts";
import type { Reader, Scope, Snapshot } from "./readGraph.ts";
import type { ScriptInputKind } from "../../tables/api.ts";

const { initialPlan, readGraph, updatePlan } = loadSource("records/recordMap/readGraph") as typeof import("./readGraph.ts");
const { displayGraph, fieldId, ROOT } = loadSource("records/recordMap/model") as typeof import("./model.ts");
const { MapSession } = loadSource("records/recordMap/session") as typeof import("./session.ts");
const { translate: tr } = loadSource("i18n") as typeof import("../../i18n/index.ts");
const signal = () => new AbortController().signal;
const scope: Scope = {
  table: "Zakazka", profile: "sales", metadataProfile: "sales", id: "9223372036854775806",
  values: true, focus: "Spolu bez DPH", columnLimit: 128, pageSize: 20,
};
const column = (name: string, attrs: Partial<MapColumn> = {}): MapColumn => ({
  name, declared_type: "text", storage_type: "text", origin: "plain", filter_category: "editable",
  editability: "editable", link_target: null, link_mode: null, link_display_script: null, coupled_linked_columns: [],
  linked_value: null, script: null, used_by: [], child_reference: null, unique: false, rounded: false,
  quantity_ledger: false, boolean_ledger: null, fixed_currency: null, validation: null, carry: null, ...attrs,
});
const script = (inputs: ScriptInputKind[], readable_formula: string) => ({
  id: 1, script: "(expression)", description: "", formula_preview: "", readable_formula, inputs,
  client_evaluable: false, overridable: false,
});
const sum = (name: string, table: string, key: string) => column(name, {
  aggregateTargets: { 0: table },
  script: script([{ kind: "related_aggregate", operation: "sum", via_table: table, column: key }], "sum(" + key + ")"),
});
const row = (id: string, data: Record<string, string>, options: Partial<MapRow> = {}): MapRow => ({
  id, version: "2", revision: "77", data, links: {}, overrides: [], ...options,
});
const page = (rows: MapRow[]): MapPage => ({ rows, linkColumn: "Parent", hasMore: false, total: String(rows.length), offset: 0 });
const catalog = (table: string): MapTable => ({ table, profile: "sales", links: [], displayColumns: [] });
const emptyReader = (): Reader => ({
  catalog: async () => [], columns: async () => [], copies: async () => ({}),
  row: async () => { throw new Error("Unexpected row read"); },
  children: async () => { throw new Error("Unexpected related read"); },
});
const visible = (s: Snapshot, formulas: boolean) => displayGraph(s.graph, s.types, formulas, s.labels, s.expected);

test("ten Tovar lines reach Zakazka through separate six and four row VAT groups with one read per group", async () => {
  const defs: Record<string, MapColumn[]> = {
    Zakazka: [sum("Spolu bez DPH", "DPH_zakazky", "Zaklad"), sum("Spolu DPH", "DPH_zakazky", "DPH"),
      sum("Spolu s DPH", "DPH_zakazky", "Spolu")],
    DPH_zakazky: [column("Sadzba"), sum("Zaklad", "DPH_polozka", "PC"), column("DPH"), column("Spolu")],
    DPH_polozka: [column("Polozka", { link_target: "Tovar", link_mode: "lookup" }),
      column("PC", { linked_value: { link_column: "Polozka", source_table: "Tovar", source_column: "PC", mode: "lookup", source_script: null } })],
    Tovar: [column("JPC"), column("PocetMJ"), column("PC", { script: script([
      { kind: "this_row", column: "JPC", source_script: null }, { kind: "this_row", column: "PocetMJ", source_script: null },
    ], "JPC × PocetMJ") })],
  };
  const groups = [
    row("101", { Sadzba: "23%", Zaklad: "60", DPH: "13.80", Spolu: "73.80" }),
    row("102", { Sadzba: "5%", Zaklad: "40", DPH: "2", Spolu: "42" }),
  ];
  const lines = Array.from({ length: 10 }, (_, n) => row(String(200 + n), { PC: "10", Polozka: String(n + 1) },
    { links: { Polozka: { id: String(n + 1) } } }));
  const requests: string[] = [];
  const io: Reader = {
    ...emptyReader(),
    catalog: async () => [{ ...catalog("DPH_zakazky"), displayColumns: ["Sadzba"] }],
    columns: async (_, table) => defs[table],
    row: async (_, table, id) => {
      if (table === "Zakazka") return row(id, { "Spolu bez DPH": "100", "Spolu DPH": "15.80", "Spolu s DPH": "115.80" });
      if (table === "DPH_zakazky") return groups.find(g => g.id === id)!;
      if (table === "DPH_polozka") return lines.find(r => r.id === id)!;
      return row(id, { JPC: "5", PocetMJ: "2", PC: "10" });
    },
    children: async (_, _parent, id, child) => {
      requests.push(id);
      return page(child === "DPH_zakazky" ? groups : id === "101" ? lines.slice(0, 6) : lines.slice(6));
    },
  };
  const session = new MapSession(io);
  let plan = initialPlan();
  let state = await session.load(scope, plan, signal());
  const ports = state.graph.nodes[1].rows;
  assert.equal(ports.length, 6);
  assert.match(visible(state, true).nodes[1].rows[0].label, /23%/);
  const open = async (id: string) => {
    const path = state.actions.get(id)!.path;
    plan = updatePlan(plan, path, { expanded: true });
    state = await session.load(scope, plan, signal());
    return state.graph.nodes.find(n => n.id === path)!;
  };
  const first = await open(ports[0].id);
  const second = await open(ports[3].id);
  const six = await open(fieldId(first.id, "Zaklad"));
  const four = await open(fieldId(second.id, "Zaklad"));
  assert.deepEqual([six.rows.length, four.rows.length], [6, 4]);
  const detail = await open(four.rows[0].id);
  const source = await open(fieldId(detail.id, "PC"));
  assert.equal(source.subtitle, "#7");
  assert.equal(source.rows[2].formula, "JPC × PocetMJ");
  assert.deepEqual(requests, [scope.id, "101", "102"]);
  const ids = state.graph.nodes.flatMap(n => n.rows.map(r => r.id));
  assert.equal(ids.length, new Set(ids).size);
  assert.equal(state.graph.edges.filter(e => e.to === fieldId(first.id, "Zaklad")).length, 6);
  assert.equal(state.graph.edges.filter(e => e.to === fieldId(second.id, "Zaklad")).length, 4);
  assert.deepEqual(state.graph.edges.filter(e => e.to === fieldId(ROOT, "Spolu bez DPH")).map(e => e.from),
    [ports[0].id, ports[3].id]);
  assert.equal(visible(state, false).nodes[0].rows[0].formula, undefined);
  assert.equal(visible(state, false).nodes[0].rows[0].value, "100");
});

test("definitions show incoming links and formulas without fetching rows or following cycles", async () => {
  let reads = 0;
  const table = { ...catalog("Lines"), links: [{ column: "Order", target: "Zakazka" }] };
  const io: Reader = {
    ...emptyReader(), catalog: async () => [table],
    columns: async (_, name) => name === "Zakazka" ? [column("Total", { script: script([], "10") })]
      : [column("Order", { link_target: "Zakazka" })],
    row: async () => { reads++; return row("1", {}); },
    children: async () => { reads++; return page([]); },
  };
  const snapshot = await readGraph({ ...scope, values: false }, initialPlan(), io, signal());
  assert.deepEqual(snapshot.graph.nodes.map(n => n.title), ["Zakazka", "Lines"]);
  assert.equal(reads, 0);
  assert.equal(visible(snapshot, true).nodes[0].rows[0].formula, "10");
  assert.equal(visible(snapshot, false).nodes[0].rows[0].formula, undefined);
  assert.ok(snapshot.graph.nodes.every(n => n.rows.every(r => r.value === undefined)));
});

test("the active record opens on the focused column page and a grid draft replaces saved values", async () => {
  const reads: { id: string; fields: string[] }[] = [];
  const io: Reader = {
    ...emptyReader(),
    columns: async () => ["Code", "Description", "Quantity", "Price"].map(name => column(name)),
    row: async (_, _table, id, fields) => {
      reads.push({ id, fields });
      return row(id, { Quantity: "2", Price: "35" });
    },
  };
  const active = { ...scope, focus: "Price", columnLimit: 2 };
  const saved = await readGraph(active, initialPlan(), io, signal());
  assert.equal(saved.graph.nodes[0].subtitle, "#" + active.id);
  assert.equal(saved.graph.nodes[0].offset, 2);
  assert.equal(saved.graph.nodes[0].rows[1].value, "35");
  const root = row(active.id, { Quantity: "2", Price: "37" });
  const draft = await readGraph({ ...active, root, draft: true }, initialPlan(), io, signal());
  assert.equal(draft.graph.nodes[0].rows[1].value, "37");
  assert.deepEqual(reads, [{ id: active.id, fields: ["Quantity", "Price"] }]);
});

test("a table map uses the workspace catalog and each table owner without reading records on expansion", async () => {
  const reads: string[] = [];
  const io: Reader = {
    catalog: async profile => {
      reads.push("catalog " + profile);
      return [{ ...catalog("Products"), profile: "global" }, catalog("Lines"), catalog("Customers")];
    },
    columns: async (owner, name, workspace) => {
      reads.push([owner, name, workspace].join(" "));
      if (name === "Products") return [sum("Total", "Lines", "Price")];
      if (name === "Lines") return [column("Price"), column("Name", {
        linked_value: { link_column: "Buyer", source_table: "Customers", source_column: "Name", mode: "copied", source_script: null },
      })];
      return [column("Name")];
    },
    row: async () => { reads.push("row"); return row("1", {}); },
    children: async () => { reads.push("children"); return page([]); },
    copies: async () => { reads.push("copies"); return {}; },
  };
  const session = new MapSession(io);
  const definition: Scope = {
    profile: "global", metadataProfile: "sales", table: "Products", id: "", values: false, columnLimit: 128, pageSize: 20,
  };
  const plan = initialPlan();
  const first = await session.load(definition, plan, signal());
  const name = fieldId(first.graph.nodes[1].id, "Name");
  const path = first.actions.get(name)!.path;
  const opened = await session.load(definition, updatePlan(plan, path, { expanded: true }), signal());
  assert.deepEqual(reads, ["catalog sales", "global Products sales", "sales Lines sales", "sales Customers sales"]);
  assert.equal(visible(opened, true).nodes[0].rows[0].formula, "sum(Price)");
  assert.equal(visible(opened, false).nodes[0].rows[0].formula, undefined);
  assert.ok(opened.graph.edges.some(edge => edge.from === fieldId(path, "Name") && edge.to === name));
  assert.ok(opened.graph.nodes.every(node => !node.subtitle && node.rows.every(field => field.value === undefined)));
});

test("copied values follow their own pinned version, overrides suppress automatic inputs, history never requests today's contributors", async () => {
  const requests: string[] = [];
  const io: Reader = {
    ...emptyReader(),
    columns: async (_, table) => table === "Zakazka" ? [
      column("Item", { link_target: "Items", link_mode: "copied" }),
      column("Price", { linked_value: { link_column: "Item", mode: "copied", source_table: "Items", source_column: "Price", source_script: null } }),
      sum("Total", "Lines", "Price"), sum("Other", "Lines", "Price"),
    ] : [column("Price")],
    row: async (_, _table, id, _fields, version) => { requests.push(String(version)); return row(id, { Price: "10" }, { version }); },
    copies: async () => ({ Price: { table: "Items", id: "88", version: "4", manual: false } }),
    children: async () => { requests.push("children"); return page([]); },
  };
  const root = row(scope.id, { Item: "88", Price: "10", Total: "19" },
    { links: { Item: { id: "88", version: "7" } }, overrides: ["Total"], expected: { Total: "20" } });
  const initial = await readGraph({ ...scope, root }, initialPlan(), io, signal());
  const plan = updatePlan(initialPlan(), initial.actions.get(fieldId(ROOT, "Price"))!.path, { expanded: true });
  const live = await readGraph({ ...scope, root }, plan, io, signal());
  assert.ok(requests.includes("4"));
  assert.ok(live.graph.edges.every(e => e.to !== fieldId(ROOT, "Total")));
  const total = visible(live, true).nodes[0].rows[2];
  assert.equal(total.formula, undefined);
  assert.match(total.detail!, /20/);
  requests.length = 0;
  await readGraph({ ...scope, root, version: "5" }, updatePlan(plan, initial.actions.get(fieldId(ROOT, "Other"))!.path, { expanded: true }), io, signal());
  assert.ok(!requests.includes("children") && !requests.includes("4"));
});

test("changing a contributor page drops former descendants and preserves the authoritative total", async () => {
  const seen: Array<[string, string] | undefined> = [];
  const io: Reader = {
    ...emptyReader(),
    columns: async (_, name) => name === "Zakazka" ? [sum("Total", "Lines", "Price")] : [column("Price")],
    children: async (_, _parent, _id, _table, _names, offset, _link, cursor) => {
      seen.push(cursor && [cursor.id, cursor.linkColumn]);
      return { ...page([row(offset ? "21" : "20", { Price: "4" })]), offset: offset ?? 0, hasMore: !offset };
    },
  };
  const request = { ...scope, root: row(scope.id, { Total: "800" }) };
  const first = await readGraph(request, initialPlan(), io, signal());
  const node = first.graph.nodes[1];
  const child = first.actions.get(node.rows[0].id)!.path;
  const open = updatePlan(initialPlan(), child, { expanded: true });
  const cursor = first.cursors.get(node.id)!;
  const next = updatePlan(open, node.id, {
    offset: 20, cursor: { direction: "next", id: cursor.last, linkColumn: cursor.linkColumn },
  });
  assert.equal(next.expanded.has(child), false);
  const result = await readGraph(request, next, io, signal());
  assert.deepEqual(seen, [undefined, ["20", "Parent"]]);
  assert.equal(result.graph.nodes[1].rows[0].label, "#21");
  assert.equal(result.graph.nodes[0].rows[0].value, "800");
});

test("the first root snapshot precedes neighbour reads and stays isolated through completion", async () => {
  const events: string[] = [];
  const previews: Snapshot[] = [];
  const session = new MapSession({
    ...emptyReader(),
    columns: async (_, name) => {
      events.push(name);
      return name === "Zakazka" ? [sum("Total", "Lines", "Price")] : [column("Price")];
    },
    children: async () => page([row("21", { Price: "4" })]),
  });
  const request = { ...scope, focus: "Total", root: row(scope.id, { Total: "800" }) };
  const publish = (snapshot: Snapshot) => { events.push("root"); previews.push(snapshot); };
  const full = await session.load(request, initialPlan(), signal(), publish);
  assert.deepEqual(events, ["Zakazka", "root", "Lines"]);
  const first = previews[0];
  assert.equal(first.graph.nodes.length, 1);
  assert.equal(first.graph.edges.length, 0);
  assert.equal(first.types.size, 1);
  assert.equal(first.cursors.size, 0);
  assert.equal(first.indexed, false);
  assert.equal(visible(first, true).nodes[0].rows[0].formula, "sum(Price)");
  assert.equal(visible(first, false).nodes[0].rows[0].value, "800");
  assert.deepEqual(first.graph.nodes[0], full.graph.nodes[0]);
  assert.notEqual(first.graph.nodes[0].rows, full.graph.nodes[0].rows);
  assert.equal(full.graph.edges.length, 1);
  assert.equal(full.cursors.size, 1);
  const folded = updatePlan(initialPlan(), full.graph.nodes[1].id, { expanded: false });
  await session.load(request, folded, signal(), publish);
  await session.load(request, initialPlan(), signal(), publish);
  assert.equal(previews.length, 1);
});

test("a click during the first neighbour read supersedes it and reuses the visible root", async () => {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  let start!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  let graph!: Snapshot;
  let rootReads = 0;
  const session = new MapSession({
    ...emptyReader(),
    columns: async (_, name) => name === "Zakazka" ? [sum("Total", "Lines", "Price")] : [column("Price")],
    row: async (_, _table, id) => { rootReads++; return row(id, { Total: "51" }); },
    children: async () => { start(); await wait; return page([row("2", { Price: "51" })]); },
  });
  const first = session.load(scope, initialPlan(), signal(), preview => { graph = preview; });
  await started;
  const path = graph.actions.get(fieldId(ROOT, "Total"))!.path;
  const folded = updatePlan(initialPlan(), path, { expanded: false });
  const latest = session.load(scope, folded, signal(), () => assert.fail("Repeated preview"));
  release();
  await assert.rejects(first, { name: "AbortError" });
  const next = await latest;
  assert.equal(rootReads, 1);
  assert.equal(next.graph.nodes.length, 1);
  assert.equal(next.graph.nodes[0].rows[0].open, "expand");
  assert.equal(graph.graph.nodes[0].rows[0].open, "collapse");
});

test("aborting at the first paint prevents old neighbours from reaching a different profile and saved version", async () => {
  const reads: string[] = [];
  const session = new MapSession({
    ...emptyReader(),
    columns: async (profile, name) => {
      reads.push(profile + "." + name);
      return name === "Zakazka" ? [sum("Total", "Lines", "Price")] : [column("Price")];
    },
    row: async (profile, _table, id, _fields, version) => {
      reads.push([profile, id, version ?? "live"].join("."));
      return row(id, { Total: version ? "5" : "9" }, { version: version ?? "2" });
    },
    children: async () => { reads.push("children"); return page([]); },
  });
  const request = new AbortController();
  await assert.rejects(session.load(scope, initialPlan(), request.signal, () => request.abort()), { name: "AbortError" });
  const history = { ...scope, profile: "other", metadataProfile: "other", id: "77", version: "6" };
  const previews: Snapshot[] = [];
  const next = await session.load(history, initialPlan(), signal(), snapshot => previews.push(snapshot));
  assert.deepEqual(reads, ["sales.Zakazka", "sales." + scope.id + ".live", "other.Zakazka", "other.77.6", "other.Lines"]);
  assert.equal(previews[0].graph.nodes[0].subtitle, "#77 · v6");
  assert.equal(next.graph.nodes[0].rows[0].value, "5");
  assert.equal(next.graph.nodes[1].subtitle, tr("record-map-definition-only"));
});

test("denied, stale or single-table roots do not emit an intermediate graph", async () => {
  const previews: Snapshot[] = [];
  const publish = (snapshot: Snapshot) => previews.push(snapshot);
  const denied: Reader = {
    ...emptyReader(), columns: async () => [sum("Total", "Lines", "Price")],
    row: async () => { throw { kind: "grpc", code: 7 }; },
  };
  await assert.rejects(readGraph(scope, initialPlan(), denied, signal(), publish));
  const stale = { ...scope, root: row("42", { Total: "90" }) };
  await assert.rejects(readGraph(stale, initialPlan(), denied, signal(), publish), /Stale map root/);
  const io = { ...emptyReader(), columns: async () => [column("Name")] };
  const definition = await readGraph({ ...scope, values: false }, initialPlan(), io, signal(), publish);
  assert.equal(definition.graph.nodes.length, 1);
  assert.equal(previews.length, 0);
});

test("denied and stale reads do not replace the current map", async () => {
  const io: Reader = {
    ...emptyReader(),
    columns: async (_, table) => table === "Zakazka" ? [sum("Total", "Child", "Value")] : [column("Value")],
    children: async () => { throw { kind: "grpc", code: 7 }; },
  };
  const request = { ...scope, root: row(scope.id, { Total: "0" }) };
  const first = await readGraph(request, initialPlan(), io, signal());
  assert.equal(first.graph.nodes[1].rows[0].label, tr("record-map-denied"));
  assert.equal(first.graph.nodes[0].rows[0].value, "0");
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const session = new MapSession({ ...io, catalog: async () => { await waiting; return []; } });
  const obsolete = new AbortController();
  const pending = session.load(request, initialPlan(), obsolete.signal);
  obsolete.abort();
  const latest = session.load({ ...scope, values: false }, initialPlan(), signal());
  release();
  await assert.rejects(pending, { name: "AbortError" });
  assert.ok((await latest).graph.nodes.every(n => n.rows.every(r => r.value === undefined)));
});

test("a wide incoming neighborhood is browsable in pages without opening every related table", async () => {
  const children = Array.from({ length: 41 }, (_, i) => ({
    ...catalog("Child " + i), links: [{ column: "Parent", target: "Zakazka" }],
  }));
  const io: Reader = {
    ...emptyReader(), catalog: async () => children,
    columns: async (_, name) => [column(name === "Zakazka" ? "Number" : "Parent")],
  };
  const request = { ...scope, values: false };
  const first = await readGraph(request, initialPlan(), io, signal());
  assert.equal(first.graph.nodes.length, 2);
  const related = first.graph.nodes[1];
  assert.equal(related.rows.length, 20);
  const plan = updatePlan(initialPlan(), related.id, { offset: 40 });
  const last = await readGraph(request, plan, io, signal());
  assert.deepEqual(last.graph.nodes[1].rows.map(r => r.label), ["Child 40.Parent"]);
  const path = last.actions.get(last.graph.nodes[1].rows[0].id)!.path;
  const expanded = await readGraph(request, updatePlan(plan, path, { expanded: true }), io, signal());
  assert.equal(expanded.graph.nodes[2].title, "Child 40");
});

test("new drafts and unknown aggregate paths never issue related row reads", async () => {
  let count = 0;
  const aggregate = sum("Total", "Lines", "Price");
  const io: Reader = {
    ...emptyReader(), columns: async (_, name) => [name === "Zakazka" ? aggregate : column("Price")],
    children: async () => { count++; return page([]); },
  };
  const draft = await readGraph({ ...scope, id: "", root: row("", {}), draft: true }, initialPlan(), io, signal());
  assert.equal(draft.graph.nodes[1].subtitle, tr("record-map-definition-only"));
  aggregate.aggregateTargets = undefined;
  const unknown = await readGraph({ ...scope, root: row(scope.id, { Total: "19" }) }, initialPlan(), io, signal());
  assert.equal(unknown.graph.nodes[0].rows[0].status, tr("record-map-unavailable"));
  assert.equal(unknown.graph.nodes.length, 1);
  assert.equal(count, 0);
});
