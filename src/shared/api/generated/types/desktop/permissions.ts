// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type AccessLevel = "none" | "view" | "edit" | "full";

export type GrantChange = {
  object: string;
  level: AccessLevel;
  export: boolean;
  import: boolean;
};
