import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";

// `state.ts` imports the i18n directory, which only the Vite-style loader resolves.
const { createEmptyFormState, pendingLinkHydrations, resetToEmpty, setFieldValue } = loadSource("records/lib/state") as typeof import("./state.ts");
const {
  acceptLinkRevisionData, applyHydratedLinkResponse, applyLinkedSourceLinks, applyLinkedSourceValues, hydrateSavedLinks,
  mergeHydratedLinks, newerLinkedValues, recordLookupsSuspended, recordResolvedLinks, recordReviewToken,
} = loadSource("records/lib/linkVersions") as typeof import("./linkVersions.ts");

function form(): FormStateShape {
  const accepted = { source_revision: "1", data: { name: "Old name", "address.v2": "Old address" }, row_display_values: ["Old name"] };
  return {
    fields: [
      { dataKey: "primary.link", isLink: true, linkMode: 1, linkDisplayColumns: ["name"] },
      { dataKey: "secondary.link", isLink: true, linkMode: 1, linkDisplayColumns: ["name"] },
      { dataKey: "primary_address", linkedValue: { linkColumn: "primary.link", sourceColumn: "address.v2" } },
      { dataKey: "secondary_address", linkedValue: { linkColumn: "secondary.link", sourceColumn: "address.v2" } },
    ],
    values: ["42", "42", "Old address", "Old address"],
    linkDisplayMap: {},
    resolvedLinks: {
      "primary.link": {
        id: "42", status: "SUPERSEDED",
        effective: accepted, accepted,
        available_update: { source_revision: "3", data: { name: "New name2", "address.v2": "New address2" }, row_display_values: ["New name2"] },
      },
    },
  } as unknown as FormStateShape;
}

test("company update offers are reserved for company review", () => {
  const state = form();
  state.fields[0].linkTargetTable = "company_directory";
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], "Old name");
  assert.deepEqual(newerLinkedValues(state), []);
});

test("only a manual calculated link can explicitly accept changes", () => {
  const state = form();
  state.fields[0].overridableScript = true;
  state.valueOverrides = { "primary.link": { intent: "omitted", baseline: "automatic" } };
  assert.deepEqual(newerLinkedValues(state), []);
  state.valueOverrides["primary.link"] = { intent: "omitted", baseline: "manual" };
  assert.equal(newerLinkedValues(state).length, 1);
  state.valueOverrides["primary.link"].intent = "reset";
  assert.deepEqual(newerLinkedValues(state), []);
});

test("a copied FK cannot accept changes independently of its owning link", () => {
  const state = form();
  state.fields[0].linkedValue = { linkColumn: "owner", sourceColumn: "customer" };
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], "Old name");
  assert.deepEqual(newerLinkedValues(state), []);
});

test("saved links hydrate from their accepted source and expose the latest separately", () => {
  const state = form();
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], "Old name");
  assert.equal(state.values[2], "Old address");
  assert.deepEqual(newerLinkedValues(state), [{
    notify: true, linkColumn: "primary.link", id: "42", revision: "3",
    values: [
      { column: "name", saved: "Old name", latest: "New name2" },
      { column: "address.v2", saved: "Old address", latest: "New address2" },
    ],
  }]);
});

test("selecting a different FK row updates only that link's projected fields", () => {
  const state = form();
  state.values[0] = "43";
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], undefined);
  assert.deepEqual(newerLinkedValues(state), []);
  applyLinkedSourceValues(state, "primary.link", { "address.v2": "Other address" });
  assert.deepEqual(state.values.slice(2), ["Other address", "Old address"]);
});

test("restricted and unavailable links never fall back to latest-row hydration", () => {
  const state = form();
  state.resolvedLinks!["primary.link"] = { id: "42", status: "UNAVAILABLE" };
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], "42");
  assert.equal(state.values[2], "Old address");
  assert.deepEqual(newerLinkedValues(state), []);
  state.resolvedLinks!["primary.link"] = {
    id: "42", status: "RESTRICTED",
    effective: { source_revision: "1", data: { name: "Visible name" }, row_display_values: ["Visible name"] },
  };
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], "Visible name");
  assert.equal(state.values[2], "Old address");
});

