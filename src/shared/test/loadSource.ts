import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInThisContext } from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const modules = new Map<string, { exports: unknown }>();

// Execute the real source in memory, resolving the aliases and raw Fluent imports
// normally handled by Vite. No generated files or mocked accounting functions.
export function loadSource(relative: string): unknown {
  let filename = resolve(root, relative);
  if (!/\.tsx?$/.test(filename)) filename = [filename + ".ts", filename + ".tsx", resolve(filename, "index.ts")].find(existsSync) ?? filename;
  const cached = modules.get(filename);
  if (cached) return cached.exports;
  const module = { exports: {} };
  modules.set(filename, module);
  const source = ts.transpileModule(readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const localRequire = (id: string): unknown => {
    if (!id.startsWith("@/") && !id.startsWith(".")) return require(id);
    const path = id.startsWith("@/") ? resolve(root, id.slice(2)) : resolve(dirname(filename), id);
    if (path.endsWith("?raw")) return readFileSync(path.slice(0, -4), "utf8");
    return loadSource(path);
  };
  runInThisContext(`(function(require, module, exports) { ${source}\n})`, { filename })(localRequire, module, module.exports);
  return module.exports;
}
