import assert from "node:assert/strict";
import test from "node:test";
import { hiddenPhoneExtension } from "./phoneExtension.ts";

const kindOf = (dataType: string) => (dataType === "phone_extension" ? "phone-extension" : dataType === "phone" ? "phone" : "plain");

const fields = [
  { dataKey: "phone", dataType: "phone" },
  { dataKey: "phone_ext", dataType: "phone_extension" },
  { dataKey: "note", dataType: "text" },
];

test("empty extension stays hidden until the number has a value and is focused", () => {
  assert.equal(hiddenPhoneExtension(fields, ["", "", ""], 1, 2, kindOf), true);
  assert.equal(hiddenPhoneExtension(fields, ["+421 900", "", ""], 1, 2, kindOf), true);
  assert.equal(hiddenPhoneExtension(fields, ["+421 900", "", ""], 1, 0, kindOf), false);
  assert.equal(hiddenPhoneExtension(fields, ["+421 900", "", ""], 1, 1, kindOf), false);
});

test("a populated extension stays visible when focus leaves the group", () => {
  assert.equal(hiddenPhoneExtension(fields, ["", "12", ""], 1, 2, kindOf), false);
});

test("non-extension fields are never hidden", () => {
  assert.equal(hiddenPhoneExtension(fields, ["", "", ""], 2, 0, kindOf), false);
  assert.equal(hiddenPhoneExtension(fields, ["", "", ""], 0, 0, kindOf), false);
});

test("an extension without its number field is always shown", () => {
  assert.equal(hiddenPhoneExtension([{ dataKey: "fax_ext", dataType: "phone_extension" }], [""], 0, 0, kindOf), false);
});
