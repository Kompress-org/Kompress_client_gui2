# Create a Slovak eFaktúra from an order

## One-time setup

1. Enable E-invoicing and XML in the existing profile. Select Typst first if the profile should use Typst. The setup uses Text when no document module is selected.
2. Open **E-invoicing → Set up ERP invoicing**. This applies the Slovak preset with document bindings in a single blueprint import. Use it on a profile without the standalone Slovak preset. The blueprint planner rejects conflicting tables. This setup does not migrate existing invoice data.
3. Choose the order table and its line table. Choose the column on each line that links to its order. Save one mapping per source table. Administrators can use **Suggest Zakazka and Tovar mappings** to start with the Rok 2017 columns.
4. Set seller details, payment instructions, currency, unit and VAT category where appropriate. Each field can read a column, follow one link, take a fixed value or be entered during review. Set the currency before loading lines. If a translation list is configured, every nonempty source value needs a match. For example, map `ks` to `H87` for individual pieces.
5. Connect and test the digital postman separately. The new channel starts disabled. A draft can be saved without a provider.

For Rok 2017, confirm that `JPC` is the net price per invoiced unit. The suggestion reads the buyer name from `Odberatel → Nazov`. Verify the buyer's DIČ before sending. Supply a buyer or purchase order reference. The internal order number may differ from the buyer's reference.

## How to read the mapping

The mapping shows each Peppol business term (BT), its XML cardinality and the Slovak legal requirement. Counts apply within the parent. A star means the current workflow needs a value for that row. For example, payment instructions (BG-16) occur `0..n` times, with one payment means code (BT-81) in each instruction. The setup omits an empty payment group. A transfer with code 30 or 58 needs BT-84. Direct debits 49 and 59 need BT-89.

| Table | Rows per invoice | Contents |
| --- | --- | --- |
| `einvoices` | 1..1 | Header, seller and buyer links, dates, currency, terms and totals |
| `einvoice_parties` | 1..1 per role | Seller (BG-4) and buyer (BG-7) snapshots |
| `einvoice_references` | 0..n | Preceding invoices (BG-3) |
| `einvoice_payments` | 0..n | Payment instructions (BG-16) |
| `einvoice_lines` | 1..n | Invoice lines (BG-25) |
| `einvoice_adjustments` | 0..n | Document allowances (BG-20) and charges (BG-21) |
| `einvoice_vat` | 1..n | VAT breakdowns (BG-23), required by BR-CO-18 |

The names and physical tables are Kompress implementation choices. The source mapping can populate one payment instruction and one preceding invoice from the order. Add further rows during review. The same saved fields feed both the selected document renderer and UBL.

Both Slovak parties need a street, city, postcode and country. Map the ten digits of DIČ to Tax ID. The XML endpoint uses scheme `0245`. Provide IČO when assigned (scheme `0158`), IČ DPH when assigned and the seller’s legal form and registration details where applicable. This profile requires the seller’s IČ DPH for S and Z. It cannot determine registration status from a missing value.

Use the actual issue date. Enter BT-7 if the VAT point date is known and differs from the issue date. When delivery differs from issue, the review asks for confirmation of the VAT point date. A confirmed date equal to issue is omitted. Delivery (BT-72) remains independent.

For a positive balance, enter a due date or payment terms. The balance equals tax-inclusive total less paid amount plus signed rounding. Supply the separate EUR VAT amount for non-EUR invoices using the applicable conversion rate. This becomes BT-111 in the second TaxTotal and stays out of the invoice-currency sums.

## Daily use

Open a saved order and choose **Create eFaktúra**. Alternatively, select the source and enter its record ID in E-invoicing. Review the copied lines and parties, fill missing values, and adjust quantities or add a discount or charge. Verify the line count against the order, especially immediately after editing lines. The list comes from the current search index. Reload after any source change.

