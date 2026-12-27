import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import { CompanyDirectory, companyFieldDirectory } from "./companies.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";

// `state.ts` imports the i18n directory, which only the Vite-style loader resolves.
const { createEmptyFormState, pendingLinkHydrations, resetToEmpty, setFieldValue } = loadSource("records/lib/state") as typeof import("./state.ts");
const { buildRecordFieldDefinitions } = loadSource("records/lib/recordFields") as typeof import("./recordFields.ts");
const { createFieldPresenter } = loadSource("records/lib/fieldPresentation") as typeof import("./fieldPresentation.ts");
const { resetValueOverride } = loadSource("records/lib/computedScripts") as typeof import("./computedScripts.ts");
const {
  acceptLinkVersionData, applyHydratedLinkResponse, applyLinkedSourceLinks, applyLinkedSourceValues, hydrateSavedLinks,
  mergeHydratedLinks, newerLinkedValues, recordLookupsSuspended, recordResolvedLinks,
} = loadSource("records/lib/linkVersions") as typeof import("./linkVersions.ts");

function form(): FormStateShape {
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
        saved: { version: "1", data: { name: "Old name", "address.v2": "Old address" }, row_display_values: ["Old name"] },
        newer: { version: "3", data: { name: "New name2", "address.v2": "New address2" }, row_display_values: ["New name2"] },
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

test("only a manual calculated link can accept a newer version explicitly", () => {
  const state = form();
  state.fields[0].overridableScript = true;
  state.valueOverrides = { "primary.link": { intent: "omitted", baseline: "automatic" } };
  assert.deepEqual(newerLinkedValues(state), []);
  state.valueOverrides["primary.link"] = { intent: "omitted", baseline: "manual" };
  assert.equal(newerLinkedValues(state).length, 1);
  state.valueOverrides["primary.link"].intent = "reset";
  assert.deepEqual(newerLinkedValues(state), []);
});

test("a copied FK cannot accept a version independently of its owning link", () => {
  const state = form();
  state.fields[0].linkedValue = { linkColumn: "owner", sourceColumn: "customer" };
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], "Old name");
  assert.deepEqual(newerLinkedValues(state), []);
});

test("saved links hydrate from their saved version and expose the latest separately", () => {
  const state = form();
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], "Old name");
  assert.equal(state.values[2], "Old address");
  assert.deepEqual(newerLinkedValues(state), [{
    linkColumn: "primary.link", id: "42", version: "3",
    values: [
      { column: "name", saved: "Old name", latest: "New name2" },
      { column: "address.v2", saved: "Old address", latest: "New address2" },
    ],
  }]);
});

test("saved and newly selected links use the destination option label and keep validation active", () => {
  const columns = [
    { name: "Odberatel", link_target: "adresar", link_mode: 0 },
    { name: "Firma", link_target: "company_directory", link_mode: 0,
      linked_value: { link_column: "Odberatel", source_column: "Company", mode: 0 } },
    { name: "Firma source", field_type: "company_source", data_type: "TEXT",
      linked_value: { link_column: "Odberatel", source_column: "Register", mode: 0 } },
  ];
  const details = { tables: [{ name: "Zakazka", columns, column_behaviors: {
    "Firma source": {
      generated_from: "Firma",
      linked_option_aliases: { sk: "Slovakia (RPO)", ARES: "Czechia (ARES)" },
      company_source_options: [
        { directory: CompanyDirectory.Sk, value: "Slovakia (RPO)" },
        { directory: CompanyDirectory.Cz, value: "Czechia (ARES)" },
      ],
    },
  } }] };
  const fields = buildRecordFieldDefinitions(columns, details, "Zakazka");
  const state = createEmptyFormState("billing", "Zakazka", fields);
  state.id = "9";
  state.values = ["42", "10", "Slovakia (RPO)"];
  state.baselineValues = [...state.values];
  const saved = { version: "1", data: { Company: "10", Register: "sk" }, row_display_values: ["First company"] };
  state.resolvedLinks = { Odberatel: { id: "42", status: 0, saved } };
  const present = createFieldPresenter({
    fieldValidations: [null, null, { data_key: "Firma source", required: true, locked: true,
      allowed_values: { values: ["Slovakia (RPO)", "Czechia (ARES)"], allow_empty: false, case_insensitive: false } }],
    timezone: "Europe/Bratislava", phoneCountry: "SK", currencyCodes: [],
  });
  const view = () => present(fields[2], 2, state.values[2], undefined, {
    modified: false, filterLocked: false, isComputedScript: false,
  });

  hydrateSavedLinks(state);
  assert.equal(view().displayValue, "Slovakia (RPO)");
  assert.equal(companyFieldDirectory(state, "Firma"), CompanyDirectory.Sk);
  assert.equal(view().diagnosticLevel, "");
  assert.equal(saved.data.Register, "sk");

  setFieldValue(state, 0, "43", true);
  assert.equal(applyHydratedLinkResponse(state, 0, "43", { data: { Company: "11", Register: "ARES" } }), true);
  assert.equal(view().displayValue, "Czechia (ARES)");
  assert.equal(companyFieldDirectory(state, "Firma"), CompanyDirectory.Cz);
  assert.equal(view().diagnosticLevel, "");
  assert.equal(state.hydratedLinkData?.Odberatel.data.Register, "ARES");

  for (const invalid of ["Unknown", "toString", ""]) {
    applyLinkedSourceValues(state, "Odberatel", { Register: invalid });
    assert.equal(state.values[2], invalid);
    assert.equal(view().diagnosticLevel, "error");
  }
});

