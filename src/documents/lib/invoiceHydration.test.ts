import assert from "node:assert/strict";
import test from "node:test";
import { attachmentMapping, attachableField, changedList, hasInvoiceRenderFunction, linkedParentPath, matchesSavedTables, matchTextTemplateTables, pathSegments, profileTypstSample, startTables, textColumnCompletion, textColumnPath, textSourceRoute, textTemplateAttachment } from "./invoiceHydration.ts";

test("profile Typst preview uses nested table fields and one example per list", () => {
  const fields = ['Orders."Order.No"', "Orders.Buyer.Name", "items[].Lines.Price", "items[].Lines.Quantity", "items[].tax[].Rates.VAT"];
  assert.deepEqual(JSON.parse(profileTypstSample(fields)), {
    Orders: { "Order.No": "Order.No", Buyer: { Name: "Name" } },
    items: [{ Lines: { Price: "Price", Quantity: "Quantity" }, tax: [{ Rates: { VAT: "VAT" } }] }],
  });
});

test("recognizes the PDF render contract", () => {
  assert.equal(hasInvoiceRenderFunction("#let kompress_render(data) = [Invoice]"), true);
  assert.equal(hasInvoiceRenderFunction("#let invoice = (number: 1)"), false);
});

const column = (name: string, linkTarget?: string) => ({ name, fieldType: linkTarget ? `link(${linkTarget})` : "text", linkTarget });
const orders = { profileName: "shop", name: "Zakazka", columns: [column("C.Faktury"), column("Odberatel", "Adresar")] };
const goods = { profileName: "shop", name: "Tovar", columns: [column("PocetMJ"), column("C.Karty", "Karta")] };
const fields = ['Zakazka."C.Faktury"', "items[].Tovar.PocetMJ"];

test("both invoice layouts use the same order, goods and rates including shared linked fields", () => {
  const tables = [
    orders, { ...goods, columns: [...goods.columns, column("C.Zakazky", "Zakazka")] },
    { profileName: "shop", name: "DPH_zakazky", columns: [column("Zakazka", "Zakazka"), column("Sadzba")] },
    { profileName: "global", name: "Adresar", columns: [column("Nazov"), column("Stat")] },
    { profileName: "shop", name: "Karta", columns: [column("Tovar"), column("C.Karty")] },
  ];
  const domestic = [...fields, "Zakazka.Odberatel.Nazov", 'items[].Tovar."C.Karty".Tovar',
    'items[].Tovar."C.Karty"."C.Karty"', "rates[].DPH_zakazky.Sadzba"];
  for (const layout of [domestic, [...domestic, "Zakazka.Odberatel.Stat"]]) {
    const match = matchTextTemplateTables(layout, "shop", tables);
    assert.equal(match.kind, "existing");
    assert.deepEqual(textTemplateAttachment(match, {}), {
      root_table: "Zakazka",
      lists: [
        { collection_path: "items[]", table_name: "Tovar", parent_link: "C.Zakazky" },
        { collection_path: "rates[]", table_name: "DPH_zakazky", parent_link: "Zakazka" },
      ],
    });
  }
});

test("a list without a link names both tables and the affected list", () => {
  assert.deepEqual(matchTextTemplateTables(fields, "shop", [orders, goods]),
    { kind: "noLink", scope: "items[]", table: "Tovar", parent: "Zakazka" });
});

test("two links require a choice for each list even when both read the same table", () => {
  const lines = { ...goods, columns: [...goods.columns, column("First", "Zakazka"), column("Last", "Zakazka")] };
  const match = matchTextTemplateTables([...fields, "other[].Tovar.PocetMJ"], "shop", [orders, lines]);
  assert.equal(match.kind, "existing");
  assert.equal(textTemplateAttachment(match, {}), undefined);
  assert.equal(textTemplateAttachment(match, { "items[]": "First", "other[]": "C.Karty" }), undefined);
  assert.deepEqual(textTemplateAttachment(match, { "items[]": "First", "other[]": "Last" })?.lists.map((list) => list.parent_link),
    ["First", "Last"]);
});

test("an unknown name after a valid column is not a second table", () => {
  for (const path of ["poznamka", "Tovar.Unknown", "items[].poznamka"]) {
    assert.deepEqual(matchTextTemplateTables([...fields, path], "shop", [orders, goods]), { kind: "unknown", path });
  }
});