test("manual version review follows the displayed row and ignores data columns named like the token", () => {
  assert.equal(recordReviewToken({ row: { version_review_token: "live-15" } }), "live-15");
  assert.equal(recordReviewToken({ version_review_token: "live-20" }), "live-20");
  assert.equal(recordReviewToken({ data: { version_review_token: "forged" } }), undefined);
  assert.equal(recordReviewToken({ row: {}, version_review_token: "other-row" }), undefined);
  const state = createEmptyFormState("sales", "Invoices", []);
  state.versionReviewToken = "live-15";
  resetToEmpty(state);
  assert.equal(state.versionReviewToken, undefined);
});

test("navigation reads resolve nested responses and clear missing link metadata", () => {
  const state = form();
  assert.equal(recordResolvedLinks({ row: { resolved_links: state.resolvedLinks } }), state.resolvedLinks);
  assert.equal(recordResolvedLinks({ resolved_links: state.resolvedLinks }), state.resolvedLinks);
  assert.deepEqual(recordResolvedLinks({ data: { id: "99" } }), {});
  assert.equal(recordLookupsSuspended({ row: { lookups_suspended: true } }), true);
  assert.equal(recordLookupsSuspended({ lookups_suspended: true }), true);
  assert.equal(recordLookupsSuspended({ data: { lookups_suspended: true } }), false);
  assert.equal(recordLookupsSuspended({ row: { lookups_suspended: false } }), false);
});

test("suspension protects the saved label, projections and empty values while COPIED links remain editable", () => {
  const field = (dataKey: string, extra: Partial<FieldDefinition> = {}): FieldDefinition => ({
    dataKey, displayName: dataKey, originalDisplayName: dataKey, dataType: "text", isLink: false, isComputed: false, ...extra,
  });
  const state = createEmptyFormState("billing", "invoices", [
    field("Customer", { isLink: true, linkMode: 0, linkTargetTable: "customers" }),
    field("City", { linkedValue: { linkColumn: "Customer", sourceColumn: "city", mode: 0 }, isComputed: true }),
    field("Street", { linkedValue: { linkColumn: "Customer", sourceColumn: "street", mode: 0 }, isComputed: true }),
    field("Product", { isLink: true, linkMode: 1, linkTargetTable: "products" }),
    field("Price", { linkedValue: { linkColumn: "Product", sourceColumn: "price", mode: 1 }, isComputed: true }),
    field("Note"),
    field("Directory", { companySource: { linkColumn: "Customer", options: [] } }),
    field("BillingCity", { linkedValue: { linkColumn: "Customer", sourceColumn: "city", mode: 1 }, isComputed: true }),
  ]);
  state.id = "9";
  state.lookupsSuspended = true;
  state.values = ["42", "Bratislava", "", "7", "150", "", "customers", "Vienna"];
  state.baselineValues = [...state.values];
  const live = { data: { city: "Prague", street: "Main" }, row_display_values: ["Changed name"] };
  assert.equal(applyHydratedLinkResponse(state, 0, "42", live), false);
  assert.deepEqual(pendingLinkHydrations(state), []);
  assert.equal(applyHydratedLinkResponse(state, 3, "7", { data: { price: "200" } }), false);
  state.resolvedLinks = { Customer: {
    id: "42", status: 0, saved: { revision: "2", data: live.data, row_display_values: ["Saved name"] },
  } };
  hydrateSavedLinks(state);
  setFieldValue(state, 0, "43", true);
  setFieldValue(state, 6, "suppliers", true);
  setFieldValue(state, 3, "8", true);
  setFieldValue(state, 5, "Edited", true);
  assert.deepEqual(pendingLinkHydrations(state).map(({ fieldIndex }) => fieldIndex), [3]);
  assert.equal(applyHydratedLinkResponse(state, 3, "8", { data: { price: "200" } }), true);
  assert.equal(state.linkDisplayMap[0], "Saved name");
  assert.deepEqual(state.values, ["42", "Bratislava", "", "8", "200", "Edited", "customers", "Vienna"]);
  state.lookupsSuspended = false;
  hydrateSavedLinks(state);
  assert.equal(state.values[1], "Prague");
  assert.equal(state.values[7], "Vienna");
  state.lookupsSuspended = true;
  resetToEmpty(state);
  assert.equal(state.lookupsSuspended, false);
  setFieldValue(state, 0, "43", true);
  assert.equal(state.values[0], "43");
});

test("acceptance sends one FK selection and preserves 64-bit identities as strings", () => {
  assert.deepEqual(acceptLinkRevisionData("primary.link", "9223372036854775807", "3"), {
    "primary.link": { id: "9223372036854775807", revision: "3" },
  });
});

