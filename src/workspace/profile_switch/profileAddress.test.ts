import assert from "node:assert/strict";
import test from "node:test";
import { addressForNewProfile } from "./profileAddress.ts";

const next = (address: string) => {
  const { pathname, search } = new URL(address, "https://example.test");
  return addressForNewProfile({ pathname, search });
};

test("another profile drops what the address says about the old one", () => {
  assert.equal(next("/qr-scan?profile=2025&table=Bills"), "/qr-scan");
  assert.equal(next("/documents?profile=2025&document=42&draft=1"), "/documents");
  assert.equal(next("/documents?lookup=1&profile=2025&table=Bills&record=7"), "/documents");
  assert.equal(next("/logic?profile=2025&table=Bills&column=total"), "/logic");
  assert.equal(next("/a-later-page?profile=2025&anything=1"), "/a-later-page");
});

test("Templates stay open without the template and invoice of the old profile", () => {
  assert.equal(next("/documents?section=templates&profile=2025&editTemplate=A&reviewInvoice=7&invoiceTable=Invoices"), "/documents?section=templates");
});

test("Admin, Accounting and Analytics always start again, other addresses stay", () => {
  assert.equal(next("/admin"), "/admin");
  assert.equal(next("/accounting?period=3&view=journal"), "/accounting");
  assert.equal(next("/analytics"), "/analytics");
  assert.equal(next("/documents?section=templates"), undefined);
  assert.equal(next("/record?view=form"), undefined);
});
