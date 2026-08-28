import assert from "node:assert/strict";
import test from "node:test";
import {
  LSP_ERROR_CODES,
  STEEL_SEMANTIC_TOKEN_TYPES,
  SteelLanguageServer,
  encodeSteelSemanticTokens,
  lspPositionToOffset,
  offsetToLspPosition,
} from "./steelLanguageServer.ts";
import { tokenizeSteel } from "./steelEditor.ts";

const uri = "steel://tables/invoice/total";

function open(server: SteelLanguageServer, text: string): void {
  server.initialize();
  server.didOpen({
    textDocument: { uri, version: 1, text, languageId: "steel" },
    context: { currentTable: "invoice", columns: [{ name: "amount", type: "DECIMAL" }] },
  });
}

test("initialize advertises full embedded Steel language capabilities", () => {
  const result = new SteelLanguageServer().handleRequest({ id: 1, method: "initialize", params: {} });
  assert.ok("result" in result);
  if (!("result" in result) || !result.result || !("capabilities" in result.result)) return;
  assert.deepEqual(result.result.capabilities.textDocumentSync, { openClose: true, change: 1 });
  assert.equal(result.result.capabilities.completionProvider.resolveProvider, false);
  assert.deepEqual(result.result.capabilities.semanticTokensProvider.legend.tokenTypes, STEEL_SEMANTIC_TOKEN_TYPES);
  assert.equal(result.result.capabilities.diagnosticProvider.identifier, "steel-editor");
});

test("didOpen and didChange retain URI, version, full text, and editor context", () => {
  const server = new SteelLanguageServer();
  open(server, "(+ 1 2)");
  assert.deepEqual(server.getDocument(uri), {
    uri,
    version: 1,
    text: "(+ 1 2)",
    context: { currentTable: "invoice", columns: [{ name: "amount", type: "DECIMAL" }] },
  });

  assert.equal(server.didChange({ textDocument: { uri, version: 2 }, contentChanges: [{ text: "(+ 2 3)" }] }), undefined);
  assert.equal(server.getDocument(uri)?.version, 2);
  assert.equal(server.getDocument(uri)?.text, "(+ 2 3)");
  assert.equal(server.getDocument(uri)?.context.currentTable, "invoice");
});

test("converts clamped zero-based UTF-16 line and character positions", () => {
  const source = "α😀\r\nsecond\nend";
  assert.equal(lspPositionToOffset(source, { line: 0, character: 3 }), 3);
  assert.equal(lspPositionToOffset(source, { line: 1, character: 3 }), 8);
  assert.equal(lspPositionToOffset(source, { line: 99, character: 99 }), source.length);
  assert.deepEqual(offsetToLspPosition(source, 8), { line: 1, character: 3 });
  assert.deepEqual(offsetToLspPosition(source, source.length), { line: 2, character: 3 });
});

test("completion maps LSP cursor positions and analyzer replacement edits", () => {
  const server = new SteelLanguageServer();
  open(server, "(+ am\n  1)");
  const result = server.completion({ textDocument: { uri }, position: { line: 0, character: 5 } });
  assert.ok("items" in result);
  if (!("items" in result)) return;
  const amount = result.items.find((item) => item.label === "amount");
  assert.deepEqual(amount?.textEdit, {
    range: { start: { line: 0, character: 3 }, end: { line: 0, character: 5 } },
    newText: '(steel_get_column "invoice" "amount")',
  });
  assert.equal(amount?.kind, 5);
});

test("semantic tokens are delta encoded and multiline spans are split", () => {
  const simple = encodeSteelSemanticTokens("(+ 1)", tokenizeSteel("(+ 1)"));
  assert.deepEqual(simple, [
    0, 0, 1, 6, 0,
    0, 1, 1, 4, 0,
    0, 2, 1, 1, 0,
    0, 1, 1, 6, 0,
  ]);

  const source = "#| first\nsecond |#";
  assert.deepEqual(encodeSteelSemanticTokens(source, tokenizeSteel(source)), [
    0, 0, 8, 3, 0,
    1, 0, 9, 3, 0,
  ]);
});

test("pull diagnostics return full advisory server-authoritative reports", () => {
  const server = new SteelLanguageServer();
  open(server, "(if #true 1)");
  const report = server.diagnostic({ textDocument: { uri } });
  assert.ok("items" in report);
  if (!("items" in report)) return;
  assert.equal(report.kind, "full");
  assert.deepEqual(report.items[0], {
    range: { start: { line: 0, character: 0 }, end: { line: 0, character: 12 } },
    severity: 1,
    code: "invalid-arity",
    source: "steel-editor",
    message: "if expects a condition, true expression, and false expression.",
    data: { advisory: true, validationAuthority: "server" },
  });
});

test("request and notification lifecycle errors are deterministic", () => {
  const server = new SteelLanguageServer();
  assert.deepEqual(server.handleRequest({ id: "early", method: "textDocument/diagnostic", params: {} }), {
    id: "early",
    error: { code: LSP_ERROR_CODES.serverNotInitialized, message: "Steel language server is not initialized." },
  });
  server.initialize();
  assert.deepEqual(server.handleRequest({ id: 2, method: "steel/unknown" }), {
    id: 2,
    error: { code: LSP_ERROR_CODES.methodNotFound, message: "Method not found: steel/unknown" },
  });
  assert.deepEqual(server.handleNotification({ method: "steel/unknown" }), {
    handled: false,
    error: { code: LSP_ERROR_CODES.methodNotFound, message: "Method not found: steel/unknown" },
  });
  assert.deepEqual(server.handleRequest({ id: 3, method: "shutdown" }), { id: 3, result: null });
  assert.deepEqual(server.handleNotification({ method: "exit" }), { handled: true });
  assert.equal(server.getDocument(uri), undefined);
});
