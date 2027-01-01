// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type Action = "refresh" | "reset_override" | "refresh_replace_override" | "keep_as_manual";

export type Selection = {
  column: string;
  action: Action;
};
