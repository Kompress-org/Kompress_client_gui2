import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import * as singleEntry from "./singleEntryAccounting.ts";

const entry: singleEntry.JournalEntry = {
  id: "9007199254740993", period_id: "1", booked_on: "2026-10-01", document_number: "0000123", description: "Payment",
  kind: singleEntry.EntryKind.Receipt, cash_account_id: "2", amount: "100.01", amount_eur: "100.01",
  exchange_rate: "1", exchange_rate_evidence: "", allocations: [{ category: singleEntry.TaxCategory.ProductsAndServices, amount_eur: "100.01" }],
  transfer_reference: "", reverses_entry_id: "", obligation_id: "", source: null, created_at: "2026-10-01T12:00:00Z",
};

test("single-entry contracts preserve exact identifiers, decimals and document references", () => {
  const parsed = singleEntry.parseJournalEntry(entry);
  assert.equal(parsed.id, "9007199254740993");
  assert.equal(parsed.document_number, "0000123");
  assert.equal(parsed.amount_eur, "100.01");
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, id: 9007199254740993 }));
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, amount_eur: 100.01 }));
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, id: "9223372036854775808" }));
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, amount_eur: "0.001" }));
});

test("single-entry boundaries reject unknown states and incomplete source identities", () => {
  for (const kind of [0, 999, "1"]) assert.throws(() => singleEntry.parseJournalEntry({ ...entry, kind }));
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, source: { table_id: "1", record_id: "2" } }));
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, allocations: [{ category: 999, amount_eur: "100.01" }] }));
  assert.throws(() => singleEntry.parseWorkspace({ periods: [], cash_accounts: [], entries: [], obligations: [], register_items: [] }));
});

test("single-entry dates stay canonical at the response boundary", () => {
  for (const booked_on of ["01-10-2026", "2026-02-30", "2026-13-01"]) {
    assert.throws(() => singleEntry.parseJournalEntry({ ...entry, booked_on }));
  }
  assert.equal(singleEntry.parseJournalEntry({ ...entry, booked_on: "2024-02-29" }).booked_on, "2024-02-29");
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, created_at: "2026-10-01 12:00" }));
});

test("single-entry client enum values match the protobuf contract", () => {
  const proto = readFileSync(new URL("../../../common/proto/single_entry_accounting.proto", import.meta.url), "utf8");
  for (const [, name, body] of proto.matchAll(/enum (\w+)\s*\{([^}]+)\}/g)) {
    const exported = (singleEntry as Record<string, unknown>)[name] as Record<string, number>;
    assert.ok(exported, name);
    const prefix = name.replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase() + "_";
    const expected = Object.fromEntries([...body.matchAll(/(\w+)\s*=\s*(\d+)\s*;/g)].filter(([, , value]) => value !== "0").map(([, field, value]) => {
      const key = field.slice(prefix.length).toLowerCase().split("_").map((part) => part[0].toUpperCase() + part.slice(1)).join("");
      return [key, Number(value)];
    }));
    assert.deepEqual(exported, expected, name);
  }
});

test("every single-entry RPC has a typed Tauri command and a client API call", () => {
  const proto = readFileSync(new URL("../../../common/proto/single_entry_accounting.proto", import.meta.url), "utf8");
  const bridge = readFileSync(new URL("../../src-tauri/src/commands/single_entry_accounting.rs", import.meta.url), "utf8");
  const commands = readFileSync(new URL("../../src-tauri/src/lib.rs", import.meta.url), "utf8");
  const api = readFileSync(new URL("../api/tauri.ts", import.meta.url), "utf8");
  for (const [, method, request, response] of proto.matchAll(/rpc (\w+)\((\w+)\) returns \((\w+)\);/g)) {
    const command = "single_entry_" + method.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
    assert.ok(bridge.includes(`pub async fn ${command}(`), command);
    assert.ok(bridge.includes(`payload: api::${request}`), request);
    assert.ok(bridge.includes(`Result<api::${response}, String>`), response);
    assert.ok(commands.includes(`commands::single_entry_accounting::${command}`), command);
    assert.ok(api.includes(`singleEntry${method}: (payload: singleEntry.${request})`), method);
    assert.ok(api.includes(`.then(singleEntry.parse${response})`), response);
  }
});
