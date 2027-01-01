import assert from "node:assert/strict";
import test from "node:test";
import type { ColumnInfo } from "../../tables/api.ts";
import { parsePayBySquareTsv } from "./payBySquare.ts";
import { parseQrPayload } from "./qrPayloadParser.ts";
import {
  isTableQrEnabled,
  parseTableQrInputConfig,
  savedQrInputConfig,
  resolveQrScanProfile,
  selectQrTargetTable,
  serverQrMappingRecord,
} from "./qrTableConfig.ts";
import { buildRecordPayload, editedQrValues, qrSubmissionIssues, qrRecordWrites, suggestQrColumnMappings } from "./qrTableMapping.ts";

test("Pay by Square TSV parser extracts invoice payment fields cleanly", () => {
  const tsv = [
    "FA20260042", "1", "1", "124.50", "EUR", "20261220",
    "20260042", "0308", "", "", "Faktura za internet",
    "1", "SK3112000000198742637541", "GIBASKBX",
    "0", "0", "Telekom SK s.r.o.", "Bajkalska 28", "817 62 Bratislava",
  ].join("\t");
  const decoded = parsePayBySquareTsv(tsv);
  assert.ok(decoded);
  assert.equal(decoded.invoice_id, "FA20260042");
  assert.equal(decoded.amount, "124.50");
  assert.equal(decoded.currency, "EUR");
  assert.equal(decoded.due_date, "2026-12-20");
  assert.equal(decoded.variable_symbol, "20260042");
  assert.equal(decoded.constant_symbol, "0308");
  assert.equal(decoded.note, "Faktura za internet");
  assert.equal(decoded.iban, "SK3112000000198742637541");
  assert.equal(decoded.bic, "GIBASKBX");
  assert.equal(decoded.beneficiary_name, "Telekom SK s.r.o.");
  assert.equal(decoded.beneficiary_address, "Bajkalska 28, 817 62 Bratislava");

  const parsed = parseQrPayload("000A6000DUMMY", tsv);
  assert.equal(parsed.format, "pay_by_square");
  assert.equal(parsed.fields.iban, "SK3112000000198742637541");
  assert.equal(parsed.fields.amount, "124.50");
  assert.equal(parsed.fields.due_date, "2026-12-20");
});

test("QR payload parser handles SPAYD (including X-INV), EPC/SEPA, eKasa, JSON, key-value, and plain text", () => {
  const spayd = parseQrPayload(
    "SPD*1.0*ACC:CZ6508000000192000145399+GIBACZPX*AM:1250.50*CC:CZK*DT:20261231*X-VS:2026099*RN:Dodavatel%20s.r.o.*MSG:Faktura%2099*X-INV:SID%2A1.0%2AID:FA-99%2ADD:20261201%2AINI:12345678%2AVI:CZ12345678",
  );
  assert.equal(spayd.format, "spayd");
  assert.equal(spayd.fields.iban, "CZ6508000000192000145399");
  assert.equal(spayd.fields.bic, "GIBACZPX");
  assert.equal(spayd.fields.amount, "1250.50");
  assert.equal(spayd.fields.currency, "CZK");
  assert.equal(spayd.fields.due_date, "2026-12-31");
  assert.equal(spayd.fields.variable_symbol, "2026099");
  assert.equal(spayd.fields.beneficiary_name, "Dodavatel s.r.o.");
  assert.equal(spayd.fields.invoice_id, "FA-99");
  assert.equal(spayd.fields.issue_date, "2026-12-01");
  assert.equal(spayd.fields.supplier_ico, "12345678");
  assert.equal(spayd.fields.supplier_vat_id, "CZ12345678");

  const epc = parseQrPayload(
    "BCD\n002\n1\nSCT\nCOBADEFFXXX\nACME GmbH\nDE89370400440532013000\nEUR89.95\nGDDS\nRF18539007547034\nMonthly invoice",
  );
  assert.equal(epc.format, "epc_qr");
  assert.equal(epc.fields.beneficiary_name, "ACME GmbH");
  assert.equal(epc.fields.iban, "DE89370400440532013000");
  assert.equal(epc.fields.currency, "EUR");
  assert.equal(epc.fields.amount, "89.95");
  assert.equal(epc.fields.reference, "RF18539007547034");
  assert.equal(epc.fields.note, "Monthly invoice");

  const ekasa = parseQrPayload("O-7A1B2C3D4E5F60718293A4B5C6D7E8F9");
  assert.equal(ekasa.format, "ekasa");
  assert.equal(ekasa.fields.receipt_id, "O-7A1B2C3D4E5F60718293A4B5C6D7E8F9");

  const json = parseQrPayload('{"invoice_number":"2026-11","amount":42.5,"due_date":"2026-12-15"}');
  assert.equal(json.format, "json");
  assert.equal(json.fields.invoice_number, "2026-11");
  assert.equal(json.fields.amount, "42.5");
  assert.equal(json.entries.find((e) => e.key === "due_date")?.kind, "date");

  const plain = parseQrPayload("just some barcode text");
  assert.equal(plain.format, "text");
  assert.equal(plain.fields.raw_payload, "just some barcode text");
});

