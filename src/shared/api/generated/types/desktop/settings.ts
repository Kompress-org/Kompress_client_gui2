// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as desktop_command_line from "../desktop/command_line.ts";
import type * as kompress_app_gui_keymap from "../kompress_app/gui_keymap.ts";

export type ColorsSettings = {
  theme: string;
};

export type ConfigIssue = {
  path: string | null;
  value: string | null;
  message: string;
  fallback: string | null;
};

export type ConnectionSettings = {
  grpc_endpoint: string;
};

export type DateOrder = "year-month-day" | "day-month-year";

export type GuiSettings = {
  font_family: string;
  font_size: number;
  record_size: number;
  gpu_renderer: boolean;
  magnifier_zoom: number;
  magnifier_follow_cursor: boolean;
};

export type I18nSettings = {
  language: string;
  date_order: DateOrder;
};

export type SettingsResponse = {
  colors: ColorsSettings;
  gui: GuiSettings;
  i18n: I18nSettings;
  connection: ConnectionSettings;
  keybindings: kompress_app_gui_keymap.Keymap;
  commands: desktop_command_line.CommandsReport;
  source: string;
  config_path: string;
  issues: ConfigIssue[];
};