test("LOOKUP links without an accepted baseline never offer refresh", () => {
  const state = form();
  state.fields[0].linkMode = 0;
  const link = state.resolvedLinks!["primary.link"];
  link.accepted = null;
  link.effective = { source_revision: "8", data: { name: "Current name", "address.v2": "Current address" }, row_display_values: ["Current name"] };
  link.status = 0;
  link.available_update = null;
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], "Current name");
  assert.equal(state.values[2], "Current address");
  assert.deepEqual(newerLinkedValues(state), []);
  link.status = 1;
  link.available_update = link.effective;
  assert.deepEqual(newerLinkedValues(state), []);
});

test("LOOKUP displays live values and compares the accepted baseline until refreshed", () => {
  const state = form();
  state.fields[0].linkMode = 0;
  const link = state.resolvedLinks!["primary.link"];
  link.accepted = link.effective;
  link.effective = link.available_update;
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], "New name2");
  assert.equal(state.values[2], "New address2");
  assert.deepEqual(newerLinkedValues(state)[0].values, [
    { column: "name", saved: "Old name", latest: "New name2" },
    { column: "address.v2", saved: "Old address", latest: "New address2" },
  ]);
  state.lookupsSuspended = true;
  assert.deepEqual(newerLinkedValues(state), []);
  state.lookupsSuspended = false;
  link.accepted = link.effective;
  link.available_update = null;
  link.status = 0;
  assert.deepEqual(newerLinkedValues(state), []);
});

test("invoice versions advance only LOOKUP and leave COPIED available for a manual bump", () => {
  const { recordSaveInputs } = loadSource("records/lib/computedScripts") as typeof import("./computedScripts.ts");
  const state = form();
  state.id = "5";
  state.fields[1].linkMode = 0;
  state.fields[0].linkDisplayColumns = state.fields[1].linkDisplayColumns = ["price"];
  state.fields[2].linkedValue!.sourceColumn = state.fields[3].linkedValue!.sourceColumn = "price";
  state.fields.push({ dataKey: "note" } as FieldDefinition);
  state.values = ["42", "42", "10.00", "10.00", "edited"];
  state.baselineValues = ["42", "42", "10.00", "10.00", ""];
  const price = (amount: string, revision: string) => ({
    data: { price: amount }, source_revision: revision, row_display_values: [amount],
  });
  const first = price("10.00", "1"), latest = price("15.00", "2");
  const copied = state.resolvedLinks!["primary.link"] = { id: "42", effective: first, accepted: first, available_update: latest, status: 1 };
  const lookup = state.resolvedLinks!["secondary.link"] = { ...copied, effective: latest };
  hydrateSavedLinks(state);
  assert.deepEqual(state.values.slice(2, 4), ["10.00", "15.00"]);
  assert.deepEqual(recordSaveInputs(state, state.baselineValues, (i) => i === 2 || i === 3), { note: "edited" });
  assert.deepEqual(newerLinkedValues(state).map((link) => link.values[0].saved), ["10.00", "10.00"]);
  lookup.accepted = latest;
  lookup.status = 0;
  assert.deepEqual(newerLinkedValues(state).map(link => link.linkColumn), ["primary.link"]);
  const [link] = newerLinkedValues(state);
  assert.deepEqual(acceptLinkRevisionData(link.linkColumn, link.id, link.revision),
    { "primary.link": { id: "42", revision: "2" } });
  copied.accepted = copied.effective = latest;
  lookup.status = 1;
  copied.available_update = lookup.available_update = lookup.effective = price("20.00", "3");
  hydrateSavedLinks(state);
  assert.deepEqual(state.values.slice(2, 4), ["15.00", "20.00"]);
  assert.deepEqual(newerLinkedValues(state).map((link) => link.values[0].saved), ["15.00", "15.00"]);
  lookup.accepted = lookup.effective;
  lookup.status = 0;
  assert.deepEqual(newerLinkedValues(state).map(link => link.linkColumn), ["primary.link"]);
  assert.equal(lookup.accepted.data.price, "20.00");
  assert.equal(copied.accepted.data.price, "15.00");
});

