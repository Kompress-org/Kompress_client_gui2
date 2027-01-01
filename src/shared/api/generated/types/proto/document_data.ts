// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type IssueClosure = {
  state_column: string;
  when_state: string;
  posting_table: string;
  link_column: string;
  posting_column: string;
  final_state: string;
};

export type TextTemplateAttachment = {
  root_table: string;
  lists: TextTemplateList[];
};

export type TextTemplateList = {
  collection_path: string;
  table_name: string;
  parent_link: string;
};
