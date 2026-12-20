import { invoke } from "@/shared/api/transport";
import type { LocalValidatorSettings, SetLocalValidatorSettingsRequest, TestLocalValidatorResponse } from "./settings";

export const localValidationApi = {
  getSettings: () =>
    invoke<LocalValidatorSettings>("einvoicing_get_local_validator_settings", { payload: {} }),
  saveSettings: (payload: SetLocalValidatorSettingsRequest) =>
    invoke<LocalValidatorSettings>("einvoicing_set_local_validator_settings", { payload }),
  testValidator: (id: string) =>
    invoke<TestLocalValidatorResponse>("einvoicing_test_local_validator", { payload: { id } }),
};
