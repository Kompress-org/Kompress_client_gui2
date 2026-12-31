import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, test, type TestContext } from "node:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { InteractionDialogRequest } from "../../shared/utils/confirmService.ts";
import type { ColumnInfo } from "../../tables/api.ts";
import type { ValueOverrideEntry } from "../lib/computedScripts.ts";
import type { FieldDefinition } from "../lib/state.ts";
import type { OverrideResetReview } from "./overrideReset.ts";

const React = createRequire(import.meta.url)("react") as typeof import("react");
const { translate: tr } = loadSource("i18n") as typeof import("../../i18n/index.ts");
const { configureDateOrder, getDateOrder } = loadSource("shared/temporal/temporal") as typeof import("../../shared/temporal/temporal.ts");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService.ts");
const { overrideResetReview, resetActionLabel, resetActionTitle } = loadSource("records/overrideReset/overrideReset") as typeof import("./overrideReset.ts");
const { confirmOverrideReset, OverrideResetValues, useOverrideReset } = loadSource("records/overrideReset/useOverrideReset") as typeof import("./useOverrideReset");

afterEach(() => registerInteractionDialogHandler(null));

const field = (dataKey: string, extra: Partial<FieldDefinition> = {}): FieldDefinition => ({
  dataKey, displayName: dataKey, originalDisplayName: dataKey, dataType: "text", isLink: false, isComputed: false, ...extra,
});
const copied = (dataKey: string, extra: Partial<FieldDefinition> = {}) =>
  field(dataKey, { linkedValue: { linkColumn: "Item", sourceColumn: dataKey, overridable: true }, ...extra });
const calculated = (dataKey: string, extra: Partial<FieldDefinition> = {}) => field(dataKey, { overridableScript: true, ...extra });

/** The review of the first field, holding `value` by hand over `entry`. */
function review(def: FieldDefinition, value: string, entry: Partial<ValueOverrideEntry>, others: Array<[FieldDefinition, string]> = []) {
  return overrideResetReview({
    fields: [def, ...others.map(([other]) => other)],
    values: [value, ...others.map(([, other]) => other)],
    valueOverrides: { [def.dataKey]: { intent: "manual", baseline: "automatic", ...entry } },
  }, 0);
}

test("a copied override returns to its saved copy and a calculated one to its latest result", () => {
  const copy = review(copied("Name"), "Mine", { expected: "Theirs" })!;
  assert.deepEqual(copy, {
    column: "Name", name: "Name", target: "copied", serverCalculated: false,
    before: { value: "Mine", text: "Mine" }, after: { value: "Theirs", text: "Theirs" },
  });
  const script = review(calculated("Total"), "9", { expected: "7", liveExpected: "8" })!;
  assert.equal(script.target, "calculated");
  assert.deepEqual(script.after, { value: "8", text: "8" });
  assert.equal(resetActionLabel(copy.target), tr("record-copied-reset"));
  assert.equal(resetActionLabel(script.target), tr("record-script-reset"));
  assert.equal(resetActionTitle(copy), tr("override-reset-copied-to", { value: "Theirs" }));
  assert.equal(resetActionTitle(script), tr("override-reset-calculated-to", { value: "8" }));
});

test("only a field holding a manual value can be reset", () => {
  assert.equal(review(copied("Name"), "Theirs", { intent: "omitted", expected: "Theirs" }), null);
  assert.equal(review(copied("Name"), "Theirs", { intent: "reset", baseline: "manual", expected: "Theirs" }), null);
  assert.equal(overrideResetReview({ fields: [copied("Name")], values: ["Theirs"] }, 0), null);
  assert.equal(overrideResetReview({ fields: [], values: [], valueOverrides: {} }, -1), null);
  assert.ok(review(copied("Name"), "Mine", { intent: "omitted", baseline: "manual", expected: "Theirs" }));
});

test("a copied field holding the value of its copy has nothing to reset", () => {
  for (const entry of [{}, { intent: "omitted", baseline: "manual" }] as const) {
    assert.equal(review(copied("Sarza"), "sarza", { ...entry, expected: "sarza" }), null);
    assert.equal(review(copied("Note"), "", { ...entry, expected: "" }), null);
    assert.equal(review(copied("Price", { dataType: "NUMERIC" }), "10.5", { ...entry, expected: "10.50" }), null);
    assert.ok(review(copied("Code"), "1.1", { ...entry, expected: "1.10" }));
    assert.ok(review(copied("Note"), "", { ...entry, expected: "sarza" }));
  }
  assert.ok(review(calculated("Total"), "7", { expected: "7", liveExpected: "7" }));
});

