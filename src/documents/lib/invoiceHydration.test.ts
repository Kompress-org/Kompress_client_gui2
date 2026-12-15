import assert from "node:assert/strict";
import test from "node:test";
import { hasInvoiceRenderFunction, linkedParentPath, pathSegments, textColumnCompletion, textColumnPath, textSourceRoute } from "./invoiceHydration.ts";

test("recognizes the PDF render contract", () => {
  assert.equal(hasInvoiceRenderFunction("#let kompress_render(data) = [Invoice]"), true);
  assert.equal(hasInvoiceRenderFunction("#let invoice = (number: 1)"), false);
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
