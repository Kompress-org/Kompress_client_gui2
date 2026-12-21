# Create a Slovak eFaktúra from an order

## One-time setup

1. Enable E-invoicing and XML in the existing profile. Select Typst first if the profile should use Typst. The setup uses Text when no document module is selected.
2. Open **E-invoicing → Set up ERP invoicing**. This applies the Slovak preset with document bindings in a single blueprint import. Use it on a profile without the standalone Slovak preset. The blueprint planner rejects conflicting tables. This setup does not migrate existing invoice data.
3. Choose the order table and its line table. Choose the column on each line that links to its order. Save one mapping per source table. Administrators can use **Suggest Zakazka and Tovar mappings** to start with the Rok 2017 columns.
4. Set seller details, payment instructions, currency, unit and VAT category where appropriate. Each field can read a column, follow one link, take a fixed value or be entered during review. Set the currency before loading lines. If a translation list is configured, every nonempty source value needs a match. For example, map `ks` to `H87` for individual pieces.
5. Connect and test the digital postman separately. The new channel starts disabled. A draft can be saved without a provider.

For Rok 2017, confirm that `JPC` is the net price per invoiced unit. The suggestion reads the buyer name from `Odberatel → Nazov`. Verify the buyer's electronic address before sending. Supply a buyer or purchase order reference. The internal order number may differ from the buyer's reference.

## Daily use

Open a saved order and choose **Create eFaktúra**. Alternatively, select the source and enter its record ID in E-invoicing. Review the copied lines and parties, fill missing values, and adjust quantities or add a discount or charge. Verify the line count against the order, especially immediately after editing lines. The list comes from the current search index. Reload after any source change.

**Save invoice draft** writes the header, two party snapshots, the selected lines, adjustments and VAT breakdown in one transaction. Follow **Documents** to check and issue the revision with XML. Keep all bound fields when editing the layout. The existing document workflow validates the issued XML before dispatch through the configured provider.

This workflow covers ordinary type 380 invoices with positive quantities, nonnegative net unit prices, VAT categories S and Z, and fixed document discounts or charges. It assumes no prepayments. An invoice number is mapped or entered and must be unique in the invoice table. Multiple invoices can reference one order. The workflow does not track the remaining quantity available to invoice.

## Access and storage

The profile stores mapping rows in `einvoice_sources`. Grant users read access and restrict writes to administrators. Mappings are profile data, so exporting table definitions alone does not export the mappings.

Draft creation uses ordinary read access to source records and linked fields, plus read and import access to the invoice tables. The existing import API allows one staging session per user and profile. Avoid simultaneous imports for that user and profile across devices. The desktop refuses a draft save while its local import job is running.

## Verification

Run the focused Node tests from the desktop repository in a complete Kompress checkout.

```sh
node --experimental-strip-types --test src/modules/einvoicing/erp/erp.test.ts
```

For separate submodule worktrees, set `KOMPRESS_SK_PRESET` to the server's Slovak preset JSON. The native test is `commands::einvoicing::erp::tests::exact_invoice_hundredths_keep_their_currency`.

For a desktop smoke test, use synthetic sandbox participants and an order with two chairs at 10.00 EUR per unit, VAT category S and rate 23%. Confirm 20.00 EUR net, 4.60 EUR VAT and 24.60 EUR payable in the draft, document preview and XML. Retry the same invoice number and check that no extra party or line rows remain. Verify that changing the order leaves the saved draft unchanged. Confirm the sandbox provider before any delivery test.
