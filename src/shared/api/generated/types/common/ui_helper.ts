// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type TableUiHelperConfig = {
  data_menu?: UiHelperDataMenuItem[];
};

export type UiHelperDataMenuItem = {
  kind: "linked_column";
  link_column: string;
  source_column: string;
  label?: string | null;
} | {
  kind: "column";
  column: string;
  label?: string | null;
};
