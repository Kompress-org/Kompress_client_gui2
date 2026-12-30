import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedDocument } from "../api";
import { receipt } from "./testDocument.ts";

const { alreadyExists, fileStem, numberedName, saveDocuments } = loadSource("modules/einvoicing/received/saving") as typeof import("./saving");
const { saveOriginal, StoredFile, storedFileLabels } = loadSource("modules/einvoicing/postman/saveOriginal") as typeof import("../postman/saveOriginal");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");

const stem = (supplier_name: string, document_id = "28101", provider_document_id = "p") =>
  fileStem({ id: "7", supplier_name, document_id, provider_document_id });

test("a file is named after the supplier and the number and never leaves the folder", () => {
  assert.equal(stem("Zelená Lipa s.r.o."), "Zelená Lipa s.r.o. 28101");
  assert.equal(stem("../../etc", "a/b\\c"), "-..-etc a-b-c");
  assert.equal(stem('A<b>:"c"|d?*', "1"), "A-b---c--d-- 1");
  assert.equal(stem(" Two\n lines\t", "1\u0000\u202E"), "Two lines 1");
  assert.equal(stem("", "2026/5 ..."), "2026-5");
  assert.equal(stem("Lipa", ""), "Lipa p");
  assert.equal(stem("...", "", ""), "invoice 7");
  assert.equal(stem("", "NUL"), "invoice NUL");
  assert.equal(stem("", "com1.2026"), "invoice com1.2026");
});

test("a long name stays inside the limit of a file system and keeps whole letters", () => {
  for (const supplier of ["ž".repeat(300), "😀".repeat(300)]) {
    const name = stem(supplier);
    assert.ok(new TextEncoder().encode(numberedName(name, "pdf", 999)).length <= 255);
    assert.ok(new TextDecoder().decode(new TextEncoder().encode(name)) === name && name.length > 50);
  }
});

test("a taken name is told by the number of the error and not by its words", () => {
  for (const text of ["failed to open file: File exists (os error 17)", "Súbor existuje. (os error 80)", "(os error 183)"]) assert.ok(alreadyExists(text));
  assert.ok(alreadyExists(new Error("File exists (os error 17)")));
  for (const text of ["Permission denied (os error 13)", "No space left (os error 28)", "(os error 170)", "file 17"]) assert.ok(!alreadyExists(text));
});

async function save(items: ReceivedDocument[], { files = {}, broken = "", denied = false }: { files?: Record<string, string>; broken?: string; denied?: boolean } = {}) {
  const text = (value: string) => new TextEncoder().encode(value);
  const results = await saveDocuments("global", "/folder", items, {
    api: {
      pdf: async ({ id }) => { if (id === broken) throw "The postman does not answer"; return new Uint8Array(text("pdf " + id)); },
      xml: async ({ id }) => text("xml " + id),
      write: async (_folder, name, bytes) => {
        if (denied) throw "Permission denied (os error 13)";
        if (name in files) throw "File exists (os error 17)";
        files[name] = new TextDecoder().decode(bytes);
      },
      exists: async (_folder, name) => { if (denied) throw "Permission denied (os error 13)"; return name in files; },
    },
    progress() {}, goOn: () => true,
  });
  return { files, results };
}

test("saving never overwrites a file, neither an older one nor one of the same batch, and both files of an invoice have one number", async () => {
  const { files, results } = await save([receipt({ id: "1" }), receipt({ id: "2" })], { files: { "Northwind INV-4.pdf": "mine" } });
  assert.deepEqual(files, {
    "Northwind INV-4.pdf": "mine", "Northwind INV-4 (2).pdf": "pdf 1", "Northwind INV-4 (2).xml": "xml 1",
    "Northwind INV-4 (3).pdf": "pdf 2", "Northwind INV-4 (3).xml": "xml 2",
  });
  assert.deepEqual(results.map(({ saved }) => saved.length), [2, 2]);
});

test("one file that fails keeps the other ones and says why", async () => {
  const { files, results } = await save([receipt({ id: "1", document_id: "A" }), receipt({ id: "2", document_id: "B" })], { broken: "1" });
  assert.deepEqual(Object.keys(files), ["Northwind A.xml", "Northwind B.pdf", "Northwind B.xml"]);
  assert.equal(results[0].errors.length, 1);
  assert.match(results[0].errors[0], /^PDF · /);
  assert.deepEqual(results[1].errors, []);
  const refused = await save([receipt()], { denied: true });
  assert.deepEqual([refused.results[0].saved, refused.results[0].errors], [[], ["PDF", "XML"].map(kind => `${kind} · ${translate("received-folder-denied")}`)]);
});

test("without a PDF only the XML is saved, and a document that never came is told", async () => {
  const { files, results } = await save([receipt({ copies: [{ kind: 1, state: 3 }] }), receipt({ id: "2", not_fetched: true, document_id: "" })]);
  assert.deepEqual(Object.keys(files), ["Northwind INV-4.xml"]);
  assert.deepEqual([results[0].noPdf, results[0].errors], [true, []]);
  assert.deepEqual([results[1].noPdf, results[1].errors], [false, [translate("received-not-fetched")]]);
});

test("one stored file is saved unchanged under a name of its own, and a missing proof is told", async () => {
  const written: Record<string, string> = {};
  const stored: Record<string, string> = { Inbox: "<Invoice>€</Invoice>", Evidence: "" };
  const target = { profile_name: "global", channel: "One", id: "7" };
  const keep = (file: typeof StoredFile[keyof typeof StoredFile]) => saveOriginal(file, target, fileStem(receipt()), {
    pdf: async () => new TextEncoder().encode("%PDF"), original: async source => stored[source],
    write: async (name, extension, bytes) => { written[`${name}.${extension}`] = new TextDecoder().decode(bytes); },
  });
  for (const file of [StoredFile.Pdf, StoredFile.Inbox]) await keep(file);
  assert.deepEqual({ ...written }, { "Northwind INV-4.pdf": "%PDF", "Northwind INV-4.xml": stored.Inbox });
  await assert.rejects(keep(StoredFile.Evidence), { message: translate("postman-no-evidence") });
  stored.Evidence = "{}";
  await keep(StoredFile.Evidence);
  assert.equal(written["Northwind INV-4.json"], "{}");
  for (const label of Object.values(storedFileLabels)) assert.doesNotMatch(translate(label), /⟪/);
});