test("ledger movements and derived totals can be reviewed without a stale link notice", () => {
  const state = form();
  const link = state.resolvedLinks!["primary.link"];
  link.status = "CURRENT";
  link.accepted!.data = { name: "Card", stock: "10", total: "20.00", row_revision: "1" };
  link.available_update = {
    source_revision: "9007199254740995", data: { name: "Card", stock: "9", total: "18.00", row_revision: "9007199254740995" },
    row_display_values: ["Card"], changed_fields: [],
  };
  assert.deepEqual(newerLinkedValues(state), []);
  const [review] = newerLinkedValues(state, "review");
  assert.equal(review.notify, false);
  assert.equal(review.revision, link.available_update.source_revision);
  assert.deepEqual(review.values.slice(1), [
    { column: "stock", saved: "10", latest: "9" },
    { column: "total", saved: "20.00", latest: "18.00" },
  ]);
  link.status = "RESTRICTED";
  assert.deepEqual(newerLinkedValues(state, "review"), []);
});

test("COPIED refresh follows the server status", () => {
  const state = form();
  state.resolvedLinks!["primary.link"].status = 0;
  assert.deepEqual(newerLinkedValues(state), []);
  state.resolvedLinks!["primary.link"].status = 1;
  assert.equal(newerLinkedValues(state).length, 1);
});

test("a source is no longer announced once every copied field accepted it on its own", () => {
  const state = form();
  const link = state.resolvedLinks!["primary.link"];
  link.accepted!.data = { name: "Card", price: "12.00", batch: "B1" };
  link.available_update = { source_revision: "3", data: { name: "Card", price: "15.00", batch: "B2" }, row_display_values: ["Card"], changed_fields: ["batch", "price"] };
  state.fields = [state.fields[0], ...["Cena", "Sarza"].map((dataKey) => ({
    dataKey, linkedValue: { linkColumn: "primary.link", sourceColumn: dataKey === "Cena" ? "price" : "batch", mode: 1, overridable: true },
  } as unknown as FieldDefinition))];
  state.values = ["42", "12.00", "B1"];
  state.baselineValues = [...state.values];
  assert.equal(newerLinkedValues(state).length, 1);
  // The price was kept as manual, so its copy underneath is the latest one.
  state.valueOverrides = { Cena: { intent: "omitted", baseline: "manual", expected: "15.00", savedExpected: "15.00" } };
  assert.equal(newerLinkedValues(state).length, 1);
  state.values[2] = state.baselineValues[2] = "B2";
  assert.deepEqual(newerLinkedValues(state), []);
  assert.equal(newerLinkedValues(state, "review")[0].notify, false);
  link.available_update.changed_fields!.push("weight");
  assert.equal(newerLinkedValues(state).length, 1);
});

test("a linked value that is itself a link shows the row display value its source link resolves to", () => {
  const state = {
    fields: [
      { dataKey: "order", isLink: true, linkMode: 0, linkDisplayColumns: ["number"] },
      { dataKey: "customer", isLink: true, linkMode: 0, linkDisplayColumns: ["name"], linkedValue: { linkColumn: "order", sourceColumn: "customer" } },
    ],
    values: ["7", ""],
    linkDisplayMap: {},
    resolvedLinks: {},
  } as unknown as FormStateShape;
  const order = { data: { number: "Z-1", customer: "1" }, resolved_links: {
    customer: { id: "1", status: 0, effective: { source_revision: "0", data: { name: "ccoop" }, row_display_values: ["ccoop"] } },
  } };
  applyLinkedSourceValues(state, "order", order.data);
  applyLinkedSourceLinks(state, "order", recordResolvedLinks(order));
  assert.equal(state.values[1], "1");
  assert.equal(state.linkDisplayMap[1], "ccoop");
});

test("chained linked values populate downstream fields and clear transitively on link change", () => {
  const fields: FieldDefinition[] = [
    { originalDisplayName: "Karta", displayName: "Karta", dataKey: "Karta", dataType: "bigint", isLink: true, linkTargetTable: "Skladova_karta", linkDisplayColumns: ["C.Karty"], isComputed: false },
    { originalDisplayName: "C.Tovaru", displayName: "C.Tovaru", dataKey: "C.Tovaru", dataType: "bigint", isLink: true, linkTargetTable: "Sk_Osnova", linkDisplayColumns: ["C.Tovaru"], linkedValue: { linkColumn: "Karta", sourceColumn: "C.Tovaru" }, isComputed: true },
    { originalDisplayName: "Tovar", displayName: "Tovar", dataKey: "Tovar", dataType: "text", isLink: false, linkedValue: { linkColumn: "C.Tovaru", sourceColumn: "Tovar" }, isComputed: true },
  ];
  const state = createEmptyFormState("rok_2017", "Prijem", fields);
  setFieldValue(state, 0, "12", true);
  const kartaResponse = {
    data: { "C.Karty": "K-12", "C.Tovaru": "5" },
    row_display_values: ["K-12"],
    resolved_links: {
      "C.Tovaru": {
        id: "5",
        status: 0,
        effective: { source_revision: "1", data: { "C.Tovaru": "101", Tovar: "Skrutka M8" }, row_display_values: ["101"] },
      },
    },
  };
  assert.equal(applyHydratedLinkResponse(state, 0, "12", kartaResponse), true);
  assert.equal(state.linkDisplayMap[0], "K-12");
  assert.equal(state.values[1], "5");
  assert.equal(state.linkDisplayMap[1], "101");
  assert.equal(state.values[2], "Skrutka M8");

  // Changing Karta clears C.Tovaru, its link display, and downstream Tovar.
  setFieldValue(state, 0, "13", true);
  assert.equal(state.values[1], "");
  assert.equal(state.linkDisplayMap[1], undefined);
  assert.equal(state.values[2], "");
});

