import assert from "node:assert/strict";
import test from "node:test";
import type { FormStateShape } from "./state.ts";
import { acceptLinkVersionData, applyLinkedSourceLinks, applyLinkedSourceValues, hydrateSavedLinks, newerLinkedValues, recordResolvedLinks } from "./linkVersions.ts";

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

test("navigation reads resolve nested responses and clear missing link metadata", () => {
  const state = form();
  assert.equal(recordResolvedLinks({ row: { resolved_links: state.resolvedLinks } }), state.resolvedLinks);
  assert.equal(recordResolvedLinks({ resolved_links: state.resolvedLinks }), state.resolvedLinks);
  assert.deepEqual(recordResolvedLinks({ data: { id: "99" } }), {});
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