test("dates follow the configured order while the compared values stay canonical", () => {
  const order = getDateOrder();
  try {
    for (const [configured, before, after] of [
      ["day-month-year", "09-10-2026", "31-12-2026"], ["year-month-day", "2026-10-09", "2026-12-31"],
    ] as const) {
      configureDateOrder(configured);
      const dates = review(copied("Due", { dataType: "date" }), "2026-10-09", { expected: "2026-12-31" })!;
      assert.deepEqual(dates.before, { value: "2026-10-09", text: before });
      assert.deepEqual(dates.after, { value: "2026-12-31", text: after });
    }
  } finally { configureDateOrder(order); }
});

test("amounts are padded to their currency, never rounded, and always name it", () => {
  const price = copied("Price", { dataType: "numeric", currencyColumn: "Currency" });
  const amounts = review(price, "10.5", { expected: "12.3456" }, [[field("Currency"), "EUR"]])!;
  assert.equal(amounts.before.text, "10.50 EUR");
  assert.equal(amounts.after?.text, "12.3456 EUR");
  const fixed = copied("Price", { dataType: "numeric", columnInfo: { origin: "linked_value", fixed_currency: "JPY" } as unknown as ColumnInfo });
  assert.equal(review(fixed, "1200", { expected: "900" })!.before.text, "1200 JPY");
  // Without a chosen currency the entered number is shown as it is.
  assert.equal(review(price, "10.5", { expected: "9" }, [[field("Currency"), ""]])!.before.text, "10.5");
});

test("empty, yes or no and linked values are named instead of shown raw", () => {
  const none = tr("record-lookup-unset");
  const cleared = review(calculated("Note"), "", { expected: "", savedExpected: "" })!;
  assert.deepEqual([cleared.before.text, cleared.after?.text], [none, none]);
  assert.equal(resetActionTitle(cleared), tr("record-script-reset"));
  const flag = review(copied("Paid", { dataType: "boolean" }), "true", { expected: "false" })!;
  assert.deepEqual([flag.before.text, flag.after?.text], [tr("common-yes"), tr("common-no")]);
  const link = calculated("Buyer", { isLink: true, linkTargetTable: "customers" });
  const linked = overrideResetReview({
    fields: [link], values: ["7"], valueOverrides: { Buyer: { intent: "manual", baseline: "automatic", expected: "9" } },
  }, 0, { linkDisplay: "Kompress" })!;
  assert.deepEqual([linked.before.text, linked.after?.text], ["Kompress", "#9"]);
});

test("a result that is not known yet is announced instead of shown as empty", () => {
  // Typing over a calculation that never ran here leaves an empty expected value.
  const unknown = review(calculated("Total"), "9", { expected: "" })!;
  assert.equal(unknown.after, null);
  assert.equal(resetActionTitle(unknown), tr("record-script-reset"));
  const html = renderToStaticMarkup(React.createElement(OverrideResetValues, { review: unknown }));
  assert.ok(html.includes(tr("override-reset-unknown")));
  assert.doesNotMatch(html, /undefined|null/);
  // A calculation or the server can also really give nothing.
  assert.equal(review(calculated("Total"), "9", { expected: "", liveExpected: "" })!.after?.text, tr("record-lookup-unset"));
  assert.equal(review(calculated("Total"), "9", { expected: "", savedExpected: "" })!.after?.text, tr("record-lookup-unset"));
});

test("a value only the server calculates says that saving calculates it again", () => {
  const total = calculated("Total", { columnInfo: { origin: "script_overridable", script: { client_evaluable: false } } as unknown as ColumnInfo });
  const server = review(total, "9", { expected: "7", savedExpected: "7" })!;
  assert.equal(server.serverCalculated, true);
  const note = tr("override-reset-server-note");
  const html = (shown: OverrideResetReview) => renderToStaticMarkup(React.createElement(OverrideResetValues, { review: shown }));
  assert.ok(html(server).includes(note));
  assert.ok(!html(review(calculated("Total"), "9", { liveExpected: "7" })!).includes(note));
});

