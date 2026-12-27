import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";

const { moduleNavItems, modulePageProfile } = loadSource("app/moduleNav") as typeof import("../../app/moduleNav");
const tree = { shared_profile_name: "global", enabled_modules: {
  global: { module_ids: ["einvoicing", "legal_archive"] },
  rok_2027: { module_ids: ["connect_tables"] },
  rok_2028: { module_ids: [] },
} };

test("E-invoicing stays available from global and every year without exposing other shared modules", () => {
  for (const profile of ["global", "rok_2027", "rok_2028"]) {
    const pages = moduleNavItems("data", tree, profile);
    assert.ok(pages.some(page => page.to === "/einvoicing" && page.enabled));
    assert.equal(modulePageProfile("/einvoicing", tree, profile), "global");
    assert.equal(pages.some(page => page.to === "/legal-archive"), profile === "global");
    assert.equal(pages.some(page => page.to === "/connect-tables"), profile === "rok_2027");
  }
});

test("a year cannot enable E-invoicing when the shared profile has it off", () => {
  const disabled = { shared_profile_name: "shared", enabled_modules: {
    shared: { module_ids: [] }, rok_2027: { module_ids: ["einvoicing"] },
  } };
  assert.equal(modulePageProfile("/einvoicing", disabled, "rok_2027"), "shared");
  assert.ok(!moduleNavItems("data", disabled, "rok_2027").some(page => page.to === "/einvoicing"));
  const offered = moduleNavItems("data", disabled, "rok_2027", ["einvoicing"]);
  assert.equal(offered.find(page => page.to === "/einvoicing")?.enabled, false);
  assert.deepEqual(moduleNavItems("data", undefined, "rok_2027"), []);
});

test("switching from global to a year opens the received invoice review in that year", t => {
  const workspace = loadSource("workspace/store") as typeof import("../../workspace/store");
  const modules = loadSource("workspace/useModuleConfiguration") as typeof import("../../workspace/useModuleConfiguration");
  const connections = loadSource("modules/connect_tables/review/useConnections") as typeof import("../connect_tables/review/useConnections");
  const { useReviewConnections } = loadSource("modules/connect_tables/review/useSourceReviews") as typeof import("../connect_tables/review/useSourceReviews");
  const { ReviewButtons } = loadSource("modules/connect_tables/review/ReviewButtons") as typeof import("../connect_tables/review/ReviewButtons");
  let selectedProfile = "global";
  t.mock.method(workspace, "useWorkspace", (select: (state: { selectedProfile: string }) => string) => select({ selectedProfile }));
  t.mock.method(modules, "useModuleTree", () => tree);
  const connection = "Príjem tovaru";
  t.mock.method(connections, "useConnections", (profile: string) => profile === "rok_2027" ? { connections: [
    { name: connection, source: { global: true, name: "received_invoices" } },
    { name: "Local", source: { global: false, name: "received_invoices" } },
  ] } : {});
  function reviews() {
    let matches: ReturnType<typeof useReviewConnections> = [];
    renderToStaticMarkup(createElement(function Sources() {
      matches = useReviewConnections(modulePageProfile("/einvoicing", tree, selectedProfile), "received_invoices", true);
      return null;
    }));
    return matches.map(connection => ({ connection, states: new Map([["42", { kind: "waiting" as const }]]) }));
  }
  assert.deepEqual(reviews(), []);
  selectedProfile = "rok_2027";
  let route = "";
  const buttons = ReviewButtons({ reviews: reviews(), source: "42", onOpen: path => { route = path; } });
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].props.title, connection);
  assert.ok(buttons[0].props["aria-label"].includes(connection));
  assert.doesNotMatch(renderToStaticMarkup(buttons[0]), />Príjem tovaru</);
  buttons[0].props.onClick();
  const [path, query] = route.split("?");
  assert.equal(path, "/connect-tables");
  assert.equal(modulePageProfile(path, tree, selectedProfile), "rok_2027");
  assert.deepEqual(Object.fromEntries(new URLSearchParams(query)), { connection, source: "42" });
  selectedProfile = "rok_2028";
  assert.deepEqual(reviews(), []);
});
