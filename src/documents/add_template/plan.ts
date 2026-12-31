import type { TextTemplateAttachment } from "../api";
import { matchesSavedTables, matchTextTemplateTables, textTemplateAttachment, type ExistingTextTables, type TableMatch, type TextSourceTable } from "../lib/invoiceHydration.ts";
import { unboundFields, type InvoiceTemplateSummary } from "../lib/invoiceTemplates.ts";
import { attachmentChoices } from "../lib/templateDraft.ts";

export type TemplatePlan =
  // Without tables the template keeps the columns that the profile already gave it.
  | { kind: "save"; root: string; tables?: TextTemplateAttachment }
  // Several links lead from these lists to their parent, so the person picks one.
  | { kind: "links"; root: string; lists: ExistingTextTables["lists"] }
  | { kind: "changed"; match: ExistingTextTables }
  | { kind: "problem"; match: Exclude<TableMatch, ExistingTextTables> };

/** The names in the file say which tables it reads. `active` is the version the profile uses now. */
export function templatePlan({ fields, collections = [], profile, tables, active, links = {} }: {
  fields: string[];
  collections?: string[];
  profile: string;
  tables: TextSourceTable[];
  active?: InvoiceTemplateSummary;
  links?: Record<string, string>;
}): TemplatePlan {
  if (active && !active.profileLocal && !active.lostFields && !unboundFields(fields, active).length) {
    return { kind: "save", root: active.inputTableName };
  }
  const match = matchTextTemplateTables(fields, profile, tables, collections);
  if (match.kind !== "existing") return { kind: "problem", match };
  const saved = active?.existingTables;
  if (active && (!saved || !matchesSavedTables(match, saved))) return { kind: "changed", match };
  const attachment = textTemplateAttachment(match, attachmentChoices(match, links), saved);
  if (attachment) return { kind: "save", root: match.root, tables: attachment };
  return { kind: "links", root: match.root, lists: match.lists.filter(({ scope, links: possible }) =>
    possible.length > 1 && !saved?.lists.some(list => list.collection_path === scope)) };
}
