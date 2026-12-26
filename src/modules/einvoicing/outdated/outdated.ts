import { normalizeDeleteConfirmation } from "../../../shared/utils/deleteConfirmation.ts";

/** The person typed the word that lets an outdated invoice go out. */
export function confirmedByWord(typed: string, word: string): boolean {
  return word !== "" && normalizeDeleteConfirmation(typed) === word;
}
