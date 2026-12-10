import assert from "node:assert/strict";
import test from "node:test";
import { middleEllipsisParts } from "../../shared/utils/middleEllipsis.ts";
import { isNumberValue, valueOverflow } from "./valueOverflow.ts";

test("identifiers are cut in the middle, prose at the end, numbers and dates never", () => {
  assert.equal(valueOverflow("iban", "iban"), "middle");
  assert.equal(valueOverflow("email", "email"), "middle");
  assert.equal(valueOverflow("gtin13", "gtin-13"), "middle");
  assert.equal(valueOverflow("text", "plain"), "end");
  assert.equal(valueOverflow("numeric", "decimal"), "none");
  assert.equal(valueOverflow("integer", "plain"), "none");
  assert.equal(valueOverflow("date", "jiff-date"), "none");
  assert.equal(valueOverflow("timestamptz", "jiff-instant"), "none");
});

test("only numbers read right-aligned", () => {
  assert.equal(isNumberValue("numeric", "decimal"), true);
  assert.equal(isNumberValue(" BigInt ", "plain"), true);
  assert.equal(isNumberValue("date", "jiff-date"), false);
  assert.equal(isNumberValue("text", "plain"), false);
});

test("a grouped IBAN keeps whole groups in its tail", () => {
  assert.deepEqual(middleEllipsisParts("SK31 1200 0000 1987 4263 7541"), ["SK31 1200 0000 1987 ", "4263 7541"]);
});

test("an ungrouped value keeps its last characters", () => {
  assert.deepEqual(middleEllipsisParts("SK3112000000198742637541"), ["SK31120000001987", "42637541"]);
  assert.deepEqual(middleEllipsisParts("jana.novakova@farmeris.sk"), ["jana.novakova@far", "meris.sk"]);
});

test("short values split no further than their middle", () => {
  assert.deepEqual(middleEllipsisParts("ABCDEF"), ["ABC", "DEF"]);
  assert.deepEqual(middleEllipsisParts("A"), ["A", ""]);
  assert.deepEqual(middleEllipsisParts(""), ["", ""]);
});

test("characters outside the basic plane are never split", () => {
  const [head, tail] = middleEllipsisParts("😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀");
  assert.equal(Array.from(head).length, 10);
  assert.equal(Array.from(tail).length, 8);
});
