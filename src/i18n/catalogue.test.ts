import { serverMessages } from "./serverMessages.ts";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { FluentBundle, FluentResource } from "@fluent/bundle";
import ts from "typescript";

const i18nRoot = dirname(fileURLToPath(import.meta.url));
const root = resolve(i18nRoot, "locales");
const sourceRoot = resolve(i18nRoot, "..");
const languages = ["en", "sk", "cs", "hu"] as const;

function hintsSource(language: typeof languages[number]) {
  return readFileSync(resolve(sourceRoot, "../../kompress-app/locales", language, "hints.ftl"), "utf8");
}

function source(language: typeof languages[number]) {
  return readFileSync(resolve(root, language, "main.ftl"), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "modules/einvoicing/local_validation/locales", `${language}.ftl`), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "modules/einvoicing/postman/locales", `${language}.ftl`), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "modules/einvoicing/printed/locales", `${language}.ftl`), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "modules/einvoicing/outgoing/locales", `${language}.ftl`), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "modules/einvoicing/record_documents/locales", `${language}.ftl`), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "modules/einvoicing/answers/locales", `${language}.ftl`), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "modules/einvoicing/received/locales", `${language}.ftl`), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "modules/einvoicing/received/page/locales", `${language}.ftl`), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "modules/einvoicing/received/checklist/locales", `${language}.ftl`), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "modules/connect_tables/setup/locales", `${language}.ftl`), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "modules/connect_tables/review/locales", `${language}.ftl`), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "modules/sales/locales", `${language}.ftl`), "utf8")
    + "\n" + readFileSync(resolve(sourceRoot, "tables/finder/locales", `${language}.ftl`), "utf8")
    + "\n" + hintsSource(language)
    + "\n" + readFileSync(resolve(sourceRoot, "../../kompress-app/locales", language, "messages.ftl"), "utf8");
}

function messages(input: string) {
  const result = new Map<string, string>();
  let key = "";
  for (const line of input.split(/\r?\n/)) {
    const match = /^([a-z][a-z0-9_-]*)\s*=\s*(.*)$/.exec(line);
    if (match) {
      key = match[1];
      result.set(key, match[2]);
    } else if (key && line.trim() !== "" && !line.trimStart().startsWith("#")) {
      result.set(key, `${result.get(key)}\n${line}`);
    } else if (line.trim() === "") {
      key = "";
    }
  }
  return result;
}

