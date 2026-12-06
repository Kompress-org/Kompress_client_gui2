import { invoke } from "@/shared/api/transport";
import {
  parseCreatedPricingTables, parsePricingCatalog, parsePricingHistory, parsePricingPreview, parsePricingSetup,
  type CreatePricingTables, type PricingBindingConversion,
} from "@/modules/pricing/lib/pricing";

export const pricingApi = {
  getPricingSetup: (profileName: string, saleTableName: string | null = null) =>
    invoke<unknown>("get_pricing_setup", { profileName, saleTableName }).then(parsePricingSetup),
  getPricingCatalog: (profileName: string) =>
    invoke<unknown>("get_pricing_catalog", { profileName }).then(parsePricingCatalog),
  createPricingTables: (payload: CreatePricingTables) =>
    invoke<unknown>("create_pricing_tables", { payload }).then(parseCreatedPricingTables),
  previewPricing: (profileName: string, tableName: string, data: Record<string, unknown>, recordId: string | null = null, expectedRevision: string | null = null, conversions: PricingBindingConversion[] = []) =>
    invoke<unknown>("preview_pricing", { profileName, tableName, data, recordId, expectedRevision, conversions }).then(parsePricingPreview),
  getPricingHistory: (profileName: string, tableName: string, recordId: string, beforeDecisionId: string | null = null, throughRevision: string | null = null, limit = 25) =>
    invoke<unknown>("get_pricing_history", { profileName, tableName, recordId, beforeDecisionId, throughRevision, limit }).then(parsePricingHistory),
};