**Save invoice draft** writes the header, two party snapshots, the selected lines, adjustments and VAT breakdown in one transaction. Follow **Documents** to check and issue the revision with XML. Keep all bound fields when editing the layout. The existing document workflow validates the issued XML before dispatch through the configured provider.

This workflow covers ordinary domestic type 380 invoices with positive quantities, nonnegative net unit prices, VAT categories S and Z, and fixed document discounts or charges. It accepts a paid amount and payable rounding. The native money converter supports currencies with at most two decimal places. Other VAT regimes, tax representatives, line allowances, attachments and credit notes are outside this workflow. An invoice number is mapped or entered and must be unique in the invoice table. Multiple invoices can reference one order. The workflow does not track the remaining quantity available to invoice.

## Access and storage

The profile stores mapping rows in `einvoice_sources`. Grant users read access and restrict writes to administrators. Mappings are profile data, so exporting table definitions alone does not export the mappings.

Draft creation uses ordinary read access to source records and linked fields, plus read and import access to the invoice tables. The existing import API allows one staging session per user and profile. Avoid simultaneous imports for that user and profile across devices. The desktop refuses a draft save while its local import job is running.

## Source data

The [Financial Administration workbook v1.13](https://web.archive.org/web/20261202040706id_/https://www.financnasprava.sk/_img/pfsedit/Dokumenty_PFS/Podnikatelia/Dan_z_pridanej_hodnoty/efaktura/2026/2026.10.29_Peppol_Bis3_v1_13.xlsx) has 226 data rows in the visible validation sheet. Column M gives the term ID, P the workbook count and R the Slovak legal obligation. Q is marked for exclusion. The importer retains missing P values on BT-5 through BT-7, the single `0` on BT-25 and repeated identifiers. The published [Peppol invoice binding](https://docs.peppol.eu/poacc/billing/3.0/syntax/ubl-invoice/tree/) determines XML nesting, ordering and per-parent counts. For instance, each preceding invoice needs an ID, and BT-23 is supplied by the preset even though the workbook lists no extra Slovak obligation.

The source files in `standard` cover the full reference material for counts and obligations. The fields selected in `standard/invoice.ts` define the supported inputs. Conditions such as BR-CO-25 are implemented in `draft.ts`. Validation of the issued payload still needs the applicable XSD and Schematron rules and the provider.

To refresh the generated data, use the [OpenPeppol 3.0.22 source archive](https://github.com/OpenPEPPOL/peppol-bis-invoice-3/archive/refs/tags/3.0.22.zip) and the [original Slovak workbook](https://www.financnasprava.sk/_img/pfsedit/Dokumenty_PFS/Podnikatelia/Dan_z_pridanej_hodnoty/efaktura/2026/2026.10.29_Peppol_Bis3_v1_13.xlsx). Run from this directory. The importer checks the release revision and workbook checksum. Review both pins and the rule changes when updating the sources.

```sh
python3 standard/import_standard.py 3.0.22.zip 2026.10.29_Peppol_Bis3_v1_13.xlsx
```

## Verification

Run the focused Node tests from the desktop repository in a complete Kompress checkout.

```sh
node --experimental-strip-types --test src/modules/einvoicing/erp/erp.test.ts src/modules/einvoicing/erp/profile.test.ts
```

For separate submodule worktrees, set `KOMPRESS_ROOT` to the parent repository and `KOMPRESS_SK_PRESET` to the server's Slovak preset JSON. The profile test uses the exported column names and protobuf cell kinds with synthetic order data. The native test is `commands::einvoicing::erp::tests::exact_invoice_hundredths_keep_their_currency`.

For a desktop smoke test, use synthetic sandbox participants and an order with two chairs at 10.00 EUR per unit, VAT category S and rate 23%. Confirm 20.00 EUR net, 4.60 EUR VAT and 24.60 EUR payable in the draft, document preview and XML. Retry the same invoice number and check that no extra party or line rows remain. Verify that changing the order leaves the saved draft unchanged. Confirm the sandbox provider before any delivery test.