test("async link hydration merges into newer form state after concurrent edits without dropping Tovar", () => {
  const fields: FieldDefinition[] = [
    { originalDisplayName: "Pocet_MJ", displayName: "Pocet_MJ", dataKey: "Pocet_MJ", dataType: "numeric", isLink: false, isComputed: false },
    { originalDisplayName: "C.Tovaru", displayName: "C.Tovaru", dataKey: "C.Tovaru", dataType: "bigint", isLink: true, linkTargetTable: "Sk_Osnova", linkDisplayColumns: ["C.Tovaru"], isComputed: false },
    { originalDisplayName: "Tovar", displayName: "Tovar", dataKey: "Tovar", dataType: "text", isLink: false, linkedValue: { linkColumn: "C.Tovaru", sourceColumn: "Tovar" }, isComputed: true },
  ];
  const atPick = createEmptyFormState("rok_2017", "Prijem", fields);
  setFieldValue(atPick, 1, "5", true);

  // Simulate another edit (or computed script update) producing a new FormStateShape before getRecord returns.
  const latest: FormStateShape = { ...atPick, values: [...atPick.values], linkDisplayMap: { ...atPick.linkDisplayMap } };
  setFieldValue(latest, 0, "10", true);

  const merged = mergeHydratedLinks(latest, atPick, [{
    link: { fieldIndex: 1, tableName: "Sk_Osnova", id: "5" },
    response: { data: { "C.Tovaru": "101", Tovar: "Skrutka M8" }, row_display_values: ["101"] },
  }]);
  assert.ok(merged);
  assert.equal(merged.values[0], "10", "concurrent user edit is preserved");
  assert.equal(merged.values[1], "5");
  assert.equal(merged.linkDisplayMap[1], "101");
  assert.equal(merged.values[2], "Skrutka M8", "projected Tovar is filled before save");

  // If the user switched C.Tovaru to a different id meanwhile, stale hydration is ignored.
  const changedLink: FormStateShape = { ...latest, values: [...latest.values], linkDisplayMap: { ...latest.linkDisplayMap } };
  setFieldValue(changedLink, 1, "9", true);
  const unchanged = mergeHydratedLinks(changedLink, atPick, [{
    link: { fieldIndex: 1, tableName: "Sk_Osnova", id: "5" },
    response: { data: { "C.Tovaru": "101", Tovar: "Skrutka M8" }, row_display_values: ["101"] },
  }]);
  assert.equal(unchanged, changedLink);
  assert.equal(unchanged?.values[2], "");
});