test("table column mapper auto-matches multilingual columns by type and name, respects saved choices, and builds payload", () => {
  const col = (name: string, declared_type: string, extra: Partial<ColumnInfo> = {}): ColumnInfo => ({
    name,
    declared_type,
    storage_type: declared_type,
    origin: "plain",
    filter_category: "editable",
    editability: "editable",
    link_target: null,
    link_mode: null,
    link_display_script: null,
    coupled_linked_columns: [],
    linked_value: null,
    script: null,
    used_by: [],
    child_reference: null,
    unique: false,
    rounded: false,
    quantity_ledger: false,
    boolean_ledger: null,
    fixed_currency: null,
    validation: null,
    carry: null,
    ...extra,
  });

  const columns: ColumnInfo[] = [
    col("dodavatel", "text"),
    col("ucet", "iban"),
    col("suma", "money"),
    col("splatnost", "date"),
    col("vs", "text"),
    col("poznamka", "text"),
    col("computed_total", "money", { editability: "read_only", origin: "script_strict" }),
    col("supplier_link", "link(suppliers)", { link_target: "suppliers" }),
  ];

  const parsed = parseQrPayload(
    "SPD*1.0*ACC:SK3112000000198742637541*AM:99.00*CC:EUR*DT:20261224*X-VS:202677*RN:ACME*MSG:Hosting",
  );
  const mapping = suggestQrColumnMappings(parsed, columns);

  assert.equal(mapping.iban, "ucet");
  assert.equal(mapping.amount, "suma");
  assert.equal(mapping.due_date, "splatnost");
  assert.equal(mapping.variable_symbol, "vs");
  assert.equal(mapping.beneficiary_name, "dodavatel");
  assert.equal(mapping.note, "poznamka");
  assert.ok(!Object.values(mapping).includes("computed_total"));
  assert.ok(!Object.values(mapping).includes("supplier_link"));

  const payload = buildRecordPayload(parsed.entries, mapping, { note: "Updated note" });
  assert.deepEqual(payload, {
    ucet: "SK3112000000198742637541",
    suma: "99.00",
    splatnost: "2026-12-24",
    vs: "202677",
    dodavatel: "ACME",
    poznamka: "Updated note",
  });

  // Server-configured field mappings take top priority over auto-matching & local choices.
  const serverConfig = parseTableQrInputConfig({
    name: "invoices",
    qr_input_config: {
      enabled: true,
      field_mappings: [
        { qr_field: 2, column_name: "poznamka" },
        { qr_field: "note", column_name: "dodavatel" },
      ],
    },
  });
  assert.equal(isTableQrEnabled({ qr_input_config: { enabled: true } }), true);
  assert.equal(isTableQrEnabled({ name: "plain" }), false);
  assert.equal(serverConfig.enabled, true);
  const serverRecord = serverQrMappingRecord(serverConfig);
  assert.deepEqual(serverRecord, { amount: "poznamka", note: "dodavatel" });

  const prioritized = suggestQrColumnMappings(parsed, columns, { amount: "suma" }, serverRecord);
  assert.equal(prioritized.amount, "poznamka");
  assert.equal(prioritized.note, "dodavatel");
});