test("a field that is only a link names the column to use instead", () => {
  const through = (name: string, link: string, source: string, linkTarget?: string) =>
    ({ ...column(name, linkTarget), linkedValue: { link_column: link, source_column: source } });
  const tables = [
    { ...orders, columns: [...orders.columns, through("Firma", "Odberatel", "Firma", "Register")] },
    { ...goods, columns: [...goods.columns, column("C.Zakazky", "Zakazka"),
      through("Tovar", "C.Karty", "Tovar"), through("Odberatel", "C.Zakazky", "Odberatel", "Adresar")] },
    { profileName: "shop", name: "Karta", columns: [column("Tovar")] },
    { profileName: "shop", name: "Adresar", rowDisplay: ["Firma", "Nazov"], columns: [column("Firma", "Register"), column("Nazov")] },
  ];
  for (const [path, use] of [
    ["Zakazka.Firma", "Zakazka.Odberatel.Nazov"],
    ["Zakazka.Odberatel", "Zakazka.Odberatel.Nazov"],
    ["Zakazka.Odberatel.Firma", ""],
    ["Tovar.Odberatel", 'Tovar."C.Zakazky".Odberatel.Nazov'],
    ['Tovar."C.Karty"', ""],
  ]) {
    const field = path.startsWith("Tovar") ? `items[].${path}` : path;
    assert.deepEqual(matchTextTemplateTables([...fields, field], "shop", tables), { kind: "link", path, use });
  }
  assert.equal(matchTextTemplateTables([...fields, "items[].Tovar.Tovar"], "shop", tables).kind, "existing");
});

test("a name goes on after a shown link and through a module table, but does not start there", () => {
  const shown = { ...column("Firma", "register"), linkedValue: { link_column: "Odberatel", source_column: "Firma" } };
  const tables = [
    { ...orders, columns: [...orders.columns, shown, column("Lost", "Missing")] },
    { ...goods, columns: [...goods.columns, column("C.Zakazky", "Zakazka")] },
    { profileName: "global", name: "Adresar", columns: [column("Nazov"), column("Firma", "register")] },
    { profileName: "global", name: "register", linkOnly: true, columns: [column("name"), column("country", "countries")] },
    { profileName: "global", name: "countries", linkOnly: true, columns: [column("code")] },
  ];
  for (const path of ["Zakazka.Firma.name", "Zakazka.Firma.country.code", "Zakazka.Odberatel.Firma.name", "items[].Tovar.\"C.Zakazky\".Firma.name"]) {
    assert.equal(matchTextTemplateTables([...fields, path], "shop", tables).kind, "existing", path);
  }
  for (const path of ["register.name", "Zakazka.Firma.missing", "Zakazka.Lost.name"]) {
    assert.deepEqual(matchTextTemplateTables([...fields, path], "shop", tables), { kind: "unknown", path });
  }
  assert.deepEqual(matchTextTemplateTables([...fields, "Zakazka.Firma.country"], "shop", tables),
    { kind: "link", path: "Zakazka.Firma.country", use: "" });

  // Every finished name the editor offers can be attached. A link is offered only with a dot after it.
  assert.deepEqual(textColumnCompletion(tables, "Zakazka.")?.columns.map((item) => item.name), ["C.Faktury", "Odberatel.", "Firma."]);
  assert.deepEqual(textColumnCompletion(tables, "Zakazka.Firma.country.")?.columns, [{ name: "code", path: "Zakazka.Firma.country.code", target: "" }]);
  const attachment = { root_table: "Zakazka", lists: [{ collection_path: "items[]", table_name: "Tovar", parent_link: "C.Zakazky" }] };
  const starts = (list: string) => startTables(tables, "shop", attachment, list).map((table) => table.name);
  assert.deepEqual(starts(""), ["Zakazka"]);
  assert.deepEqual(starts("items[]"), ["Tovar"]);
  assert.deepEqual(starts("added[]"), ["Tovar"]);
  assert.deepEqual(startTables(tables, "shop").map((table) => table.name), ["Zakazka", "Tovar", "Adresar"]);
  const start = startTables(tables, "shop", attachment);
  assert.ok(attachableField(tables, "shop", start, "Zakazka.Firma.name"));
  for (const path of ["Zakazka.Firma", "Tovar.PocetMJ", "poznamka"]) assert.ok(!attachableField(tables, "shop", start, path));
});

