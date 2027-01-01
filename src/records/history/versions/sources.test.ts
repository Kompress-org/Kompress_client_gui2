import assert from "node:assert/strict";
import test from "node:test";
import { acceptedSources } from "./sources.ts";

const accepted = {
  source_revision: "9007199254740994", row_display_values: ["Old product"],
  data: { unit: "12", name: "Old product", price: "10.00" },
  links: {
    unit: { source_revision: "4", row_display_values: ["box"], data: { name: "box" } },
  },
};
const current = {
  source_revision: "9007199254740995", row_display_values: ["New product"],
  data: { price: "15.00" },
};
const link = { id: "9223372036854775807", status: 1, effective: current, accepted };

test("COPIED and LOOKUP viewers use only the accepted values and their nested references", () => {
  const members = acceptedSources("Product", link, link.id);
  assert.deepEqual(members, acceptedSources("Product", { ...link, effective: accepted }, link.id));
  assert.equal(members[0].revision, accepted.source_revision);
  assert.equal(members[0].id, link.id);
  assert.deepEqual(members[0].fields.find(field => field.name === "price")?.value, { Text: "10.00" });
  assert.equal(members[members[0].relations[0].index].id, "12");
  assert.deepEqual(members[1].fields[0].value, { Text: "box" });
});

test("restricted links and missing LOOKUP baselines never display current data as accepted", () => {
  assert.deepEqual(acceptedSources("Product", link, "123"), []);
  assert.deepEqual(acceptedSources("Product", { ...link, status: 2 }, link.id), []);
  assert.deepEqual(acceptedSources("Product", { ...link, status: 4 }, link.id), []);
  assert.deepEqual(acceptedSources("Product", { ...link, accepted: undefined }, link.id), []);
});
