# Slovak eFaktúra

Enable E-invoicing and XML in the existing profile. Under **E-invoicing → Slovak eFaktúra**, choose **Set up eFaktúra**. This creates eight tables, the Peppol UBL mapping, validation rules, a disabled sending channel and a basic editable invoice in the selected document module. Select Typst first for a Typst template. Otherwise setup uses Text. This is a new installation. A conflicting preset must be resolved separately.

The invoice tables have no dependency on orders, source columns or mappings. Write them directly, or let the server fill them from the records of your own tables.

## Invoices from your own records

A mapping says how the records of one table become invoices. It names the child table with the lines, the link from a line to its record, and a source for each invoice field: a fixed value, a column of the record, or a column behind one of its links, optionally with a translation of values to invoice codes. A field without a source is entered on review.

The server keeps mappings with the profile, by the identity of tables and columns. They survive renames, travel with profile copies and blueprints, and keep the tables and columns they use from being deleted. The server also reads the record, calculates the amounts and saves all invoice rows in one transaction. This directory only edits and displays:

| File | Contents |
| --- | --- |
| `draft.ts` | Shapes the editor works with, and hints about usable input |
| `wire.ts` | The messages of `einvoicing.proto` and their conversion to those shapes |
| `api.ts` | Calls to the server |
| `MappingEditor.tsx`, `Review.tsx`, `ErpInvoices.tsx`, `InvoiceAction.tsx` | The mapping editor, the draft review, the section on the E-invoicing page and the button on a record |
| `setup.ts`, `standard` | The blueprint of the invoice tables and the standards behind it |

Creating an invoice needs read access to every table the mapping reads, and permission to add records to `einvoices` and `einvoice_parties`. A record that already has an invoice gets another one only when the operator asks for it, for example to invoice it in parts. A deleted invoice no longer counts. The rules of the calculation are in the server's `crates/invoice-calculation`.

## Invoice structure

| Table | Rows | Contents |
| --- | --- | --- |
| `einvoices` | 1..1 | Number, dates, currency, parties, payment terms and totals |
| `einvoice_parties` | 1..1 per role | Seller (BG-4) and buyer (BG-7) snapshots |
| `einvoice_lines` | 1..n | Line quantities, prices, optional price discount, VAT and line amount (BG-25) |
| `einvoice_line_adjustments` | 0..n per line | Line allowances (BG-27) and charges (BG-28), linked by Line |
| `einvoice_adjustments` | 0..n | Document allowances (BG-20) and charges (BG-21), linked by Invoice |
| `einvoice_vat` | 1..n | Breakdown by VAT category and rate (BG-23, BR-CO-18) |
| `einvoice_payments` | 0..n | Payment instructions (BG-16) |
| `einvoice_references` | 0..n | Preceding invoices (BG-3) |

The table names and links are Kompress choices. The standards specify business terms, their XML representation and rules. Counts apply within the parent. For example, an invoice can omit payment instructions, but each payment instruction needs its own means code. Transfer codes 30 and 58 require an account. Direct debit codes 49 and 59 require a mandate reference.

## Writing the tables directly

Use a unique invoice number. Supply two party snapshots with addresses and ten-digit DIČ endpoints under scheme 0245. Use scheme 0158 for IČO when assigned. Keep IČ DPH (BT-31 or BT-48) distinct from seller tax registration (BT-32). Provide the required legal details when applicable. Supply a buyer or order reference. Use the actual issue date and supply the VAT point date when known and different. Delivery is a separate field.

Each line has its own ID within the invoice. The Line link on an adjustment targets the line record. The optional unique Line key lets imports resolve it before database IDs exist. Supply the invoice currency on each line adjustment. The net price already includes any price discount. Multiply it by the quantity divided by the price base quantity, round the product, then subtract line allowances and add line charges. Document adjustments apply once after summing lines. Each adjustment needs a reason or an applicable code. Provide percentage and base together or omit both.

