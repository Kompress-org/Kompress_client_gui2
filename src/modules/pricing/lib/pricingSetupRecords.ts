import { recordsApi } from "@/records/api";
import { pricingApi } from "@/modules/pricing/api";
import type { CreatedPricingTables, PricingCatalogTable, PricingTable } from "@/modules/pricing/lib/pricing";
import { bindingRow, listRow, policyRow, priceColumn, targetTableId, type PricingSetupForm } from "@/modules/pricing/lib/pricingSetup";

const SOURCES = "sources";
const LISTS = "price_lists";
const POLICIES = "price_rules";
const BINDINGS = "price_links";

async function revisionOf(profile: string, table: string, id: string): Promise<number> {
  const response = await recordsApi.getRecord(profile, table, id);
  const row = response?.row ?? response;
  const revision = Number((row?.data ?? response?.data ?? {}).row_revision);
  if (!Number.isInteger(revision) || revision < 1) throw new Error(`Record ${table}/${id} has no revision`);
  return revision;
}

/**
 * Creates the price entry table, then the source, first price list, policy and
 * table connection that make the sale table price-aware. The entry table is
 * kept when a later step fails, and `existing` lets a retry reuse it; the rows
 * created so far are removed.
 */
export async function setUpPricing(
  profile: string, form: PricingSetupForm, tables: readonly PricingCatalogTable[],
  existing: CreatedPricingTables | null, onTables: (created: CreatedPricingTables) => void,
): Promise<{ entries: PricingTable }> {
  const created: Array<[string, string]> = [];
  const create = async (table: string, data: Record<string, string | boolean>) => {
    const id = String((await recordsApi.createRecord(profile, table, data))?.inserted_id ?? "");
    if (!id) throw new Error(`Record in ${table} was saved without an id`);
    created.push([table, id]);
    return id;
  };
  try {
    let entry = existing;
    if (!entry) {
      entry = await pricingApi.createPricingTables({
        profile_name: profile, entry_table_name: `${form.saleTable.table_name} prices`, item_table_id: targetTableId(form, tables, form.item),
        customer_table_id: form.customer ? targetTableId(form, tables, form.customer) : null,
        currency: priceColumn(form).currency, assignment_table_name: null,
      });
      onTables(entry);
    }
    const source = await create(SOURCES, { name: form.saleTable.table_name, ...entry.source_values });
    const list = await create(LISTS, listRow(form, source));
    const policy = await create(POLICIES, policyRow(form));
    await create(BINDINGS, bindingRow(form, { source, policy, list }));
    return { entries: entry.tables[0] };
  } catch (cause) {
    for (const [table, id] of created.reverse()) {
      try { await recordsApi.deleteRecord(profile, table, id, await revisionOf(profile, table, id)); } catch { /* the original error is the one to report */ }
    }
    throw cause;
  }
}
