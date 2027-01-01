// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type RegistryApproval = {
  proposal: string;
  keep_current: boolean;
  preview_token: string;
};

export type SearchFieldInput = {
  kind: "column";
  column: string;
  value: string;
  exact: boolean;
} | {
  kind: "linked";
  column: string;
  value: string;
} | {
  kind: "child";
  table: string;
  column: string;
  value: string;
};
