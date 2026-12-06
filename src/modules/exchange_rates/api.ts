import { invoke } from "@/shared/api/transport";
import type { ConversionPreviewRequest, ConversionPreviewResult } from "@/modules/exchange_rates/currencyConversion";

export const exchangeRatesApi = {
  getProfileRateSettings: (profileName: string) => invoke<any>("get_profile_rate_settings", { profileName }),
  getEcbStatus: (batchLimit: number) => invoke<any>("get_ecb_status", { batchLimit }),
  listRateSources: () => invoke<any>("list_rate_sources"),
  previewConversion: (payload: ConversionPreviewRequest) => invoke<ConversionPreviewResult>("preview_conversion", { payload }),
  listEvidence: (payload: any) => invoke<any>("list_evidence", { payload }),
  resolveConversionEvidenceTarget: (profileName: string, tableDefinitionId: string, evidenceId: string) =>
    invoke<{ profile_name: string; table_name: string; record_id: string }>("resolve_conversion_evidence_target", { profileName, tableDefinitionId, evidenceId }),
};
