import type { TextTemplateAttachment } from "../api";
import {
  attachmentMapping, collectionScopes, matchTextTemplateTables,
  type Connection, type ExistingTextTables, type FieldBinding, type TableMatch, type TextSourceTable,
} from "../lib/invoiceHydration.ts";
import { mappingFields, unboundFields, type InvoiceTemplateSummary } from "../lib/invoiceTemplates.ts";

export type PlanProblem =
  | { kind: "names"; match: Exclude<TableMatch, ExistingTextTables> }
  // The text starts from another table than the profile uses.
  | { kind: "moved"; match: ExistingTextTables }
  | { kind: "unsupported" | "missing" | "far"; fields: string[] };

export type TemplatePlan = {
  root: string;
  connections: Connection[];
  /** What the template reads. Without bindings the names alone say it. */
  reads?: { existingTables: TextTemplateAttachment; fieldBindings: FieldBinding[] };
  /** Missing while something is left to choose. The server never changes a saved connection, so it is detached and attached again. */
  step?: "keep" | "attach" | "reattach";
  /** The names alone do not lead to every column, so a person looks at the connections first. */
  open: boolean;
  problem?: PlanProblem;
};

/** The names in the template say which tables it reads. `active` is the revision the profile uses now. */
export function templatePlan({ fields, collections = [], profile, tables, local = false, active, root = "", unchanged = false, choices = {} }: {
  fields: string[];
  collections?: string[];
  profile: string;
  tables: TextSourceTable[];
  /** Saved only in the profile, where the server takes the names and nothing picked by hand. */
  local?: boolean;
  active?: InvoiceTemplateSummary;
  /** The table to start with when no name leads to one. */
  root?: string;
  /** The text is the one of the active revision. */
  unchanged?: boolean;
  choices?: Record<string, string>;
}): TemplatePlan {
  // A template that created its own tables keeps them and only connects its new fields.
  const created = !!active && !active.existingTables;
  const { fields: open, unsupported } = mappingFields(fields, active);
  const { controls, existingTables, mapping } = attachmentMapping(open, tables, profile, choices, root,
    active?.existingTables ?? active?.generatedTables, active?.customFields,
    { bound: created ? [] : active?.boundFields, keepTables: local || created });
  const match = matchTextTemplateTables(fields, profile, tables, collections);
  const byName = match.kind === "existing" && !created && controls.every(control => control.kind === "link" || control.value === control.named);
  const connections = local ? controls.filter(control => control.kind === "link") : controls;
  const reads = byName ? existingTables && { existingTables, fieldBindings: [] } : local ? undefined : mapping;
  const changed = controls.some(({ key, saved, value }) => key in choices && saved !== undefined && value !== saved);

  if (active && !active.lostFields && !changed && (local ? unchanged : !unboundFields(fields, active).length)) {
    const saved = active.existingTables;
    const scopes = fields.flatMap(collectionScopes);
    return {
      root: active.inputTableName, connections, step: "keep", open: false,
      reads: local && saved ? { existingTables: { ...saved, lists: saved.lists.filter(list => scopes.includes(list.collection_path)) }, fieldBindings: [] }
        : created ? undefined : reads,
    };
  }

  const plan = { root: controls[0].value, connections };
  const stopped = (problem: PlanProblem) => ({ ...plan, open: true, problem });
  const empty = collections.find(scope => !fields.some(field => collectionScopes(field).includes(scope)));
  if (unsupported.length) return stopped({ kind: "unsupported", fields: unsupported });
  if (empty) return stopped({ kind: "names", match: { kind: "unknown", path: empty } });
  if (reads) return { ...plan, reads, step: !local && active?.existingTables && (active.lostFields || changed) ? "reattach" : "attach", open: !byName };
  if (match.kind !== "existing" && (local || !Object.keys(choices).length)) return stopped({ kind: "names", match });
  if (match.kind === "existing" && !created && controls.some(({ kind, value, named, fixed }) =>
    kind === "table" && (!value || fixed) && named && value !== named)) return stopped({ kind: "moved", match });
  const missing = controls.filter(control => !control.value).map(control => control.label);
  if (missing.length) return stopped({ kind: "missing", fields: missing });
  return stopped({ kind: "far", fields: controls.filter(({ label, value }) => label === value).map(control => control.label) });
}
