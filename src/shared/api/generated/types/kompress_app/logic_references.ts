// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type ReferenceContextInput = {
  current_table_name?: string | null;
  linked_table_names: string[];
  available_table_names: string[];
  table_relationships: Record<string, string[]>;
  table_columns_by_table: Record<string, string[]>;
  table_column_types_by_table: Record<string, Record<string, string>>;
};

export type SuggestionItem = {
  display_text: string;
  value_to_store: string;
};

export type SuggestionQuery = {
  query: string;
  replace_range: [number, number] | null;
};
