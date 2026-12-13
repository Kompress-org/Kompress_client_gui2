import assert from "node:assert/strict";
import test from "node:test";
import {
  steelValidationNotice,
  analyzeSteelDocument,
  completeSteel,
  diagnoseSteel,
  tokenizeSteel,
} from "./steelEditor.ts";

test("tokenizes highlighting spans across Steel strings, numbers, comments, forms, and punctuation", () => {
  const source = '(decimal-add (steel_get_column "invoice" "amount") 12) ; gross\n#true';
  const tokens = tokenizeSteel(source);

  assert.deepEqual(tokens.map(({ kind, text }) => ({ kind, text })), [
    { kind: "punctuation", text: "(" },
    { kind: "builtin", text: "decimal-add" },
    { kind: "punctuation", text: "(" },
    { kind: "builtin", text: "steel_get_column" },
    { kind: "string", text: '"invoice"' },
    { kind: "string", text: '"amount"' },
    { kind: "punctuation", text: ")" },
    { kind: "number", text: "12" },
    { kind: "punctuation", text: ")" },
    { kind: "comment", text: "; gross" },
    { kind: "boolean", text: "#true" },
  ]);
  assert.deepEqual(tokens[4].startPosition, { offset: 21, line: 1, column: 22 });
  assert.equal(tokens[10].startPosition.line, 2);
});

test("marks unterminated strings and nested block comments as invalid highlight spans", () => {
  assert.equal(tokenizeSteel('(define x "open')[3].kind, "invalid");
  assert.deepEqual(tokenizeSteel("#| outer #| inner |# still open").map((token) => token.kind), ["invalid"]);
  assert.equal(tokenizeSteel("#| outer #| inner |# done |#")[0].kind, "comment");
});

test("reports precise structural and lexical diagnostics without claiming authority", () => {
  const source = '(if #true\n  (sqrt 4)\n  "open';
  const diagnostics = diagnoseSteel(source);

  assert.deepEqual(diagnostics.map((item) => item.code), ["unclosed-list", "unterminated-string"]);
  assert.deepEqual(diagnostics[1].startPosition, { offset: 23, line: 3, column: 3 });
  assert.ok(diagnostics.every((item) => item.advisory));
  assert.match(steelValidationNotice(), /server remains authoritative/i);
});

test("checks supported column access, form arity, aggregate anchors, and one top-level expression", () => {
  assert.deepEqual(diagnoseSteel('(steel_get_column "invoice")').map((item) => item.code), ["invalid-column-access"]);
  assert.deepEqual(diagnoseSteel('(steel_get_own_column "amount" "extra")').map((item) => item.code), ["invalid-column-access"]);
  assert.deepEqual(diagnoseSteel('(steel_get_own_column "amount")'), []);
  assert.deepEqual(diagnoseSteel('(steel_get_linked_column "Tovar")').map((item) => item.code), ["invalid-column-access"]);
  assert.deepEqual(diagnoseSteel('(steel_get_linked_column "Tovar" "Kod")'), []);
  assert.deepEqual(diagnoseSteel("(if #true 1)").map((item) => item.code), ["invalid-arity"]);
  assert.deepEqual(diagnoseSteel("(decimal-add @sum(lines.amount))").map((item) => item.code), ["invalid-aggregate"]);
  assert.deepEqual(diagnoseSteel("(decimal-add 1 2) (decimal-mul 3 4)").map((item) => item.code), ["malformed-form"]);
  assert.deepEqual(diagnoseSteel("(decimal-add 1 2) garbage").map((item) => item.code), ["malformed-form"]);
  assert.deepEqual(diagnoseSteel("(decimal-add @sum(lines.amount via invoice) 1)"), []);
  assert.deepEqual(diagnoseSteel("(decimal-add @count_rows(lines via invoice) 1)"), []);
});

test("accepts every documented related aggregate shape when an anchor is present", () => {
  const columnAggregates = ["sum", "min", "max", "count", "count_distinct", "any", "all"];
  for (const operation of columnAggregates) {
    const column = operation === "any" || operation === "all" ? "approved" : "amount";
    assert.deepEqual(diagnoseSteel(`(decimal-add @${operation}(lines.${column} via invoice) 1)`), [], operation);
  }
  assert.deepEqual(diagnoseSteel("(if @exists(lines via invoice) #true #false)"), []);
});

test("completes built-in forms with a replacement range", () => {
  const source = "(stee)";
  const completions = completeSteel(source, 5);
  const item = completions.find((candidate) => candidate.label === "steel_get_column");

  assert.deepEqual(item, {
    label: "steel_get_column",
    kind: "function",
    detail: "Read an allowlisted table column",
    insertText: "steel_get_column",
    replacement: { start: 1, end: 5 },
  });
  assert.ok(completeSteel("(@co", 4).some((candidate) => candidate.label === "@count_rows"));
});

test("completes current table columns inside column strings and as structured access expressions", () => {
  const context = { currentTable: "invoice", columns: [{ name: "amount", type: "DECIMAL" }, "account_id", "amount"] };
  const inString = '(steel_get_column "invoice" "am';
  assert.deepEqual(completeSteel(inString, inString.length, context), [{
    label: "amount",
    kind: "column",
    detail: "Current table column · DECIMAL",
    insertText: "amount",
    replacement: { start: inString.length - 2, end: inString.length },
  }]);

  const completeInPlace = '(steel_get_column "invoice" "amount")';
  const midStringCursor = completeInPlace.indexOf("amount") + 2;
  const midString = completeSteel(completeInPlace, midStringCursor, context).find((item) => item.label === "amount");
  assert.deepEqual(midString?.replacement, {
    start: completeInPlace.indexOf('"amount"') + 1,
    end: completeInPlace.indexOf('"amount"') + '"amount'.length,
  });
  assert.equal(
    `${completeInPlace.slice(0, midString!.replacement.start)}${midString!.insertText}${completeInPlace.slice(midString!.replacement.end)}`,
    completeInPlace,
  );

  const ownString = '(steel_get_own_column "am';
  assert.deepEqual(completeSteel(ownString, ownString.length, context), [{
    label: "amount",
    kind: "column",
    detail: "Current table column · DECIMAL",
    insertText: "amount",
    replacement: { start: ownString.length - 2, end: ownString.length },
  }]);

  const bare = "(decimal-add acc 1)";
  const account = completeSteel(bare, 16, context).find((item) => item.label === "account_id");
  assert.equal(account?.insertText, '(steel_get_own_column "account_id")');
  assert.deepEqual(account?.replacement, { start: 13, end: 16 });
  assert.deepEqual(completeSteel("; stee", 6, context), []);
});

test("document analysis returns all editor services and declares server authority", () => {
  const result = analyzeSteelDocument("(decimal-add 1 2)", 2, { columns: ["amount"] });
  assert.ok(result.tokens.length > 0);
  assert.deepEqual(result.diagnostics, []);
  assert.ok(result.completions.some((item) => item.label === "decimal-add"));
  assert.equal(result.validationAuthority, "server");
});
