import { invoke } from "@/shared/api/transport";
import type { CustomRateUsage } from "./customRateUsage";
import type { WaitingConversionsResponse } from "./waiting";
import type { ConversionPreviewRequest, ConversionPreviewResult } from "@/modules/exchange_rates/currencyConversion";

export const exchangeRatesApi = {
  listCustomRateUsage: (profile: string, rateId: string, cursor: { afterTable: string; afterId: string }) =>
    invoke<CustomRateUsage>("list_custom_rate_usage", { profile, rateId, ...cursor }),
  getProfileRateSettings: (profileName: string) => invoke<any>("get_profile_rate_settings", { profileName }),
  listWaitingConversions: (profileName: string) => invoke<WaitingConversionsResponse>("list_waiting_conversions", { profileName }),
  getEcbStatus: (batchLimit: number) => invoke<any>("get_ecb_status", { batchLimit }),
  listRateSources: () => invoke<any>("list_rate_sources"),
  previewConversion: (payload: ConversionPreviewRequest) => invoke<ConversionPreviewResult>("preview_conversion", { payload }),
  listEvidence: (payload: {
    profile_name: string; table_name: string; record_id: string; column_name: string;
    limit: number; evidence_id?: string; before_evidence_id?: string;
  }) => invoke<{ evidence: unknown[]; has_exchange: boolean; has_more: boolean }>("list_evidence", { payload }),
  resolveConversionEvidenceTarget: (profileName: string, tableDefinitionId: string, evidenceId: string) =>
    invoke<{ profile_name: string; table_name: string; record_id: string }>("resolve_conversion_evidence_target", { profileName, tableDefinitionId, evidenceId }),
};
