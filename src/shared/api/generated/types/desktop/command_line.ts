// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type CommandEntry = {
  name: string;
  action: CommandLineAction;
  aliases: string[];
};

export type CommandIssue = {
  key: string | null;
  value: string;
  kind: CommandIssueKind;
  rename_to: string | null;
};

export type CommandIssueKind = "not_a_table" | "unknown_command" | "expected_array" | "expected_string" | "empty_alias";

export type CommandLineAction = { kind: "save" } | { kind: "save_and_next_entry" } | { kind: "revert" } | { kind: "revert_and_previous_entry" } | { kind: "delete_entry" } | { kind: "print" } | { kind: "keybindings" } | { kind: "toggle_filter" } | { kind: "next_buffer" } | { kind: "previous_buffer" } | { kind: "close_buffer" } | {
  kind: "jump_to_row";
  id: string;
};

export type CommandsReport = {
  commands: CommandEntry[];
  issues: CommandIssue[];
};