test("a year attaches its text to the shared invoice tables, other shared tables stay closed", () => {
  const shared = (name: string, links: ReturnType<typeof column>[], issued?: "main" | "list") =>
    ({ profileName: "global", name, issued, columns: [column("Name"), ...links] });
  const tables = [
    shared("einvoices", [column("Seller", "einvoice_adresar")], "main"), shared("einvoice_lines", [column("Invoice", "einvoices")], "list"),
    shared("einvoice_line_properties", [column("Line", "einvoice_lines")], "list"), shared("einvoice_adresar", []), orders,
  ];
  const paths = ["einvoices.Seller.Name", "items[].einvoice_lines.Name", "items[].properties[].einvoice_line_properties.Name"];
  const match = matchTextTemplateTables(paths, "shop", tables);
  assert.equal(match.kind, "existing");
  const attachment = textTemplateAttachment(match, {});
  assert.deepEqual(attachment, { root_table: "einvoices", lists: [
    { collection_path: "items[]", table_name: "einvoice_lines", parent_link: "Invoice" },
    { collection_path: "items[].properties[]", table_name: "einvoice_line_properties", parent_link: "Line" },
  ] });
  assert.deepEqual(startTables(tables, "shop", attachment, "items[]").map((table) => table.name), ["einvoice_lines"]);
  assert.deepEqual(matchTextTemplateTables(["einvoice_adresar.Name"], "shop", tables), { kind: "shared", table: "einvoice_adresar", path: "einvoice_adresar.Name" });
  // A document belongs to the invoice, never to one of its lines.
  for (const path of ["einvoice_lines.Name", "items[].einvoices.Name"]) {
    assert.deepEqual(matchTextTemplateTables([path], "shop", tables), { kind: "unknown", path });
  }
  // The year's own table comes first.
  const own = { profileName: "shop", name: "einvoices", columns: [column("Mine")] };
  assert.equal(matchTextTemplateTables(["einvoices.Mine"], "shop", [...tables, own]).kind, "existing");
  assert.equal(matchTextTemplateTables(["einvoices.Mine"], "other", [...tables, own]).kind, "unknown");
});

test("unrelated names and invalid linked fields keep the new tables path available", () => {
  assert.deepEqual(matchTextTemplateTables([fields[0]], "shop", [orders], ["items[]"]),
    { kind: "unknown", path: "items[]" });
  assert.deepEqual(matchTextTemplateTables([fields[0], "Tovar.PocetMJ"], "shop", [orders, goods]),
    { kind: "mixed", path: "Tovar.PocetMJ", table: "Zakazka" });
  const path = "Zakazka.Odberatel.Unknown";
  assert.deepEqual(matchTextTemplateTables([path], "shop", [orders, { name: "Adresar", profileName: "global", columns: [column("Name")] }]),
    { kind: "unknown", path });
});

test("a replacement file keeps its saved link and cannot redirect a list", () => {
  const lines = { ...goods, columns: [...goods.columns, column("A", "Zakazka"), column("B", "Zakazka")] };
  const match = matchTextTemplateTables([...fields, "added[].Tovar.PocetMJ"], "shop", [orders, lines]);
  assert.equal(match.kind, "existing");
  const list = { collection_path: "items[]", table_name: "Tovar", parent_link: "B" };
  const saved = { root_table: "Zakazka", lists: [list] };
  assert.ok(matchesSavedTables(match, saved));
  assert.equal(textTemplateAttachment(match, {}, saved), undefined);
  assert.deepEqual(textTemplateAttachment(match, { "items[]": "A", "added[]": "A" }, saved)?.lists,
    [list, { ...list, collection_path: "added[]", parent_link: "A" }]);
  const other = { ...saved, lists: [{ ...list, table_name: "Other" }] };
  assert.ok(!matchesSavedTables(match, other));
  assert.deepEqual(changedList(match, other), { scope: "items[]", table: "Tovar", saved: "Other" });
  assert.equal(changedList(match, saved), undefined);
  assert.ok(!matchesSavedTables(match, { ...saved, lists: [{ ...list, parent_link: "Missing" }] }));
});

test("linked completion follows only declared targets and quotes each selected name", () => {
  const tables = [
    { name: "Zakazka", columns: [
      { name: "Buyer.Id", fieldType: "link(Adresar)", linkTarget: "Adresar" },
      { name: "Name", fieldType: "text" },
    ] },
    { name: "Adresar", columns: [{ name: "Country", fieldType: "link(Countries)", linkTarget: "Countries" }] },
    { name: "Countries", columns: [{ name: "C.Name", fieldType: "text" }] },
  ];
  const prefix = 'Zakazka."Buyer.Id".Country';
  const completion = textColumnCompletion(tables, prefix + ".");
  assert.equal(completion?.table.name, "Countries");
  assert.equal(completion?.prefix, prefix);
  const path = textColumnPath(prefix, "C.Name");
  const route = textSourceRoute(tables, path);
  assert.equal(route?.kind, "linked");
  if (route?.kind !== "linked") return;
  assert.deepEqual(route.steps.map((step) => step.target.name), ["Adresar", "Countries"]);
  assert.equal(route.column, "C.Name");
  assert.equal(linkedParentPath({ path: "items[]." + path, relative: path, link: route }), "items[].Zakazka");
  assert.equal(textSourceRoute(tables, "Zakazka.Name.Country")?.kind, "invalid");
  assert.equal(textSourceRoute(tables, prefix + ".Unknown")?.kind, "invalid");
  assert.equal(textSourceRoute(tables, "invoice.details.number"), null);
});

