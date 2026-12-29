import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../../../shared/test/loadSource.ts";

const { unitText } = loadSource("modules/einvoicing/received/readable/units") as typeof import("./units");

test("a unit is written the way people say it and an unknown one keeps its code", () => {
  assert.deepEqual(["H87", "C62", "EA", "PCE", "NAR", "XPP", "DAY", "MON"].map(unitText), ["pcs", "pcs", "pcs", "pcs", "pcs", "pcs", "days", "months"]);
  assert.deepEqual(["HUR", "KGM", "MTK", "XBX", "XCT", "ZZ", ""].map(unitText), ["h", "kg", "m²", "pkg", "pkg", "ZZ", ""]);
});
