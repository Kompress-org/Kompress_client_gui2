import assert from "node:assert/strict";
import test from "node:test";
import { middleEllipsisParts } from "./middleEllipsis.ts";

test("line breaks read as spaces on the one line", () => {
  assert.deepEqual(middleEllipsisParts("first\r\n\r\nsecond line"), ["first ", "second line"]);
});

test("prose keeps whole words in its tail", () => {
  assert.deepEqual(middleEllipsisParts("Deliver to the farm gate,\ncall 30 minutes ahead."), ["Deliver to the farm gate, call 30 minutes ", "ahead."]);
  assert.deepEqual(middleEllipsisParts("Poľnohospodárske družstvo Horná Ves"), ["Poľnohospodárske družstvo ", "Horná Ves"]);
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
