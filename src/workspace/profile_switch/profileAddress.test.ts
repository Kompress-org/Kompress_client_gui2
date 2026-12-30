import assert from "node:assert/strict";
import test from "node:test";
import { addressForNewProfile, staleAddress } from "./profileAddress.ts";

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

test("Admin, Accounting, Analytics and Connect tables always start again, other addresses stay", () => {
  assert.equal(next("/admin"), "/admin");
  assert.equal(next("/accounting?period=3&view=journal"), "/accounting");
  assert.equal(next("/analytics"), "/analytics");
  assert.equal(next("/connect-tables?connection=bank&source=7"), "/connect-tables");
  assert.equal(next("/documents?section=templates"), undefined);
  assert.equal(next("/record?view=form"), undefined);
});

test("Back does not return to an address of the profile the person left", () => {
  const back = (address: string, before: string | undefined, selected: string) => {
    const { pathname, search } = new URL(address, "https://example.test");
    return staleAddress({ pathname, search }, before, selected);
  };
  assert.equal(back("/documents?profile=2025&document=42", "2025", "2026"), "/documents");
  assert.equal(back("/connect-tables?connection=bank&source=7", "2025", "2026"), "/connect-tables");
  assert.equal(back("/accounting", "2025", "2026"), undefined, "nothing to drop");
  assert.equal(back("/home", "2025", "2026"), undefined);
  // Looking at another profile without selecting it, and coming back to it.
  assert.equal(back("/admin?profile=2025&table=Bills", "2026", "2026"), undefined);
  // The person switched to the profile this address shows.
  assert.equal(back("/accounting?profile=2025&period=3", "2026", "2025"), undefined);
  assert.equal(back("/documents?profile=2025", undefined, "2026"), undefined, "not shown before");
});