test("the dialog names the field and shows the manual value before the restored one", async () => {
  const requests: InteractionDialogRequest[] = [];
  registerInteractionDialogHandler(async (request) => { requests.push(request); return "cancel"; });
  const copy = review(copied("Price"), "15", { expected: "10" })!;
  const script = review(calculated("Total"), "15", { liveExpected: "10" })!;
  await confirmOverrideReset(() => copy, () => true);
  await confirmOverrideReset(() => script, () => true);
  assert.deepEqual(requests.map((request) => request.title), [
    tr("override-reset-copied-title", { field: "Price" }), tr("override-reset-calculated-title", { field: "Total" }),
  ]);
  assert.deepEqual(requests.map((request) => request.description), [
    tr("override-reset-copied-description"), tr("override-reset-calculated-description"),
  ]);
  for (const request of requests) {
    assert.deepEqual(request.buttons.map((button) => button.label), [tr("common-cancel"), tr("override-reset-confirm")]);
    const html = renderToStaticMarkup(request.children as ReactNode);
    const places = [tr("override-reset-before"), ">15<", tr("override-reset-after"), ">10<"].map((text) => html.indexOf(text));
    assert.ok(places.every((place) => place >= 0));
    assert.deepEqual(places, [...places].sort((a, b) => a - b));
  }
});

test("only an approval resets, and only while the same record is open", async () => {
  const shown = review(copied("Price"), "15", { expected: "10" })!;
  for (const answer of ["confirm", "cancel", null]) {
    registerInteractionDialogHandler(async () => answer);
    assert.equal(await confirmOverrideReset(() => shown, () => true), answer === "confirm");
  }
  let current = true;
  registerInteractionDialogHandler(async () => { current = false; return "confirm"; });
  assert.equal(await confirmOverrideReset(() => shown, () => current), false);
  registerInteractionDialogHandler(async () => assert.fail("nothing to reset"));
  assert.equal(await confirmOverrideReset(() => null, () => true), false);
});

test("a value that changed behind the dialog is asked about again", async () => {
  const first = review(calculated("Total"), "15", { liveExpected: "10" })!;
  const later = review(calculated("Total"), "15", { liveExpected: "11" })!;
  const ask = async (atFirst: OverrideResetReview, afterwards: OverrideResetReview | null) => {
    let prompts = 0;
    let latest: OverrideResetReview | null = atFirst;
    registerInteractionDialogHandler(async () => { prompts++; latest = afterwards; return "confirm"; });
    return [await confirmOverrideReset(() => latest, () => true), prompts];
  };
  assert.deepEqual(await ask(first, later), [true, 2]);
  assert.deepEqual(await ask(first, null), [false, 1]);
  // The dialog announced that the value would be calculated, so its arrival needs no second question.
  assert.deepEqual(await ask(review(calculated("Total"), "15", { expected: "" })!, later), [true, 1]);
});

// Retain refs and commit layout effects across server renders of the real hook, as in useDraftAction.test.ts.
function editor(t: TestContext) {
  const refs: { current: unknown }[] = [];
  let index = 0;
  let unmount: (() => void) | undefined;
  t.mock.method(React, "useRef", (value: unknown) => refs[index++] ??= { current: value });
  t.mock.method(React, "useLayoutEffect", (commit: () => () => void) => {
    unmount?.();
    unmount = commit();
  });
  const render = (record: string) => {
    index = 0;
    let request!: ReturnType<typeof useOverrideReset>;
    function Editor() {
      request = useOverrideReset([record]);
      return null;
    }
    renderToStaticMarkup(React.createElement(Editor));
    return request;
  };
  return { render, close: () => unmount?.() };
}

test("switching or closing the record while the dialog is open changes nothing", async (t) => {
  const shown = review(copied("Price"), "15", { expected: "10" })!;
  const form = editor(t);
  let resets = 0;
  const start = (request: ReturnType<typeof useOverrideReset>) => request(() => shown, () => { resets++; });

  let request = form.render("first");
  registerInteractionDialogHandler(async () => { request = form.render("second"); return "confirm"; });
  assert.equal(await start(request), false);
  registerInteractionDialogHandler(async () => { form.close(); return "confirm"; });
  assert.equal(await start(request), false);
  assert.equal(resets, 0);

  request = form.render("third");
  registerInteractionDialogHandler(async () => "cancel");
  assert.equal(await start(request), false);
  assert.equal(resets, 0);
  registerInteractionDialogHandler(async () => "confirm");
  assert.equal(await start(request), true);
  assert.equal(resets, 1);
});
