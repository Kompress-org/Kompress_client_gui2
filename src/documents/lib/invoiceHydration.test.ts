import assert from "node:assert/strict";
import test from "node:test";
import { hasInvoiceRenderFunction, linkedParentPath, pathSegments, textColumnPath } from "./invoiceHydration.ts";

test("recognizes the PDF render contract", () => {
  assert.equal(hasInvoiceRenderFunction("#let kompress_render(data) = [Invoice]"), true);
  assert.equal(hasInvoiceRenderFunction("#let invoice = (number: 1)"), false);
});

test("preserves object prefixes and trailing dots when mapping nested collection fields", () => {
  const path = "invoice.lines[].details.taxes[].adresar.tel.";
  assert.deepEqual(pathSegments(path), ["invoice", "lines[]", "details", "taxes[]", "adresar", "tel."]);
  assert.equal(linkedParentPath({ path, link: { column: "tel." } }), "invoice.lines[].details.taxes[].adresar");
});

test("extracts linked parent schema path for plain, dotted, and spaced columns", () => {
  assert.equal(linkedParentPath({ path: "adresar.tel.", link: { column: "tel." } }), "adresar");
  assert.equal(linkedParentPath({ path: 'Zakazka."C.Faktury"', link: { column: "C.Faktury" } }), "Zakazka");
  assert.equal(linkedParentPath({ path: "polozky[].Tovar.DPH %", link: { column: "DPH %" } }), "polozky[].Tovar");
  assert.equal(linkedParentPath({ path: "cislo", link: null }), null);
});

test("column completion quotes literal dots and keeps simple names readable", () => {
  assert.equal(textColumnPath("Zakazka", "C.Faktury"), 'Zakazka."C.Faktury"');
  assert.equal(textColumnPath("adresar", "tel."), 'adresar."tel."');
  assert.equal(textColumnPath("Tovar", "DPH %"), "Tovar.DPH %");
  for (const column of ["C.Faktury", "tel.", 'Ref: "a".', "DPH %"]) {
    const path = "items[]." + textColumnPath("Tovar", column);
    assert.deepEqual(pathSegments(path), ["items[]", "Tovar", column]);
    assert.equal(linkedParentPath({ path, link: { column } }), "items[].Tovar");
  }
});