function variables(value: string) {
  return [...new Set([...value.matchAll(/\{\s*\$([a-zA-Z][a-zA-Z0-9_-]*)/g)].map((match) => match[1]))].sort();
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "i18n" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function messageIds(input: string): string[] {
  return [...input.matchAll(/^([a-z][a-z0-9_-]*)\s*=/gm)].map((match) => match[1]);
}

test("every Fluent locale has the same messages and variables", () => {
  const catalogues = Object.fromEntries(languages.map((language) => [language, messages(source(language))]));
  const expected = [...catalogues.en.keys()].sort();
  assert.ok(expected.length > 0);
  for (const language of languages.slice(1)) {
    assert.deepEqual([...catalogues[language].keys()].sort(), expected, `${language} keys differ from English`);
    for (const key of expected) {
      assert.deepEqual(variables(catalogues[language].get(key)!), variables(catalogues.en.get(key)!), `${language}.${key} variables differ from English`);
    }
  }
});

test("the untranslated catalogue backlog does not grow", () => {
  const catalogues = Object.fromEntries(languages.map((language) => [language, messages(source(language))]));
  // Some technical labels and proper names are intentionally identical. These
  // ceilings track the current backlog while allowing it to shrink in follow-up
  // translation passes; adding English-only UI copy must not silently grow it.
  const ceilings = { sk: 106, cs: 109 } as const;
  for (const language of ["sk", "cs"] as const) {
    const copied = [...catalogues.en].filter(([key, value]) => key !== "gui-magyar" && value.trim() !== "" && catalogues[language].get(key) === value);
    assert.ok(
      copied.length <= ceilings[language],
      `${language} has ${copied.length} English-copy messages (maximum ${ceilings[language]}): ${copied.slice(0, 10).map(([key]) => key).join(", ")}`,
    );
  }
});

// The texts of this application only. Those of kompress-app are kept with it.
function ownTexts(language: typeof languages[number]) {
  const files = readdirSync(sourceRoot, { recursive: true, encoding: "utf8" })
    .filter((path) => new RegExp(`[\\\\/]${language}([\\\\/][a-z]+)?\\.ftl$`).test(path));
  assert.ok(files.length > 1, `${language} has no catalogue`);
  return files.map((path) => readFileSync(resolve(sourceRoot, path), "utf8")).join("\n").split(/\r?\n/).filter((line) => !line.startsWith("#"));
}

test("accounting users never read about a revision", () => {
  // In Slovak, Czech and Hungarian the word is an audit. A counter of changes is a change with its number.
  for (const language of ["sk", "cs", "hu"] as const) {
    const texts = ownTexts(language).filter((line) => /rev[ií]z/i.test(line.replace(/^[\w-]+ =/, "")));
    assert.deepEqual(texts, [], language);
  }
});

test("texts do not gain semicolons or dashes", () => {
  // Older texts still have some. A new one uses a period, a comma or a conjunction.
  const ceilings = { en: 113, sk: 112, cs: 112, hu: 94 } as const;
  for (const language of languages) {
    const found = ownTexts(language).filter((line) => /[;—–]/.test(line)).length;
    assert.ok(found <= ceilings[language], `${language} has ${found} texts with a semicolon or a dash (maximum ${ceilings[language]})`);
  }
});

test("effects a person has to know before confirming are told in every language", () => {
  for (const language of languages) {
    const bundle = new FluentBundle(language, { useIsolating: false });
    bundle.addResource(new FluentResource(source(language)));
    const text = (key: string, args?: Record<string, string | number>) => {
      const message = bundle.getMessage(key);
      assert.ok(message?.value, `${language}.${key} is missing`);
      const errors: Error[] = [];
      const value = bundle.formatPattern(message.value, args, errors);
      assert.deepEqual(errors, [], `${language}.${key}`);
      return value;
    };
    const profile = text("td-delete-also-profile", { table: "Orders", profile: "y2026" });
    assert.ok(profile.includes("Orders") && profile.includes("y2026"), profile);
    for (const count of [1, 2, 5]) assert.ok(text("td-delete-removals-versionPolicy", { count }).startsWith(`${count} `));
    assert.ok(text("td-delete-table-and-profile"));
    assert.ok(text("row-still-protected", { state: "Sealed" }).includes("Sealed"));
    for (const key of ["row-unlock-detail", "row-restore-detail"]) assert.ok(text(key).includes("LOOKUP"));
  }
});

test("catalogues parse and do not contain duplicate message IDs", () => {
  for (const language of languages) {
    const input = source(language);
    const ids = messageIds(input);
    assert.equal(new Set(ids).size, ids.length, `${language} contains duplicate Fluent message IDs`);
    const bundle = new FluentBundle(language, { useIsolating: false });
    assert.deepEqual(bundle.addResource(new FluentResource(input)), [], `${language} contains invalid Fluent syntax`);
    for (const id of ids) assert.ok(bundle.hasMessage(id), `${language}.${id} was not parsed`);
  }
});

test("Hungarian messages format counts, accounting labels, and calendar months", () => {
  const bundle = new FluentBundle("hu", { useIsolating: false });
  assert.deepEqual(bundle.addResource(new FluentResource(source("hu"))), []);
  const format = (key: string, args?: Record<string, string | number>) => {
    const message = bundle.getMessage(key);
    assert.ok(message?.value, key);
    const errors: Error[] = [];
    const value = bundle.formatPattern(message.value, args, errors);
    assert.deepEqual(errors, [], key);
    return value;
  };
  for (const count of [0, 1, 2, 12]) {
    assert.equal(format("admin-table-count", { count }), `${count} tábla`);
    assert.equal(format("steel-diagnostic-summary", { errors: count, warnings: count }), `${count} hiba, ${count} figyelmeztetés.`);
  }
  assert.equal(format("gui-debit"), "Tartozik");
  assert.equal(format("gui-credit"), "Követel");
  const months = format("date-picker-months").split(",");
  assert.equal(months.length, 12);
  assert.equal(months[0], "január");
  assert.equal(months[11], "december");
  assert.equal(format("sales-state-accepted"), "Elfogadva");
});

test("every statically referenced translation key exists", () => {
  const server = readFileSync(resolve(sourceRoot, "../../server/locales/en/main.ftl"), "utf8");
  const english = messages(source("en") + "\n" + server);
  const missing: string[] = [];
  for (const path of sourceFiles(sourceRoot)) {
    const input = readFileSync(path, "utf8");
    const sourceFile = ts.createSourceFile(path, input, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const checkKey = (key: string) => {
      if (!english.has(key)) missing.push(`${path.slice(sourceRoot.length + 1)}: ${key}`);
    };
    const collectKeyLiterals = (node: ts.Node) => {
      if (ts.isStringLiteral(node) && /^[a-z][a-z0-9-]*$/.test(node.text)) checkKey(node.text);
      else ts.forEachChild(node, collectKeyLiterals);
    };
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && (node.expression.text === "tr" || node.expression.text === "t") && node.arguments[0]) {
        collectKeyLiterals(node.arguments[0]);
      }
      if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text.endsWith("Key") && ts.isStringLiteral(node.initializer)) {
        checkKey(node.initializer.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  assert.deepEqual(missing, [], `translation keys are missing from the English catalogue`);
});

test("every hint is placed and every placement names a hint", () => {
  const hints = new Set(messageIds(hintsSource("en")));
  const placed = new Set<string>();
  const unknown: string[] = [];
  for (const path of sourceFiles(sourceRoot)) {
    const input = readFileSync(path, "utf8");
    const sourceFile = ts.createSourceFile(path, input, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const collect = (node: ts.Node) => {
      if (ts.isStringLiteral(node)) {
        placed.add(node.text);
        if (!hints.has(node.text)) unknown.push(`${path.slice(sourceRoot.length + 1)}: ${node.text}`);
      } else if (ts.isConditionalExpression(node)) {
        collect(node.whenTrue);
        collect(node.whenFalse);
      } else ts.forEachChild(node, collect);
    };
    const visit = (node: ts.Node) => {
      const tag = ts.isJsxAttribute(node) && ts.isJsxAttributes(node.parent) && ts.isIdentifier(node.parent.parent.tagName) ? node.parent.parent.tagName.text : "";
      const hintAttribute = ts.isJsxAttribute(node) && ts.isIdentifier(node.name)
        && ((tag === "Hint" && node.name.text === "id") || (tag === "PageHeader" && node.name.text === "hint"));
      if (hintAttribute && node.initializer) collect(node.initializer);
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  assert.deepEqual(unknown, [], "hint placements must name a message in kompress-app/locales/en/hints.ftl");
  assert.deepEqual([...hints].filter((id) => !placed.has(id)), [], "every hint in hints.ftl must be placed with a literal id");
});

test("translations are not evaluated at module initialization", () => {
  const violations: string[] = [];
  for (const path of sourceFiles(sourceRoot)) {
    const input = readFileSync(path, "utf8");
    const sourceFile = ts.createSourceFile(path, input, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "tr") {
        let parent: ts.Node | undefined = node.parent;
        while (parent && !ts.isFunctionLike(parent)) parent = parent.parent;
        if (!parent) {
          const position = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
          violations.push(`${path.slice(sourceRoot.length + 1)}:${position.line + 1}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  assert.deepEqual(violations, [], "module-scope translations freeze the startup language; store keys and translate on use");
});

test("JSX presentation text is routed through Fluent", () => {
  const violations: string[] = [];
  const presentationAttributes = new Set(["aria-label", "description", "heading", "placeholder", "title"]);
  const isPresentationText = (value: string) => /[A-Za-z]{2}/.test(value) && !/^[A-Z0-9_./:+-]{1,8}$/.test(value.trim());
  for (const path of sourceFiles(sourceRoot)) {
    const input = readFileSync(path, "utf8");
    const sourceFile = ts.createSourceFile(path, input, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const report = (node: ts.Node, value: string) => {
      if (!isPresentationText(value)) return;
      const position = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
      violations.push(`${path.slice(sourceRoot.length + 1)}:${position.line + 1}: ${JSON.stringify(value.trim())}`);
    };
    const visit = (node: ts.Node) => {
      if (ts.isJsxText(node)) report(node, node.text);
      if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && presentationAttributes.has(node.name.text) && node.initializer && ts.isStringLiteral(node.initializer)) {
        report(node, node.initializer.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  assert.deepEqual(violations, [], "hardcoded JSX presentation text bypasses Fluent");
});

test("only the calculated field tip offers to keep its value as manual", () => {
  for (const language of languages) {
    const bundle = new FluentBundle(language, { useIsolating: false });
    bundle.addResource(new FluentResource(readFileSync(resolve(root, language, "main.ftl"), "utf8")));
    const format = (key: string) => {
      const pattern = bundle.getMessage(key)?.value;
      assert.ok(pattern, key);
      const errors: Error[] = [];
      const value = bundle.formatPattern(pattern, { script: "Formula", link: "Karta", source: "PC", column: "Cena" }, errors);
      assert.deepEqual(errors, [], key);
      return value;
    };
    const manual = format("record-keep-manual");
    assert.ok(format("field-tag-auto-editable-title").includes(manual), language);
    assert.ok(!format("field-tag-from-overridable-title").includes(manual), language);
    assert.notEqual(format("record-copied-reset"), manual, language);
  }
});

test("a stale copied value is offered in every language with both of its values", () => {
  for (const language of languages) {
    const bundle = new FluentBundle(language, { useIsolating: false });
    bundle.addResource(new FluentResource(readFileSync(resolve(root, language, "main.ftl"), "utf8")));
    const format = (key: string) => {
      const pattern = bundle.getMessage(key)?.value;
      assert.ok(pattern, key);
      const errors: Error[] = [];
      const value = bundle.formatPattern(pattern, { saved: "12.00 EUR", latest: "15.00 EUR" }, errors);
      assert.deepEqual(errors, [], key);
      assert.doesNotMatch(value, /[;–—]/, `${language} ${key}`);
      return value;
    };
    assert.ok(format("stale-copy-changed").includes("15.00 EUR"), language);
    assert.ok(format("stale-copy-refresh-to").includes("15.00 EUR"), language);
    assert.ok(format("stale-copy-keep").includes("12.00 EUR"), language);
    format("stale-copy-unsaved");
    assert.notEqual(format("copied-fields-unchanged"), format("record-keep-manual"), language);
  }
});

test("blueprint review localizes both COPIED recommendations with the server's source and link", () => {
  for (const language of languages) {
    const bundle = new FluentBundle(language, { useIsolating: false });
    bundle.addResource(new FluentResource(readFileSync(resolve(root, language, "main.ftl"), "utf8")));
    const labels = ["blueprint-copy-strict", "blueprint-copy-overridable"].map((key) => {
      const pattern = bundle.getMessage(key)?.value;
      assert.ok(pattern, key);
      const errors: Error[] = [];
      const value = bundle.formatPattern(pattern, { link: "Karta", source: "global.Skladova_karta.PC" }, errors);
      assert.deepEqual(errors, [], key);
      assert.ok(value.includes("Karta") && value.includes("global.Skladova_karta.PC"), language);
      return value;
    });
    assert.notEqual(labels[0], labels[1], language);
  }
});

function desktopServerMessages(language: typeof languages[number]) {
  const catalogue = (locale: typeof languages[number]) => {
    const server = readFileSync(resolve(sourceRoot, "../../server/locales", locale, "main.ftl"), "utf8");
    const messages = readFileSync(resolve(root, locale, "messages.ftl"), "utf8");
    const app = readFileSync(resolve(sourceRoot, "../../kompress-app/locales", locale, "messages.ftl"), "utf8");
    const desktop = readFileSync(resolve(root, locale, "main.ftl"), "utf8");
    const validation = readFileSync(resolve(sourceRoot, "modules/einvoicing/local_validation/locales", locale + ".ftl"), "utf8");
    return { plain: [desktop, validation, messages, server, app].join("\n"), templates: [server, messages, app].join("\n") };
  };
  const english = catalogue("en");
  const bundle = new FluentBundle(language, { useIsolating: false });
  bundle.addResource(new FluentResource(catalogue(language).plain));
  const format = (key: string, args?: Record<string, import("@fluent/bundle").FluentVariable>) => {
    const pattern = bundle.getMessage(key)?.value;
    assert.ok(pattern, key);
    const errors: Error[] = [];
    const value = bundle.formatPattern(pattern, args, errors);
    assert.deepEqual(errors, [], key);
    return value;
  };
  return { format, ...serverMessages(english.plain, english.templates, format) };
}

test("desktop translations leave column, table and record names unchanged", () => {
  const { format, translateMessageArgs, translateSystemMessage } = desktopServerMessages("sk");
  assert.equal(translateSystemMessage("Review"), "Skontrolovať");
  assert.equal(translateSystemMessage("Name"), "Názov");
  const args = { caption: "Review", number: "4", table: "Name", text: "", detail2: "\nNot filled in: Name.",
    detail1: "Review in Name is not one of the allowed options." };
  assert.equal(format("server-calculated-record", translateMessageArgs(args, 0)),
    "Zmenu nemožno uložiť pre záznam „Review“ (č. 4) v tabuľke Name.\nReview v tabuľke Name nepatrí medzi povolené možnosti.\nNevyplnené: Name.");
  assert.equal(translateSystemMessage("Name in Review is too long. Maximum length: 10 characters."),
    "Name v tabuľke Review je príliš dlhé, povolených je najviac 10 znakov.");
  assert.equal(translateMessageArgs({
    detail1: "A calculated value in Review is not one of the allowed options.", columnLabelKey: "server-calculated-value",
  }, 0).detail1, "Vypočítaná hodnota v tabuľke Review nepatrí medzi povolené možnosti.");
});

test("ordinary import rule titles use the desktop language", () => {
  const { translateSystemMessage } = desktopServerMessages("sk");
  assert.equal(translateSystemMessage("value is not an allowed option"), "hodnota nie je povolená možnosť");
  assert.equal(translateSystemMessage("value is too long"), "hodnota je príliš dlhá");
  assert.equal(translateSystemMessage("value is required"), "hodnota je povinná");
});

test("calculation details name the output and translate the original reason", () => {
  const { translateSystemMessage } = desktopServerMessages("sk");
  assert.equal(translateSystemMessage("In table basket: Script execution failed for 'total': Cannot combine different currencies in 'item.price'."),
    "V tabuľke basket: Vykonanie skriptu pre „total“ zlyhalo: V stĺpci 'item.price' nemožno kombinovať rôzne meny.");
  assert.equal(translateSystemMessage("Name in Review is outside the allowed range.\nnumber too large to fit in target type"),
    "Name v tabuľke Review je mimo povoleného rozsahu.\nčíslo je pre cieľový typ príliš veľké");
});

test("stored and structured calculated failures use the same translated sentences", () => {
  for (const language of languages) {
    const { format, translateMessageArgs, translateSystemMessage } = desktopServerMessages(language);
    const reason = "Meno in Customers is too long. Maximum length: 10 characters.";
    const hidden = "This column is not on the form. Contact an administrator.";
    const option = "Meno in Customers is not one of the allowed options.";
    const invoice = "Fakturovať sa dá až po vyplnení dátumov dodania, vystavenia a splatnosti na zákazke.";
    const dates = "Datum_dodania, Datum_vystavenia, Datum_splatnosti.";
    const name = "\nCustomer full name.";
    for (const [detail1, text, detail2] of [
      [reason, "", ""], [reason, name, ""], [reason, "", "\n" + hidden], [reason, name, "\n" + hidden],
      [option, "", ""], [option, name, ""], [option, "", "\n" + hidden],
      ["", invoice, "\nNot filled in on Zakazka: " + dates],
      ["", invoice, "\nNot filled in on Zakazka: C.Faktury"],
      ["", invoice, "\n" + hidden],
      ["", "Doplňte poznámku.", "\nNot filled in: Comment."],
    ]) {
      const saved = detail1 + text + detail2;
      const translated = format("server-calculated-check", translateMessageArgs({ detail1, text, detail2 }, 0));
      assert.equal(translateSystemMessage(saved), translated);
      if (language !== "en") assert.notEqual(translated, saved);
    }
    assert.equal(format("server-calculated-check", translateMessageArgs({
      detail1: "", text: "Customer full name.", detail2: "",
    }, 0)), "Customer full name.");
    const args = { caption: "INV 2026/04", number: "4", table: "Invoices",
      detail1: "Review in Invoices is not one of the allowed options.", text: "\nExplain the change.", detail2: "\nNot filled in: Comment." };
    const record = format("server-calculated-record", translateMessageArgs(args, 0));
    const stored = "The change cannot be saved because of record “INV 2026/04” (no. 4) in Invoices.\n" + args.detail1 + args.text + args.detail2;
    assert.equal(translateSystemMessage(stored), record);
    if (language === "sk") {
      assert.equal(translateSystemMessage(invoice + "\nNot filled in on Zakazka: " + dates),
        invoice + "\nNevyplnené v tabuľke Zakazka: " + dates);
      const number = "V tabuľke Zakazka vyplňte dátum dodania (Datum_dodania) a číslo faktúry (C.Faktury). Samotné medzery nestačia.";
      assert.equal(translateSystemMessage(number + "\nNot filled in on Zakazka: C.Faktury"),
        number + "\nNevyplnené v tabuľke Zakazka: C.Faktury");
      assert.equal(translateSystemMessage("Doplňte poznámku.\nNot filled in: Comment."), "Doplňte poznámku.\nNevyplnené: Comment.");
      assert.equal(translateSystemMessage(reason), "Meno v tabuľke Customers je príliš dlhé, povolených je najviac 10 znakov.");
      assert.equal(translateSystemMessage(option), "Meno v tabuľke Customers nepatrí medzi povolené možnosti.");
      assert.equal(translateSystemMessage(hidden), "Stĺpec nie je vo formulári, obráťte sa na správcu.");
      assert.equal(record, "Zmenu nemožno uložiť pre záznam „INV 2026/04“ (č. 4) v tabuľke Invoices.\nReview v tabuľke Invoices nepatrí medzi povolené možnosti.\nExplain the change.\nNevyplnené: Comment.");
      assert.equal(translateSystemMessage("In table Polozky: Cennik → Cenniky:5 has no Cena, and Suma needs it"),
        "V tabuľke Polozky: Cennik → Cenniky:5 nemá Cena, ktoré potrebuje Suma");
      assert.equal(translateSystemMessage("Not filled in on Zakazka: Datum_dodania, Datum_splatnosti."),
        "Nevyplnené v tabuľke Zakazka: Datum_dodania, Datum_splatnosti.");
      assert.equal(translateSystemMessage("The change would violate a rule in a table you cannot access. Contact an administrator."),
        "Zmena by porušila kontrolu v tabuľke, ku ktorej nemáte prístup. Obráťte sa na správcu.");
    }
  }
});

test("an ordinary refusal of another record names it in the desktop language", () => {
  const { format, translateMessageArgs, translateSystemMessage } = desktopServerMessages("sk");
  const detail1 = "Column 'C.Karty' must be unique, and another row already has this value.";
  const expected = "Zmenu nemožno uložiť pre nový záznam v tabuľke Karty.\nStĺpec „C.Karty“ musí byť jedinečný a iný riadok už má túto hodnotu.";
  assert.equal(format("server-calculated-new", translateMessageArgs({ table: "Karty", detail1, text: "", detail2: "" }, 0)), expected);
  assert.equal(translateSystemMessage("The change cannot be saved because of a new record in Karty.\n" + detail1), expected);
});

test("a withheld name leaves the administrator as the next step", () => {
  const { format, translateMessageArgs } = desktopServerMessages("sk");
  const args = { detail1: "A calculated value in Fakturacia is not one of the allowed options.", text: "", columnLabelKey: "server-calculated-value" };
  const reason = "Vypočítaná hodnota v tabuľke Fakturacia nepatrí medzi povolené možnosti.";
  assert.equal(format("server-calculated-check", translateMessageArgs({ ...args, detail2: "\nThis column is not on the form. Contact an administrator." }, 0)),
    reason + "\nStĺpec nie je vo formulári, obráťte sa na správcu.");
  assert.equal(format("server-calculated-check", translateMessageArgs({ ...args, detail2: "\nContact an administrator." }, 0)),
    reason + "\nObráťte sa na správcu.");
});
