// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as kompress_app_logic_references from "../kompress_app/logic_references.ts";

export type ReferenceCompletion = {
  query: kompress_app_logic_references.SuggestionQuery;
  items: kompress_app_logic_references.SuggestionItem[];
  awaiting_table: string | null;
};
