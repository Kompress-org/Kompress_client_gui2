import { invoke } from "@/shared/api/transport";

export type AiProviderKind =
  | "open_ai"
  | "anthropic"
  | "gemini"
  | "open_router"
  | "ollama"
  | "lm_studio"
  | "custom_open_ai";

export type WireProtocol =
  | "open_ai_compatible"
  | "anthropic_messages"
  | "gemini_native";

export type AiProviderPreset = {
  kind: AiProviderKind;
  label: string;
  wire_protocol: WireProtocol;
  default_base_url: string;
  default_model: string;
  requires_api_key: boolean;
  supports_model_listing: boolean;
};

export type AiHelperConfig = {
  enabled: boolean;
  provider: AiProviderKind;
  base_url: string;
  model: string;
  include_admin_tools: boolean;
  max_tool_rounds: number;
};

export type AiHelperSettingsView = {
  config: AiHelperConfig;
  has_api_key: boolean;
};

export type ConnectionTestResult = {
  ok: boolean;
  message: string;
  model: string;
  latency_ms: number;
};

export type ModelInfo = {
  id: string;
  label: string;
};

export type AiHelperToolTrace = {
  name: string;
  ok: boolean;
};

export type AiHelperStreamEvent =
  | { kind: "text_delta"; delta: string }
  | { kind: "tool_started"; name: string }
  | { kind: "tool_finished"; name: string; ok: boolean }
  | { kind: "done"; reply: string; tools: AiHelperToolTrace[] }
  | { kind: "error"; message: string };

export type AiHelperStreamEnvelope = {
  request_id: string;
  event: AiHelperStreamEvent;
};

export const aiHelperApi = {
  aiHelperPresets: () => invoke<AiProviderPreset[]>("ai_helper_presets"),
  aiHelperGetConfig: () => invoke<AiHelperSettingsView>("ai_helper_get_config"),
  aiHelperProviderKeyStatus: (provider: AiProviderKind) => invoke<boolean>("ai_helper_provider_key_status", { provider }),
  aiHelperDeleteApiKey: (provider: AiProviderKind) => invoke<void>("ai_helper_delete_api_key", { provider }),
  aiHelperSaveConfig: (config: AiHelperConfig, apiKey?: string | null, clearApiKey?: boolean) =>
    invoke<AiHelperSettingsView>("ai_helper_save_config", { config, apiKey: apiKey ?? null, clearApiKey: clearApiKey ?? false }),
  aiHelperTestConnection: (config: AiHelperConfig, apiKeyOverride?: string | null) =>
    invoke<ConnectionTestResult>("ai_helper_test_connection", { config, apiKeyOverride: apiKeyOverride ?? null }),
  aiHelperListModels: (config: AiHelperConfig, apiKeyOverride?: string | null) =>
    invoke<ModelInfo[]>("ai_helper_list_models", { config, apiKeyOverride: apiKeyOverride ?? null }),
  aiHelperSendMessage: (requestId: string, message: string, language?: string | null) =>
    invoke<void>("ai_helper_send_message", { requestId, message, language: language ?? null }),
  aiHelperCancel: (requestId?: string | null) => invoke<void>("ai_helper_cancel", { requestId: requestId ?? null }),
  aiHelperClearHistory: () => invoke<void>("ai_helper_clear_history"),
};