| VAT | Rate | Breakdown |
| --- | --- | --- |
| S | Positive | Standard rated, no exemption reason |
| Z | Zero | Zero rated, no exemption reason |
| E | Zero | Supply an applicable exemption reason or code. The draft editor asks for text. |
| AE | Zero | Reverse charge. Include “prenesenie daňovej povinnosti” and buyer identification. The draft uses VATEX-EU-AE. |
| O | Omitted | Outside scope of VAT. Use alone without VAT IDs and provide a reason or VATEX-EU-O. |

A direct writer supplies declared amounts and VAT breakdown rows. The outgoing review recalculates totals and checks the rendered XML independently of the draft calculation. It blocks inconsistent values before issuance or sending. It does not update stored rows. A positive balance requires a due date or terms. The balance equals tax-inclusive total less prepaid amount plus signed rounding. Omit optional amounts with no value. Explicit zero is preserved. For non-EUR invoices supply a separate VAT total in EUR using the applicable conversion.

Open **Documents** to edit the visual layout and review the XML. Keep all bound fields in the template. Configure and test the sending channel separately. The scope is ordinary domestic type 380 invoices between Slovak parties. Credit notes, corrections, cross-border supplies, attachments and tax representatives are outside this preset. The calculation uses currencies with at most two decimal places. It cannot infer whether a party is VAT registered or which legal basis applies.

## Source data

The [Financial Administration workbook v1.13](https://web.archive.org/web/20261202040706id_/https://www.financnasprava.sk/_img/pfsedit/Dokumenty_PFS/Podnikatelia/Dan_z_pridanej_hodnoty/efaktura/2026/2026.10.29_Peppol_Bis3_v1_13.xlsx) has 226 data rows in the visible validation sheet. Column M gives the term ID, P the workbook count and R the Slovak legal obligation. Q is marked for exclusion. The importer retains missing P values on BT-5 through BT-7, the single `0` on BT-25 and repeated identifiers. The published [Peppol invoice binding](https://docs.peppol.eu/poacc/billing/3.0/syntax/ubl-invoice/tree/) determines XML nesting, ordering and per-parent counts. For instance, each preceding invoice needs an ID, and BT-23 is supplied by the preset even though the workbook lists no extra Slovak obligation.

The source files in `standard` cover the full reference material for counts and obligations. The fields selected in `standard/invoice.ts` define the supported inputs. The server checks drafts in `crates/invoice-calculation` and validates outgoing values again in `incoming_invoice.rs` and `incoming_invoice/outgoing.rs`. Validation of the issued payload still needs the applicable XSD and Schematron rules and the provider.

To refresh the generated data, use the [OpenPeppol 3.0.22 source archive](https://github.com/OpenPEPPOL/peppol-bis-invoice-3/archive/refs/tags/3.0.22.zip) and the [original Slovak workbook](https://www.financnasprava.sk/_img/pfsedit/Dokumenty_PFS/Podnikatelia/Dan_z_pridanej_hodnoty/efaktura/2026/2026.10.29_Peppol_Bis3_v1_13.xlsx). Run from this directory. The importer checks the release revision and workbook checksum. Review both pins and the rule changes when updating the sources.

```sh
python3 standard/import_standard.py 3.0.22.zip 2026.10.29_Peppol_Bis3_v1_13.xlsx
```

## Verification

The standalone test in `standard/standalone.test.ts` exports the generated blueprint and independent sample rows. The Kompress repository includes the complete procedure, source links and expected results in `peppol-validator/tests/standalone_invoices.md`. This includes the server XML writer, outgoing review, UBL schema and both pinned releases of the official rules.

For separate submodule worktrees, set `KOMPRESS_SK_PRESET` to the server's Slovak preset JSON and `KOMPRESS_ROOT` to the Kompress repository. To verify both document bindings from the desktop repository, run the focused tests below.

```sh
node --experimental-strip-types --test --test-name-pattern='binds every XML source|the Slovak workbook is distinct' src/modules/einvoicing/erp/erp.test.ts
```
