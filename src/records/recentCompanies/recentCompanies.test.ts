import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { recentCompanies, visitedCompanyIds } = loadSource("records/recentCompanies/recentCompanies") as typeof import("./recentCompanies");
const { CompanyDirectory, CompanySource } = loadSource("records/lib/companies") as typeof import("../lib/companies");
const { recordsApi } = loadSource("records/api") as typeof import("../api");

type Row = Record<string, string>;
const row = (name: string, source: number, source_id = ""): Row => ({ name, source: String(source), source_id, country_code: "SK", status: "1" });
let newest: [string, Row][] = [];
let older: Record<string, Row> = {};

beforeEach(() => {
  newest = [["12", row("Newest", CompanySource.SlovakRpo, "405239")], ["11", row("By hand", CompanySource.Manual)], ["10", row("Czech", CompanySource.CzechAres, "00000001")]];
  older = {};
  recordsApi.search = async (profile, table, text) => {
    assert.deepEqual([profile, table, text], ["global", "company_directory", ""]);
    return { hits: newest.map(([id, data]) => ({ id, content_json: JSON.stringify(data) })) };
  };
  recordsApi.getRecord = async (_profile, _table, id) => {
    if (!older[id]) throw new Error("not found");
    return { data: older[id] };
  };
});

const names = async (visited: string[], directory?: 1 | 2 | 3 | 4) =>
  (await recentCompanies("global", directory, visited)).map((company) => company.details.name);

test("offers the last visited companies first and then the last created ones", async () => {
  assert.deepEqual(await names([]), ["Newest", "By hand", "Czech"]);
  older["3"] = row("Opened long ago", CompanySource.Manual);
  assert.deepEqual(await names(["10", "3", "7"]), ["Czech", "Opened long ago", "Newest", "By hand"]);
});

test("offers only companies of the chosen register", async () => {
  assert.deepEqual(await names(["10"], CompanyDirectory.Manual), ["By hand"]);
  assert.deepEqual(await names(["11"], CompanyDirectory.Sk), ["Newest"]);
  assert.deepEqual(await names([], CompanyDirectory.International), []);
});

test("names each company as its register does, and a manual one by its row", async () => {
  const [registered, manual] = await recentCompanies("global", undefined, []);
  assert.deepEqual(registered.key, { source: CompanySource.SlovakRpo, id: "405239" });
  assert.equal(registered.details.status, 1);
  assert.equal(registered.details.terminated_on, "");
  assert.deepEqual(manual.key, { source: CompanySource.Manual, id: "11" });
});

test("keeps the list short", async () => {
  newest = Array.from({ length: 20 }, (_, index) => [String(40 - index), row(`Company ${index}`, CompanySource.Manual)]);
  assert.equal((await names([])).length, 8);
});

test("counts visits to a shared company from the open year, but not from another one", () => {
  const visit = (profile: string, id: string, table = "company_directory") => ({ profile, table, id });
  const records = [visit("rok_2026", "5"), visit("global", "4"), visit("rok_2025", "3"), visit("rok_2026", "2", "adresar"), visit("global", "5")];
  assert.deepEqual(visitedCompanyIds(records, "global", "rok_2026"), ["5", "4"]);
  assert.deepEqual(visitedCompanyIds(records, "rok_2025", "rok_2026"), ["3"]);
});

test("leaves out a company whose register is not known", async () => {
  const { source, ...renamed } = row("Renamed column", CompanySource.SlovakRpo, "405239");
  newest = [["3", { ...renamed, Register: source }], ["2", row("Without a number", CompanySource.CzechAres)], ["1", row("By hand", CompanySource.Manual)]];
  assert.deepEqual(await names([]), ["By hand"]);
});
