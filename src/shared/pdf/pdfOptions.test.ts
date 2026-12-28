import assert from "node:assert/strict";
import test from "node:test";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { pdfOptions } from "./pdfOptions.ts";

test("PDF assets resolve by filename and unknown resources stay offline", async () => {
  const { BinaryDataFactory } = pdfOptions({ "/fonts/sample.ttf": "data:application/octet-stream;base64,AQI=" });
  const resources = new BinaryDataFactory();
  assert.deepEqual(await resources.fetch({ filename: "sample.ttf" }), Uint8Array.of(1, 2));
  await assert.rejects(resources.fetch({ filename: "missing.ttf" }), /Missing PDF resource/);
});

test("PDF.js keeps drawing after a missing image", async () => {
  const stream = "/Missing Do\n2 w\n0 0 20 20 re S\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> /Contents 4 0 R >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let pdf = "%PDF-1.4\n";
  let xref = "xref\n0 5\n0000000000 65535 f \n";
  objects.forEach((object, index) => {
    xref += `${String(pdf.length).padStart(10, "0")} 00000 n \n`;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  pdf += `${xref}trailer\n<< /Root 1 0 R /Size 5 >>\nstartxref\n${pdf.length}\n%%EOF\n`;
  const task = getDocument({ data: new TextEncoder().encode(pdf), ...pdfOptions({}) });
  try {
    const page = await (await task.promise).getPage(1);
    const operations = await page.getOperatorList();
    assert.ok(operations.fnArray.includes(OPS.constructPath));
  } finally {
    await task.destroy();
  }
});
