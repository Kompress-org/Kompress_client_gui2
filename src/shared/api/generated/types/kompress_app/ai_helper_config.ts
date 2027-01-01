// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type AiHelperConfig = {
  enabled: boolean;
  provider: AiProviderKind;
  base_url: string;
  model: string;
  include_admin_tools: boolean;
  max_tool_rounds: number;
};

export type AiHelperConfigInput = {
  enabled?: boolean;
  provider?: AiProviderKind;
  base_url?: string;
  model?: string;
  include_admin_tools?: boolean;
  max_tool_rounds?: number;
};

export type AiProviderKind = "open_ai" | "anthropic" | "gemini" | "open_router" | "ollama" | "lm_studio" | "custom_open_ai";

export type AiProviderPreset = {
  kind: AiProviderKind;
  label: string;
  wire_protocol: WireProtocol;
  default_base_url: string;
  default_model: string;
  requires_api_key: boolean;
  supports_model_listing: boolean;
};

export type WireProtocol = "open_ai_compatible" | "anthropic_messages" | "gemini_native";