test("preserves object prefixes and trailing dots when mapping nested collection fields", () => {
  const path = "invoice.lines[].details.taxes[].adresar.tel.";
  assert.deepEqual(pathSegments(path), ["invoice", "lines[]", "details", "taxes[]", "adresar", "tel."]);
  assert.equal(linkedParentPath({ path, relative: "adresar.tel.", link: { table: "adresar" } }), "invoice.lines[].details.taxes[].adresar");
});

test("extracts linked parent schema path for plain, dotted, and spaced columns", () => {
  assert.equal(linkedParentPath({ path: "adresar.tel.", relative: "adresar.tel.", link: { table: "adresar" } }), "adresar");
  assert.equal(linkedParentPath({ path: 'Zakazka."C.Faktury"', relative: 'Zakazka."C.Faktury"', link: { table: "Zakazka" } }), "Zakazka");
  assert.equal(linkedParentPath({ path: "polozky[].Tovar.DPH %", relative: "Tovar.DPH %", link: { table: "Tovar" } }), "polozky[].Tovar");
  assert.equal(linkedParentPath({ path: "cislo", relative: "cislo", link: null }), null);
});

test("column completion quotes literal dots and keeps simple names readable", () => {
  assert.equal(textColumnPath("Zakazka", "C.Faktury"), 'Zakazka."C.Faktury"');
  assert.equal(textColumnPath("adresar", "tel."), 'adresar."tel."');
  assert.equal(textColumnPath("Tovar", "DPH %"), "Tovar.DPH %");
  for (const column of ["C.Faktury", "tel.", 'Ref: "a".', "DPH %"]) {
    const path = "items[]." + textColumnPath("Tovar", column);
    assert.deepEqual(pathSegments(path), ["items[]", "Tovar", column]);
    assert.equal(linkedParentPath({ path, relative: textColumnPath("Tovar", column), link: { table: "Tovar" } }), "items[].Tovar");
  }
});

test("mapped templates share existing tables, nested lists and linked fields without creating columns", () => {
  const tables = [
    orders,
    { ...goods, columns: [...goods.columns, column("Order", orders.name)] },
    { profileName: "shop", name: "Tax", columns: [column("Line", goods.name), column("rate")] },
    { profileName: "global", linkOnly: true, name: "Adresar", columns: [column("Firma")] },
  ];
  const paths = ["invoice.number", "customer", "items[].quantity", "items[].tax[].rate"];
  const first = attachmentMapping(paths, tables, "shop", {}, "Zakazka");
  assert.equal(first.mapping, undefined);
  const choices: Record<string, string> = {};
  for (const [label, target] of [
    ["invoice.number", "C.Faktury"], ["customer", "Odberatel → Adresar.Firma"], ["items[].quantity", "PocetMJ"],
  ]) {
    const control = first.controls.find(item => item.label === label)!;
    choices[control.key] = control.options.find(item => item.label === target)!.value;
  }
  const plan = attachmentMapping(paths, tables, "shop", choices, "Zakazka").mapping!;
  assert.deepEqual(plan.tables, []);
  assert.deepEqual(plan.existingTables, { root_table: "Zakazka", lists: [
    { collection_path: "items[]", table_name: "Tovar", parent_link: "Order" },
    { collection_path: "items[].tax[]", table_name: "Tax", parent_link: "Line" },
  ] });
  assert.deepEqual(plan.fieldBindings.map(item => item.column_name), ["C.Faktury", "Odberatel", "PocetMJ", "rate"]);
  assert.equal(plan.fieldBindings[1].source_table_name, "Adresar");
  assert.equal(plan.fieldBindings[1].source_column_name, "Firma");
  assert.equal(attachmentMapping(paths, tables, "shop", choices, "Tovar").mapping, undefined);
});

test("manual attachment requires a parent link choice and never offers unrelated global tables", () => {
  const lines = { ...goods, columns: [...goods.columns, column("first", orders.name), column("second", orders.name)] };
  const tables = [orders, lines, { ...orders, name: "Other", profileName: "global" }];
  const first = attachmentMapping(fields, tables, "shop", {}, orders.name);
  assert.equal(first.mapping, undefined);
  assert.deepEqual(first.controls[0].options.map(option => option.value), ["Zakazka", "Tovar"]);
  const link = first.controls.find(item => item.label === "Tovar → Zakazka")!;
  const selected = attachmentMapping(fields, tables, "shop", { [link.key]: "second" }, orders.name);
  assert.equal(selected.mapping?.existingTables.lists[0].parent_link, "second");
  assert.equal(attachmentMapping(fields, tables, "shop", { [link.key]: "missing" }, orders.name).mapping, undefined);
});
