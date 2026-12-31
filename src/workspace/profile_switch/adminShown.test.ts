import assert from "node:assert/strict";
import test from "node:test";
import { breadcrumbTarget, selectsShownTable } from "./adminShown.ts";

test("Admin selects only a table of the selected profile or a shared one", () => {
  assert.equal(selectsShownTable("2026", "2026"), true);
  assert.equal(selectsShownTable("global", "2026"), true);
  assert.equal(selectsShownTable("2025", "2026"), false, "a linked table or a new profile");
  assert.equal(selectsShownTable("2025", "global"), false);
  assert.equal(selectsShownTable("2025", ""), false, "the first profile stands in for none");
  assert.equal(selectsShownTable("global", ""), false);
});

test("the breadcrumbs name what Admin shows, and elsewhere the selected table", () => {
  const selection = { selectedProfile: "2026", selectedProfileForTable: "2026", selectedTable: "Orders" };
  const at = (pathname: string, search = "") => breadcrumbTarget({ pathname, search }, selection);
  assert.deepEqual(at("/admin", "?profile=2025&table=Bills"), { profile: "2025", table: "Bills", browsing: true });
  assert.deepEqual(at("/admin", "?profile=2025"), { profile: "2025", table: "", browsing: true });
  assert.deepEqual(at("/admin", "?profile=2026"), { profile: "2026", table: "Orders", browsing: false });
  assert.deepEqual(at("/admin"), { profile: "2026", table: "Orders", browsing: false });
  assert.deepEqual(at("/logic", "?profile=2025&table=Bills"), { profile: "2026", table: "Orders", browsing: false });
});