test("copy previews and override resets use the destination label without replacing manual edits", () => {
  const state = form();
  state.fields[2].linkedValue = {
    linkColumn: "primary.link", sourceColumn: "address.v2", mode: 1, overridable: true,
    optionAliases: { "Old address": "Local A", "New address2": "Local B" },
  };
  state.values[2] = "Manual";
  state.valueOverrides = { primary_address: { intent: "omitted", baseline: "manual", savedExpected: "Local A" } };
  assert.deepEqual(newerLinkedValues(state)[0].values[1], {
    column: "primary_address", saved: "Local A", latest: "Local B",
  });
  applyLinkedSourceValues(state, "primary.link", state.resolvedLinks!["primary.link"].newer!.data, true);
  assert.equal(state.values[2], "Manual");
  resetValueOverride(state, 2);
  assert.equal(state.values[2], "Local B");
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
    saved: { version: "1", data: { name: "Visible name" }, row_display_values: ["Visible name"] },
  };
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], "Visible name");
  assert.equal(state.values[2], "Old address");
});

test("restricted link display columns preserve the saved destination label", () => {
  const state = form();
  state.id = "9";
  state.values[2] = "Local label";
  state.baselineValues = [...state.values];
  state.resolvedLinks!["primary.link"] = {
    id: "42", status: 4,
    saved: { version: "1", data: { "address.v2": "Source label" }, row_display_values: ["Source label"] },
  };
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], "Source label");
  assert.equal(state.values[2], "Local label");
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
  assert.deepEqual(pendingLinkHydrations(state).map(({ fieldIndex }) => fieldIndex), [3]);
  state.resolvedLinks = { Customer: {
    id: "42", status: 0, saved: { version: "2", data: live.data, row_display_values: ["Saved name"] },
  } };
  hydrateSavedLinks(state);
  setFieldValue(state, 0, "43", true);
  setFieldValue(state, 6, "suppliers", true);
  setFieldValue(state, 3, "8", true);
  setFieldValue(state, 5, "Edited", true);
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
  assert.deepEqual(acceptLinkVersionData("primary.link", "9223372036854775807", "3"), {
    "primary.link": { id: "9223372036854775807", version: "3" },
  });
});


test("LOOKUP links hydrate current values without superseded or refresh notices", () => {
  const state = form();
  state.fields[0].linkMode = 0;
  const link = state.resolvedLinks!["primary.link"];
  link.saved = { version: "3", data: { name: "Current name", "address.v2": "Current address" }, row_display_values: ["Current name"] };
  link.status = 0;
  link.newer = null;
  hydrateSavedLinks(state);
  assert.equal(state.linkDisplayMap[0], "Current name");
  assert.equal(state.values[2], "Current address");
  assert.deepEqual(newerLinkedValues(state), []);
  link.status = 1;
  link.newer = link.saved;
  assert.deepEqual(newerLinkedValues(state), []);
});

test("COPIED refresh follows the server status", () => {
  const state = form();
  state.resolvedLinks!["primary.link"].status = 0;
  assert.deepEqual(newerLinkedValues(state), []);
  state.resolvedLinks!["primary.link"].status = 1;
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
    customer: { id: "1", status: 0, saved: { version: "0", data: { name: "ccoop" }, row_display_values: ["ccoop"] } },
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
        saved: { version: "1", data: { "C.Tovaru": "101", Tovar: "Skrutka M8" }, row_display_values: ["101"] },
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
    link: { fieldIndex: 1, tableName: "Sk_Osnova", id: "5", version: 0 },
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
    link: { fieldIndex: 1, tableName: "Sk_Osnova", id: "5", version: 0 },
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
      "C.Tovaru": { id: "5", status: 0, saved: { version: "1", data: { Tovar: "Skrutka M8" }, row_display_values: ["101"] } },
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
    link: { fieldIndex: 1, tableName: "Skladova_karta", id: "12", version: 0 },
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
