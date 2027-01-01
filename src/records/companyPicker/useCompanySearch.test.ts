import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { CompanyDetails, CompanySelection, CompanySuggestion } from "../lib/companies.ts";

const { useCompanySearch } = loadSource("records/companyPicker/useCompanySearch") as typeof import("./useCompanySearch");
const { CompanyDirectory, CompanySource } = loadSource("records/lib/companies") as typeof import("../lib/companies");
const { recordsApi } = loadSource("records/api") as typeof import("../api");

type Options = Parameters<typeof useCompanySearch>[0];
const company = (name: string, id = name): CompanySuggestion =>
  ({ key: { source: CompanySource.SlovakRpo, id }, details: { name, registration_number: "123" } as CompanyDetails });
const selection = (name: string, preview_changed = false): CompanySelection =>
  ({ id: "8", revision: "3", details: company(name).details, preview_changed });

/** Runs the hook in a component without DOM nodes, like the action guard's test. */
function mount(t: TestContext, options: Partial<Options>) {
  const view = { HTMLIFrameElement: class {}, setTimeout, clearTimeout };
  const body = { nodeName: "BODY" };
  const ownerDocument = Object.assign(new EventTarget(), { nodeType: 9, defaultView: view, body, activeElement: body });
  Object.assign(view, { document: ownerDocument });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: view });
  const root = createRoot(Object.assign(new EventTarget(), { nodeType: 11, ownerDocument }) as unknown as DocumentFragment);
  const selected: CompanySelection[] = [];
  let props: Options = { profile: "global", directory: CompanyDirectory.Sk, query: "", active: true, onSelect: (picked) => selected.push(picked), ...options };
  let search!: ReturnType<typeof useCompanySearch>;
  function Probe(probe: Options) {
    search = useCompanySearch(probe);
    return null;
  }
  const render = (changes: Partial<Options> = {}) => {
    props = { ...props, ...changes };
    flushSync(() => root.render(createElement(Probe, props)));
  };
  t.after(() => {
    flushSync(() => root.unmount());
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
  render();
  return { render, selected, get search() { return search; }, names: () => search.suggestions.map(({ details }) => details.name) };
}

async function until(done: () => boolean) {
  for (let round = 0; round < 100 && !done(); round += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(done());
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

function answer({ found = [], saved = [], select }: {
  found?: CompanySuggestion[]; saved?: string[]; select?: () => Promise<CompanySelection>;
}) {
  const calls = { search: [] as unknown[][], select: [] as unknown[][] };
  recordsApi.searchCompanies = async (...args) => { calls.search.push(args); return { suggestions: found, registry_unavailable: false }; };
  recordsApi.search = async () => ({ hits: saved.map((name, index) => ({
    id: String(index + 1), content_json: JSON.stringify({ name, source: String(CompanySource.SlovakRpo), source_id: name }),
  })) }) as Awaited<ReturnType<typeof recordsApi.search>>;
  recordsApi.selectCompany = async (...args) => { calls.select.push(args); return select ? select() : selection(args[1].details.name); };
  return calls;
}

for (const profile of ["global", "rok_2026"]) test(`text already typed is looked up in the chosen register of ${profile}, and the picked company is verified`, async (t) => {
  const calls = answer({ found: [company("Kompress")] });
  const view = mount(t, { profile, query: "kompre", immediateQuery: "kompre" });
  await until(() => view.search.suggestions.length > 0 && !view.search.busy);
  assert.deepEqual(calls.search, [[profile, CompanyDirectory.Sk, "kompre"]]);
  assert.equal(view.search.current, 0);
  await view.search.choose(view.search.suggestions[0]);
  assert.deepEqual(calls.select, [[profile, company("Kompress")]]);
  assert.deepEqual(view.selected, [selection("Kompress")]);
});

test("nothing typed offers the recent companies without asking the registers", async (t) => {
  const calls = answer({ saved: ["Newest", "Older"] });
  const view = mount(t, {});
  await until(() => view.search.suggestions.length > 0);
  assert.equal(view.search.searching, false);
  assert.deepEqual(view.names(), ["Newest", "Older"]);
  assert.equal(view.search.current, -1);
  assert.deepEqual(calls.search, []);
});

test("typing waits for a pause unless the search is asked for at once", async (t) => {
  const calls = answer({ found: [company("Kompress"), company("Komplet")] });
  const view = mount(t, {});
  view.render({ query: "komp" });
  assert.equal(view.search.busy, true);
  await settle();
  assert.deepEqual(calls.search, []);
  view.search.searchNow();
  await until(() => !view.search.busy);
  assert.deepEqual(calls.search, [["global", CompanyDirectory.Sk, "komp"]]);
  assert.deepEqual(view.names(), ["Kompress", "Komplet"]);
});

test("the keys move through the companies and stop at the ends", async (t) => {
  answer({ found: [company("Komp A"), company("Komp B"), company("Komp C")] });
  const view = mount(t, { query: "komp", immediateQuery: "komp" });
  await until(() => view.search.suggestions.length === 3 && !view.search.busy);
  const moved = [1, 1, 1, 1, -1, -1, -1].map((direction) => {
    flushSync(() => view.search.move(direction as 1 | -1));
    return view.search.current;
  });
  assert.deepEqual(moved, [0, 1, 2, 2, 1, 0, 0]);
});

test("with no company offered there is none to move to", (t) => {
  answer({});
  const view = mount(t, {});
  for (const direction of [1, -1] as const) {
    flushSync(() => view.search.move(direction));
    assert.equal(view.search.current, -1);
  }
});

test("a verification under way is dropped when the full picker opens over the field", async (t) => {
  let finish!: (company: CompanySelection) => void;
  answer({ found: [company("Kompress")], select: () => new Promise((resolve) => { finish = resolve; }) });
  const view = mount(t, { query: "kompre", immediateQuery: "kompre" });
  await until(() => view.search.current === 0);
  const choosing = view.search.choose(view.search.suggestions[0]);
  await until(() => view.search.verifying);
  view.render({ active: false });
  assert.equal(view.search.verifying, false);
  finish(selection("Kompress"));
  await choosing;
  assert.deepEqual(view.selected, []);
});

test("a company whose details changed is shown again and has to be chosen again", async (t) => {
  const answers = [selection("Kompress a.s.", true), selection("Kompress a.s.")];
  const calls = answer({ found: [company("Kompress", "1")], select: async () => answers.shift()! });
  const view = mount(t, { query: "kompre", immediateQuery: "kompre" });
  await until(() => view.search.current === 0);
  await view.search.choose(view.search.suggestions[0]);
  await until(() => view.names()[0] === "Kompress a.s." && !view.search.verifying);
  assert.deepEqual(view.selected, []);
  await view.search.choose(view.search.suggestions[0]);
  assert.deepEqual(calls.select[1], ["global", company("Kompress a.s.", "1")]);
  assert.deepEqual(view.selected, [selection("Kompress a.s.")]);
});