test("hydrated link rows are kept for the Data Menu, chained links included, and dropped when their link changes", () => {
  const fields: FieldDefinition[] = [
    { originalDisplayName: "Karta", displayName: "Karta", dataKey: "Karta", dataType: "bigint", isLink: true, linkTargetTable: "Skladova_karta", linkDisplayColumns: ["C.Karty"], isComputed: false },
    { originalDisplayName: "C.Tovaru", displayName: "C.Tovaru", dataKey: "C.Tovaru", dataType: "bigint", isLink: true, linkTargetTable: "Sk_Osnova", linkDisplayColumns: ["C.Tovaru"], linkedValue: { linkColumn: "Karta", sourceColumn: "C.Tovaru" }, isComputed: true },
    { originalDisplayName: "Sklad", displayName: "Sklad", dataKey: "Sklad", dataType: "bigint", isLink: true, linkTargetTable: "Sklady", linkDisplayColumns: ["Nazov"], isComputed: false },
  ];
  const state = createEmptyFormState("rok_2017", "Prijem", fields);
  setFieldValue(state, 0, "12", true);
  setFieldValue(state, 2, "3", true);
  assert.equal(applyHydratedLinkResponse(state, 0, "12", {
    data: { "C.Karty": "K-12", "C.Tovaru": "5", Pocet_MJ: 4, Poznamka: null },
    row_display_values: ["K-12"],
    resolved_links: {
      "C.Tovaru": { id: "5", status: 0, effective: { source_revision: "1", data: { Tovar: "Skrutka M8" }, row_display_values: ["101"] } },
    },
  }), true);
  assert.equal(applyHydratedLinkResponse(state, 2, "3", { data: { Nazov: "Hlavny" } }), true);
  assert.deepEqual(state.hydratedLinkData, {
    Karta: { id: "12", data: { "C.Karty": "K-12", "C.Tovaru": "5", Pocet_MJ: "4", Poznamka: "" } },
    "C.Tovaru": { id: "5", data: { Tovar: "Skrutka M8" } },
    Sklad: { id: "3", data: { Nazov: "Hlavny" } },
  });

  // Earlier states keep their rows: clearing copies the map rather than editing it.
  const before = state.hydratedLinkData;
  setFieldValue(state, 0, "13", true);
  assert.notEqual(state.hydratedLinkData, before);
  assert.deepEqual(Object.keys(before!), ["Karta", "C.Tovaru", "Sklad"]);
  assert.deepEqual(state.hydratedLinkData, { Sklad: { id: "3", data: { Nazov: "Hlavny" } } }, "the link and the link it fills are cleared, others stay");

  resetToEmpty(state);
  assert.deepEqual(state.hydratedLinkData, {});
});

test("async hydration merges hydrated link rows into the newer state and leaves an unchanged state alone", () => {
  const fields: FieldDefinition[] = [
    { originalDisplayName: "Sklad", displayName: "Sklad", dataKey: "Sklad", dataType: "bigint", isLink: true, linkTargetTable: "Sklady", linkDisplayColumns: ["Nazov"], isComputed: false },
    { originalDisplayName: "C.Karty", displayName: "C.Karty", dataKey: "C.Karty", dataType: "bigint", isLink: true, linkTargetTable: "Skladova_karta", linkDisplayColumns: ["Nazov"], isComputed: false },
  ];
  const atPick = createEmptyFormState("sklad", "Tovar", fields);
  setFieldValue(atPick, 0, "3", true);
  applyHydratedLinkResponse(atPick, 0, "3", { data: { Nazov: "Hlavny" } });
  setFieldValue(atPick, 1, "12", true);
  const latest: FormStateShape = { ...atPick, values: [...atPick.values], linkDisplayMap: { ...atPick.linkDisplayMap } };

  const fetched = [{
    link: { fieldIndex: 1, tableName: "Skladova_karta", id: "12" },
    response: { data: { Nazov: "Karta", Datum: "2026-09-18", Pocet_MJ: "5" }, row_display_values: ["Karta"] },
  }];
  const merged = mergeHydratedLinks(latest, atPick, fetched);
  assert.ok(merged && merged !== latest);
  assert.deepEqual(merged.hydratedLinkData, {
    Sklad: { id: "3", data: { Nazov: "Hlavny" } },
    "C.Karty": { id: "12", data: { Nazov: "Karta", Datum: "2026-09-18", Pocet_MJ: "5" } },
  });
  assert.equal(latest.hydratedLinkData?.["C.Karty"], undefined, "the previous state is not edited");

  // Applying the same result again changes nothing, so the state object is kept.
  assert.equal(mergeHydratedLinks(merged, atPick, fetched), merged);
});

test("an independently refreshed copy survives parent link hydration and is compared against its own source value", () => {
  const state = form();
  state.id = "8";
  state.fields[2].linkedValue!.mode = 1;
  state.values[2] = "Interim address";
  state.baselineValues = [...state.values];
  hydrateSavedLinks(state);
  assert.equal(state.values[2], "Interim address");
  state.fields[3].linkedValue = { ...state.fields[2].linkedValue! };
  assert.deepEqual(newerLinkedValues(state)[0].values.slice(1), [
    { column: "primary_address", saved: "Interim address", latest: "New address2" },
    { column: "secondary_address", saved: "Old address", latest: "New address2" },
  ]);
  applyLinkedSourceValues(state, "primary.link", { "address.v2": "Explicit refresh" }, true);
  hydrateSavedLinks(state);
  assert.equal(state.values[2], "Explicit refresh");
});
