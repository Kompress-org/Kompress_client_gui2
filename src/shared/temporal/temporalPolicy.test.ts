import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const guidance = "Use Input type=\"date\"/\"datetime-local\" and shared/temporal/temporal.ts; see docs/temporal-data.md.";
const temporalProperty = /(?:_date|_at|_timestamp)$|^(?:period_start|period_end)$|(?:Date|At|Timestamp)$/;
const displayFunctions = new Set(["formatTemporal", "formatLocalDateTime", "formatFieldValue", "accountingRangeLabel"]);

function violations(text: string, filename = "example.tsx"): string[] {
  const source = ts.createSourceFile(filename, text, ts.ScriptTarget.Latest, true, filename.endsWith("tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const errors: string[] = [];
  const report = (node: ts.Node, reason: string) => errors.push(`${filename}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}: ${reason}. ${guidance}`);
  const unwrap = (node: ts.Expression): ts.Expression => ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node) ? unwrap(node.expression) : node;
  const name = (node: ts.Node) => ts.isIdentifier(node) ? node.text : ts.isPropertyAccessExpression(node) ? node.name.text : "";
  function displayed(expression: ts.Expression): void {
    const node = unwrap(expression);
    if (ts.isPropertyAccessExpression(node) && temporalProperty.test(node.name.text)) report(node, "Raw temporal property rendered without configured formatting");
    else if (ts.isConditionalExpression(node)) { displayed(node.whenTrue); displayed(node.whenFalse); }
    else if (ts.isBinaryExpression(node) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.PlusToken].includes(node.operatorToken.kind)) {
      if (node.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken) displayed(node.left);
      displayed(node.right);
    } else if (ts.isTemplateExpression(node)) node.templateSpans.forEach((span) => displayed(span.expression));
    else if (ts.isCallExpression(node)) {
      if (displayFunctions.has(name(node.expression))) return;
      // Translation arguments are also visible UI, unlike event handlers.
      if (["t", "tr"].includes(name(node.expression))) node.arguments.forEach((argument) => {
        if (ts.isObjectLiteralExpression(argument)) argument.properties.forEach((property) => {
          if (ts.isPropertyAssignment(property)) displayed(property.initializer);
        });
      });
    }
  }
  function onlyParts(variable: string): boolean {
    let uses = 0;
    let valid = true;
    function visit(node: ts.Node): void {
      if (ts.isIdentifier(node) && node.text === variable && !(ts.isVariableDeclaration(node.parent) && node.parent.name === node)) {
        uses += 1;
        if (!ts.isPropertyAccessExpression(node.parent) || node.parent.expression !== node || node.parent.name.text !== "formatToParts") valid = false;
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
    return uses > 0 && valid;
  }
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      if (["toLocaleDateString", "toDateString", "toUTCString"].includes(method)
        || (method === "toLocaleString" && !ts.isNumericLiteral(node.expression.expression) && !/^[A-Z_\d]+$/.test(node.expression.expression.getText(source)))) {
        report(node, "Browser-dependent date formatting bypasses date_order (use Intl.NumberFormat for numbers)");
      }
    }
    if ((ts.isNewExpression(node) || ts.isCallExpression(node)) && node.expression.getText(source) === "Intl.DateTimeFormat") {
      const options = node.arguments?.[1];
      const noDateOptions = options && ts.isObjectLiteralExpression(options) && options.properties.every((property) => ts.isPropertyAssignment(property)
        && ["timeStyle", "timeZone", "weekday", "hour", "minute", "second", "fractionalSecondDigits", "hour12", "hourCycle", "dayPeriod"].includes(property.name.getText(source).replace(/["']/g, "")));
      const parent = node.parent;
      const parts = ts.isPropertyAccessExpression(parent) && ["formatToParts", "resolvedOptions"].includes(parent.name.text)
        || ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name) && onlyParts(parent.name.text);
      if (!noDateOptions && !parts) report(node, "Intl date formatting bypasses date_order; formatToParts is permitted for canonical calculations");
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      if (tag === "input") {
        const type = node.attributes.properties.find((property) => ts.isJsxAttribute(property) && property.name.getText(source) === "type");
        if (type && /["'](?:date|datetime-local)["']/.test(type.getText(source))) report(type, "Native temporal input bypasses the shared Input");
      }
    }
    if (ts.isJsxExpression(node) && node.expression) {
      if (!ts.isJsxAttribute(node.parent) || ["title", "aria-label"].includes(node.parent.name.getText(source))) displayed(node.expression);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return errors;
}

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? sources(path) : /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

test("new UI code cannot silently introduce common date-order bypasses", () => {
  const errors = sources(root).flatMap((path) => violations(readFileSync(path, "utf8"), relative(root, path)));
  assert.deepEqual(errors, [], errors.join("\n"));
});

test("policy catches bypasses in new files, nested translations, native inputs and browser formatters", () => {
  for (const code of [
    '<p>{row.period_start}</p>', '<p>{row.createdAt ?? "—"}</p>', '<p>{ok ? row.rate_date : "—"}</p>',
    '<p>{tr("updated", { date: row.updated_at })}</p>', '<div title={row.created_at} />',
    '<input type="date" />', '<input type={timestamp ? "datetime-local" : "date"} />',
    'new Date().toLocaleString()', 'date.toLocaleDateString()', 'date.toUTCString()',
    'new Intl.DateTimeFormat(language).format(date)',
    'new Intl.DateTimeFormat(language, { dateStyle: "short" }).format(date)',
    'const f = new Intl.DateTimeFormat("en-CA", { year: "numeric" }); f.format(date)',
  ]) assert.ok(violations(code).length > 0, code);
});

test("policy permits shared components, explicit formatting, canonical calculations and time-only formatting", () => {
  for (const code of [
    '<Input type="date" value={row.rate_date} onChange={event => save(event.target.value)} />',
    '<p>{formatTemporal(row.rate_date)}</p>', '<p>{row.rate_date && formatTemporal(row.rate_date)}</p>',
    '<p>{tr("date", { value: formatTemporal(row.rate_date) })}</p>',
    'date.toISOString()', 'new Intl.NumberFormat(language).format(total)',
    'new Intl.DateTimeFormat(language, { timeStyle: "short", timeZone: timezone }).format(date)',
    'new Intl.DateTimeFormat(language, { weekday: "long" }).format(date)',
    'new Intl.DateTimeFormat().resolvedOptions().timeZone',
    'const f = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }); f.formatToParts(date)',
    '<Input onChange={() => save(row.created_at)} />',
  ]) assert.deepEqual(violations(code), [], code);
});

test("startup and the shared input retain the configuration and canonical-input boundaries", () => {
  const calls = (file: string) => {
    const source = ts.createSourceFile(file, readFileSync(resolve(root, file), "utf8"), ts.ScriptTarget.Latest, true);
    const found: ts.CallExpression[] = [];
    function visit(node: ts.Node): void {
      if (ts.isCallExpression(node)) found.push(node);
      ts.forEachChild(node, visit);
    }
    visit(source);
    return found;
  };
  for (const file of ["app/App.tsx", "workspace/useBootstrap.ts"]) {
    assert.ok(calls(file).some((call) => call.expression.getText() === "configureDateOrder" && call.arguments[0]?.getText().endsWith("i18n.date_order")), `${file} must apply the Tauri date_order setting`);
  }
  const input = calls("shared/ui/input.tsx");
  assert.ok(input.some((call) => call.expression.getText().endsWith("useSyncExternalStore") && call.arguments[0]?.getText() === "subscribeDateOrder"), "Input must react to loaded configuration");
  assert.ok(input.some((call) => call.expression.getText() === "withTemporalInputValue" && call.arguments[0]?.getText() === "event.target"), "Input must convert event values at the UI boundary");
});
