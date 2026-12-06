import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInThisContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const sourceRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const modules = new Map<string, { exports: any }>();

// Node cannot load TSX directly. Transpile this small component graph in memory;
// React and ReactDOM are real installed dependencies, with no DOM or hook mocks.
function load(relative: string): any {
  const filename = resolve(sourceRoot, relative);
  const cached = modules.get(filename);
  if (cached) return cached.exports;
  const module = { exports: {} };
  modules.set(filename, module);
  const source = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    fileName: filename,
  }).outputText;
  const localRequire = (id: string) => {
    if (!id.startsWith("@/") && !id.startsWith(".")) return require(id);
    const path = id.startsWith("@/") ? resolve(sourceRoot, id.slice(2)) : resolve(dirname(filename), id);
    return load(/\.tsx?$/.test(path) ? path : `${path}.ts`);
  };
  runInThisContext(`(function(require, module, exports) { ${source}\n})`, { filename })(localRequire, module, module.exports);
  return module.exports;
}

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { Input } = load("shared/ui/input.tsx");
const { configureDateOrder } = load("shared/temporal/temporal.ts");
const render = (props: Record<string, unknown>) => renderToStaticMarkup(React.createElement(Input, props));

for (const order of ["day-month-year", "year-month-day"]) {
  test(`${order}: the actual shared Input renders the configured date and datetime mask`, () => {
    configureDateOrder(order);
    const date = order === "day-month-year" ? "18-09-2026" : "2026-09-18";
    const mask = order === "day-month-year" ? "DD-MM-YYYY" : "YYYY-MM-DD";
    for (const type of ["date", "datetime-local"]) {
      const suffix = type === "date" ? "" : "T12:34:56.123456789+02:00";
      const html = render({ type, value: `2026-09-18${suffix}`, readOnly: true, required: true, id: "booking-date", "aria-label": "Booking date" });
      assert.ok(html.includes(`value="${date}${suffix}"`), html);
      assert.ok(html.includes(`placeholder="${mask}${type === "date" ? "" : "THH:mm:ss"}"`), html);
      assert.match(html, /type="text"/);
      assert.match(html, /readOnly=""/);
      assert.match(html, /required=""/);
      assert.match(html, /aria-label="Booking date"/);
    }
  });
}

test("text and time-only inputs retain their values and caller placeholders", () => {
  configureDateOrder("day-month-year");
  for (const [type, value] of [["text", "2026-09-18"], ["time", "12:34:56"]]) {
    const html = render({ type, value, readOnly: true, placeholder: "Custom hint" });
    assert.ok(html.includes(`type="${type}"`));
    assert.ok(html.includes(`value="${value}"`));
    assert.match(html, /placeholder="Custom hint"/);
  }
});
