export type SettingsLanguage = "en" | "sk" | "cs" | "hu";

export type SettingsDraft = {
  theme: string;
  language: SettingsLanguage;
  fontFamily: string;
  fontSize: number;
  /** Size of records in percent of the rest of the app, from 100 to 200. */
  recordSize: number;
  gpu: boolean;
  /** Magnifier zoom in percent, from 125 to 400. */
  magnifierZoom: number;
  magnifierFollowCursor: boolean;
  endpoint: string;
};

export type SettingsResponse = {
  colors: { theme: string };
  gui: {
    font_family: string;
    font_size: number;
    record_size: number;
    gpu_renderer: boolean;
    magnifier_zoom: number;
    magnifier_follow_cursor: boolean;
  };
  i18n: { language: SettingsLanguage; date_order: import("@/shared/temporal/temporal").DateOrder };
  connection: { grpc_endpoint: string };
  keybindings: KeybindingsSettings;
  commands: CommandsReport;
  source: "defaults" | "config";
  config_path: string;
  issues: ConfigIssue[];
};

/** A config.toml setting the app could not use, and what it uses instead. */
export type ConfigIssue = {
  path: string | null;
  value: string | null;
  message: string;
  fallback: string | null;
};

export type CommandIssue = {
  key: string | null;
  value: string;
  kind: "not_a_table" | "unknown_command" | "expected_array" | "expected_string" | "empty_alias";
  rename_to: string | null;
};

export type CommandsReport = {
  commands: Array<{ name: string; action: import("@/shared/keybindings/commandLine").CommandLineAction; aliases: string[] }>;
  issues: CommandIssue[];
};

export type KeybindingSource = "builtin" | "default_config" | "preset" | "gui_preset" | "user";

export type KeybindingIssue = {
  mode: string;
  action: string | null;
  kind: "unknown_mode" | "unknown_action" | "not_in_gui" | "wrong_section" | "invalid_key";
  works_in: string[];
  detail: string | null;
};

export type UnavailableKeybinding = {
  action: string;
  reason: "missing" | "native";
};

export type KeybindingsSettings = {
  preset: "default" | "vim" | "helix" | "emacs" | "vscode";
  show_key_hints: boolean;
  modes: Record<string, Array<{
    action: string;
    source: KeybindingSource;
    sequences: Array<Array<{ key: string; ctrl: boolean; alt: boolean; shift: boolean; meta: boolean }>>;
  }>>;
  issues: KeybindingIssue[];
  unavailable: UnavailableKeybinding[];
  conflicts: Array<{
    mode: string;
    key: string;
    first_action: string;
    second_action: string;
  }>;
};

export type SettingsPatch = Partial<{
  "editor.keybinding_mode": KeybindingsSettings["preset"];
  "colors.theme": string;
  "gui.font_family": string;
  "gui.font_size": number;
  "gui.record_size": number;
  "gui.use_gpu_renderer": boolean;
  "gui.magnifier_zoom": number;
  "gui.magnifier_follow_cursor": boolean;
  "i18n.language": SettingsLanguage;
  "connection.grpc_endpoint": string;
}>;

export const DEFAULT_SETTINGS: SettingsDraft = {
  theme: "modus_vivendi_deuteranopia",
  language: "en",
  fontFamily: "",
  fontSize: 14,
  recordSize: 100,
  gpu: true,
  magnifierZoom: 125,
  magnifierFollowCursor: true,
  endpoint: "http://[::1]:50051",
};

type RecordValue = Record<string, unknown>;

function asRecord(value: unknown): RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as RecordValue
    : {};
}

function stringValue(value: unknown, fallback: string, requireValue = false): string {
  if (typeof value !== "string") return fallback;
  return requireValue && value.trim().length === 0 ? fallback : value;
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function magnifierZoomValue(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 125 && value <= 400 ? value : fallback;
}

function recordSizeValue(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 200 ? value : fallback;
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function languageValue(value: unknown, fallback: SettingsLanguage): SettingsLanguage {
  return value === "en" || value === "sk" || value === "cs" || value === "hu" ? value : fallback;
}

export function settingsDraftFromResponse(response: unknown, runtimeEndpoint: string): SettingsDraft {
  const root = asRecord(response);
  const colors = asRecord(root.colors);
  const gui = asRecord(root.gui);
  const i18n = asRecord(root.i18n);
  const connection = asRecord(root.connection);
  const endpoint = typeof runtimeEndpoint === "string" && runtimeEndpoint.trim().length > 0
    ? runtimeEndpoint
    : stringValue(connection.grpc_endpoint, DEFAULT_SETTINGS.endpoint, true);

  return {
    theme: stringValue(colors.theme, DEFAULT_SETTINGS.theme, true),
    language: languageValue(i18n.language, DEFAULT_SETTINGS.language),
    fontFamily: stringValue(gui.font_family, DEFAULT_SETTINGS.fontFamily),
    fontSize: numberValue(gui.font_size, DEFAULT_SETTINGS.fontSize),
    recordSize: recordSizeValue(gui.record_size, DEFAULT_SETTINGS.recordSize),
    gpu: booleanValue(gui.gpu_renderer, DEFAULT_SETTINGS.gpu),
    magnifierZoom: magnifierZoomValue(gui.magnifier_zoom, DEFAULT_SETTINGS.magnifierZoom),
    magnifierFollowCursor: booleanValue(gui.magnifier_follow_cursor, DEFAULT_SETTINGS.magnifierFollowCursor),
    endpoint,
  };
}

export function themeFromSettings(response: unknown): string {
  return settingsDraftFromResponse(response, "").theme;
}