test("the settings of a table without any QR mapping can be opened", () => {
  // Rust writes `{ "enabled": false }` then, without the list.
  assert.deepEqual(savedQrInputConfig(JSON.parse('{"enabled":false}')), { enabled: false, field_mappings: [] });
  const mapped = { enabled: true, field_mappings: [{ qr_field: "amount" as const, column_name: "suma" }] };
  assert.deepEqual(savedQrInputConfig(mapped), mapped);
});

test("QR scan page profile and target table resolution honor query params without snapping back", () => {
  assert.equal(resolveQrScanProfile("acme", "other"), "other");
  assert.equal(resolveQrScanProfile("global", "other"), "other");
  assert.equal(resolveQrScanProfile("global", ""), "global");
  assert.equal(resolveQrScanProfile("", "selected"), "selected");
  assert.equal(resolveQrScanProfile("acme", "global"), "global");
  assert.equal(resolveQrScanProfile("acme", ""), "");

  const tables = ["expenses", "invoices", "receipts"];
  // Initial pending query param selects requested table.
  assert.equal(selectQrTargetTable(tables, "", "invoices", "receipts"), "invoices");
  // Once consumed (pendingRequestedTable === null), user's manual selection stays put on refresh.
  assert.equal(selectQrTargetTable(tables, "expenses", null, "receipts"), "expenses");
  // Falls back cleanly when current selection disappears.
  assert.equal(selectQrTargetTable(tables, "deleted", null, "receipts"), "receipts");
  assert.equal(selectQrTargetTable([], "invoices", "invoices", "receipts"), "");
});

test("direct QR inserts pin only mapped overrides and keep ordinary inputs plain", () => {
  const writable = [
    { name: "Total", origin: "script_overridable", editability: "auto_editable" },
    { name: "Reference" },
    { name: "Rate", origin: "fx", editability: "auto_editable" },
    { name: "Discount", origin: "script_overridable", editability: "auto_editable" },
  ] as ColumnInfo[];
  assert.deepEqual(qrRecordWrites({ Total: "15", Reference: "A", Rate: "1.25", ReadOnly: "excluded" }, writable), {
    Total: { mode: "manual", value: "15" }, Reference: "A", Rate: { mode: "manual", value: "1.25" },
  });
});

test("QR submission separates ignored fields, required gaps and draft overwrites without counting the raw copy", () => {
  const parsed = parseQrPayload('{"name":"ACME","amount":"3"}');
  const required = [{ name: "supplier", validation: { required: true } }] as ColumnInfo[];
  const mapping = { name: "supplier", amount: "total" };
  const payload = buildRecordPayload(parsed.entries, mapping, {});
  assert.deepEqual(qrSubmissionIssues(parsed, mapping, payload, required), { missing: [], ignored: [], overwritten: [] });
  assert.deepEqual(qrSubmissionIssues(parsed, mapping, { total: "3" }, required),
    { missing: ["supplier"], ignored: ["name"], overwritten: [] });
  assert.deepEqual(qrSubmissionIssues(parsed, mapping, { total: "3" }, required, { total: "1", supplier: "ACME" }),
    { missing: [], ignored: ["name"], overwritten: ["total"] });
  assert.equal(editedQrValues(parsed, { amount: "3" }), false);
  assert.equal(editedQrValues(parsed, { amount: "" }), true);
});
