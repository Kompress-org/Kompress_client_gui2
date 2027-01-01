// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type Binding = {
  action: string;
  sequences: Step[][];
  source: KeybindingSource;
};

export type Conflict = {
  mode: string;
  key: string;
  first_action: string;
  second_action: string;
};

export type KeybindingIssue = {
  mode: string;
  action: string | null;
  kind: KeybindingIssueKind;
  works_in: string[];
  detail: string | null;
};

export type KeybindingIssueKind = "unknown_mode" | "unknown_action" | "not_in_gui" | "wrong_section" | "invalid_key";

export type KeybindingSource = "builtin" | "default_config" | "preset" | "gui_preset" | "user";

export type Keymap = {
  preset: Preset;
  show_key_hints: boolean;
  modes: Record<string, Binding[]>;
  conflicts: Conflict[];
  issues: KeybindingIssue[];
  unavailable: UnavailableKeybinding[];
};

export type Preset = "default" | "vim" | "helix" | "emacs" | "vscode";

export type Step = {
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
};

export type UnavailableKeybinding = {
  action: string;
  reason: UnavailableReason;
};

export type UnavailableReason = "missing" | "native";
