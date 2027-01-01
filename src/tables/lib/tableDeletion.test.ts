import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { TableDeletionPlan, TableDeletionReview } from "../api.ts";
import { deleteReviewedTable } from "./tableDeletion.ts";

const { TableDeletionEffects } = loadSource("tables/components/TableDeletionEffects") as typeof import("../components/TableDeletionEffects");
const { getLanguage, initializeLanguage } = loadSource("i18n") as typeof import("../../i18n/index.ts");

const reviewed: TableDeletionPlan = {
  tableId: "9007199254740993", reviewToken: "reviewed", blockers: [], deletesProfile: false, versionPolicyCount: 0,
  removals: [{ kind: "script", column: "Total", description: "" }],
};
const unexpected = async (): Promise<never> => assert.fail("Nothing is read again after a deletion");

test("the deletion carries the table and the review that were confirmed", async () => {
  const sent: unknown[] = [];
  const outcome = await deleteReviewedTable("y2026", "Orders", reviewed, {
    deleteTable: async (...args) => { sent.push(args); return { success: true, message: "" }; },
    getTableDeletionPlan: unexpected,
  });
  assert.deepEqual(outcome, { kind: "deleted" });
  // Neighbouring IDs are one number in JavaScript, so this one must still be text.
  assert.deepEqual(sent, [["y2026", "Orders", { tableId: "9007199254740993", reviewToken: "reviewed" }]]);
});

test("a changed script or a table recreated under the same name asks for another review", async () => {
  const stale = JSON.stringify({ kind: "grpc", code: 10, reason: null, message: "changed" });
  for (const next of [
    { ...reviewed, reviewToken: "with the new script", removals: [...reviewed.removals, { kind: "script" as const, column: "Tax", description: "" }] },
    { ...reviewed, tableId: "9007199254740994", reviewToken: "another table" },
    { ...reviewed, reviewToken: "now the last table", deletesProfile: true },
    { ...reviewed, reviewToken: "with a version rule", versionPolicyCount: 1 },
  ]) {
    const reviews: TableDeletionReview[] = [];
    const outcome = await deleteReviewedTable("y2026", "Orders", reviewed, {
      deleteTable: async (_profile, _table, review) => { reviews.push(review); throw stale; },
      getTableDeletionPlan: async () => next,
    });
    assert.deepEqual(outcome, { kind: "refused", error: stale, plan: next });
    // The new plan is shown. It is never confirmed on the person's behalf.
    assert.deepEqual(reviews, [{ tableId: reviewed.tableId, reviewToken: reviewed.reviewToken }]);
  }
});

test("the refusal stays visible when the next plan cannot be read", async () => {
  const gone = new Error("table not found");
  const outcome = await deleteReviewedTable("y2026", "Orders", reviewed, {
    deleteTable: async () => ({ success: false, message: "refused" }),
    getTableDeletionPlan: async () => { throw gone; },
  });
  assert.deepEqual(outcome, { kind: "refused", error: "refused", plan: null, planError: gone });
});

test("the person sees in every language that the profile and version rules go with the table", () => {
  const text = (plan: TableDeletionPlan) => renderToStaticMarkup(createElement(TableDeletionEffects, { profile: "y2026", table: "Orders", plan }))
    .replace(/<[^>]*>/g, " ");
  const shown = {
    en: ["The whole profile will be deleted", "2 rules for named versions"],
    sk: ["Spolu s ňou sa vymaže celý profil", "2 pravidlá pre pomenované verzie"],
    cs: ["Spolu s ní se smaže celý profil", "2 pravidla pro pojmenované verze"],
    hu: ["a teljes profil is törlődik", "2 szabály az elnevezett verziókhoz"],
  } as const;
  const language = getLanguage();
  const document = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: {} } });
  try {
    for (const [locale, [profile, rules]] of Object.entries(shown)) {
      initializeLanguage(locale);
      const everything = text({ ...reviewed, deletesProfile: true, versionPolicyCount: 2 });
      assert.ok(everything.includes(profile) && everything.includes("y2026"), `${locale}: ${everything}`);
      assert.ok(everything.includes(rules) && everything.includes("Total"), `${locale}: ${everything}`);
      const scripts = text(reviewed);
      assert.ok(scripts.includes("Total") && !scripts.includes("y2026"), `${locale}: ${scripts}`);
      assert.ok(!scripts.includes(rules.slice(2)), `${locale}: ${scripts}`);
      assert.equal(text({ ...reviewed, removals: [] }), "");
    }
  } finally {
    initializeLanguage(language);
    if (document) Object.defineProperty(globalThis, "document", document);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
