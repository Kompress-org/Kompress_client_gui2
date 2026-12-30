import type { IssueClosure, InvoiceTemplateFormat, TemplateDeletionTable, TextPdfLayout, TextTemplateAttachment } from "@/documents/api";
import { permitsTable, type Permission, type ProfileTemplateAccess } from "../../auth/authz.ts";
import { workspaceTableName, type WorkspaceTable } from "../../workspace/workspaceCache.ts";
import { normalizeRecordId } from "../../records/lib/openExactRecord.ts";
import { readRemovedNavigations } from "../../tables/lib/tableDeletion.ts";
import { matchTextTemplateTables, startTable, type TextSourceTable } from "./invoiceHydration.ts";

export type InvoiceTemplateSummary = {
  format: InvoiceTemplateFormat;
  templateVersionId: string;
  canDelete?: boolean;
  profileLocal?: boolean;
  canEdit?: boolean;
  ownedByMe?: boolean;
  deletionTables?: TemplateDeletionTable[];
  issueClosure?: IssueClosure;
  templateName: string;
  inputTableName: string;
  version: number;
  sourceCode: string;
  compilerVersion: string;
  pdfLayout: TextPdfLayout | null;
  sourceSha256: string;
  createdAt: string;
  fieldPaths: string[];
  // Fields the profile keeps for documents and XML, shown by the design or not.
  boundFields: string[];
  existingTables?: TextTemplateAttachment;
  // Fields and lists whose column was removed.
  lostFields?: string[];
};

export function publishedTextTables(template: InvoiceTemplateSummary | undefined, profile: string, tables: TextSourceTable[]) {
  if (template?.format !== "text") return null;
  const match = matchTextTemplateTables(template.fieldPaths, profile, tables);
  // A table that is already here cannot be created again. Say what does not fit.
  const usable = match.kind === "existing" ? match.root === template.inputTableName
    : !!startTable(tables, template.inputTableName, profile);
  return usable ? { match, target: { ...template, candidate: false } } : null;
}

export function textTemplateNotice(target: { candidate: boolean }, active?: InvoiceTemplateSummary) {
  return target.candidate && active?.existingTables ? "invoice-template-updated" : "text-template-attached";
}

// A design may show fewer fields than the profile binds, but never an unbound one.
export function unboundFields(fieldPaths: string[], template: InvoiceTemplateSummary): string[] {
  return fieldPaths.filter((path) => !template.boundFields.includes(path));
}

// A malformed entry invalidates the entire review. Never silently omit a table.
function readDeletionTables(value: unknown, root: string): TemplateDeletionTable[] | undefined {
  if (!Array.isArray(value)) return;
  const ids = new Set<string>();
  const profiles = new Map<string, { schema: string; version: string; names: Set<string> }>();
  const tables: TemplateDeletionTable[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object") return;
    const { table_definition_id, schema_id, profile_name, table_name, table_revision, applied_template_version_id } = row;
    if (typeof profile_name !== "string" || !profile_name.trim() || typeof table_name !== "string" || !table_name.trim()
      || [table_definition_id, schema_id, table_revision, applied_template_version_id].some(id =>
        typeof id !== "string" || normalizeRecordId(id) !== id) || ids.has(table_definition_id)) return;
    const removed_navigations = readRemovedNavigations(row.removed_navigations, table_definition_id);
    if (!removed_navigations) return;
    ids.add(table_definition_id);
    const profile = profiles.get(profile_name) ?? { schema: schema_id, version: applied_template_version_id, names: new Set<string>() };
    if (profile.schema !== schema_id || profile.version !== applied_template_version_id || profile.names.has(table_name)) return;
    profile.names.add(table_name);
    profiles.set(profile_name, profile);
    tables.push({ table_definition_id, schema_id, profile_name, table_name, table_revision, applied_template_version_id, removed_navigations });
  }
  for (const profile of profiles.values()) if (!profile.names.has(root)) return;
  if (tables.some(table => table.removed_navigations.some(item => ids.has(item.table_definition_id)))) return;
  return tables;
}

export function invoiceTemplatesFromResponse(response: unknown): InvoiceTemplateSummary[] {
  const root = response && typeof response === "object" ? response as Record<string, unknown> : {};
  const templates = Array.isArray(root.templates) ? root.templates : [];
  return templates.flatMap<InvoiceTemplateSummary>((raw) => {
    const item = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const templateName = String(item.template_name ?? item.templateName ?? "").trim();
    const inputTableName = String(item.input_table_name ?? item.inputTableName ?? "").trim();
    if (!templateName || !inputTableName) return [];
    const version = Number(item.version ?? 0);
    const versionId = item.id ?? item.template_version_id ?? item.templateVersionId;
    return [{
      format: item.format === "text" ? "text" : "typst",
      templateVersionId: String(versionId ?? "").trim(),
      ...(item.can_delete === true && normalizeRecordId(versionId)
        ? { canDelete: true, deletionTables: item.profile_local === true ? undefined : readDeletionTables(item.deletion_tables, inputTableName) } : {}),
      ...(item.profile_local === true ? {
        profileLocal: true,
        ownedByMe: item.owned_by_me === true,
        canEdit: item.can_edit === true && !!normalizeRecordId(versionId),
      } : {}),
      templateName,
      ...(item.issue_closure ? { issueClosure: item.issue_closure as IssueClosure } : {}),
      inputTableName,
      version: Number.isSafeInteger(version) && version > 0 ? version : 0,
      sourceCode: String(item.source_code ?? item.sourceCode ?? ""),
      pdfLayout: (item.pdf_layout ?? item.pdfLayout ?? null) as TextPdfLayout | null,
      compilerVersion: String(item.renderer_version ?? item.rendererVersion ?? "").trim(),
      sourceSha256: String(item.source_sha256 ?? item.sourceSha256 ?? "").trim(),
      createdAt: String(item.created_at ?? item.createdAt ?? "").trim(),
      fieldPaths: ((item.field_paths ?? item.fieldPaths ?? []) as string[]).map(String),
      ...(item.existing_tables ? { existingTables: item.existing_tables as TextTemplateAttachment } : {}),
      ...((item.lost_fields as string[] | undefined)?.length ? { lostFields: item.lost_fields as string[] } : {}),
      boundFields: ((item.field_bindings ?? item.fieldBindings ?? []) as Record<string, unknown>[])
        .map((binding) => String(binding.field_path ?? binding.fieldPath)),
    }];
  }).sort((left, right) => left.templateName.localeCompare(right.templateName));
}

type Column = {
  enum_posting?: { choices?: { state: string; value: string }[] };
  name: string; enum_options?: string[]; final_options?: string[]; link_target?: string | null; unique?: boolean;
  ledger_postings?: { target_column: string; link_column: string; date_column: string }[];
};

export type PostingChoice = Omit<IssueClosure, "when_state" | "final_state"> & {
  states: string[]; finals: string[]; labels?: Record<string, string>;
};

// A choice is a real dated posting through a unique link to this particular root.
export function closingPostings(tables: { name: string; global?: boolean; columns: Column[] }[], root: string): PostingChoice[] {
  const target = tables.find(t => t.name === root && !t.global);
  if (!target) return [];
  return tables.filter(t => !t.global).flatMap(table => table.columns.flatMap(source =>
    (source.ledger_postings ?? []).flatMap(posting => {
      const field = target.columns.find(c => c.name === posting.target_column);
      const link = table.columns.find(c => c.name === posting.link_column);
      if (!field?.final_options?.length || !posting.date_column || !link?.unique
        || link.link_target?.toLowerCase() !== root.toLowerCase() || source.ledger_postings?.length !== 1) return [];
      return [{
        state_column: field.name, posting_table: table.name, posting_column: source.name, link_column: link.name,
        ...(field.enum_posting?.choices ? {
          labels: Object.fromEntries(field.enum_posting.choices.map(c => [c.state, c.value])),
        } : {}),
        states: field.enum_options?.filter(value => !field.final_options!.includes(value)) ?? [], finals: field.final_options,
      }];
    })));
}

export function namedTemplate(templates: InvoiceTemplateSummary[], name: string) {
  const key = name.trim().toLocaleLowerCase();
  return templates.find((item) => item.templateName.toLocaleLowerCase() === key);
}

export type TemplateHeads = { published: string | null; active: string | null };

export function templateHeads(name: string, catalogue: InvoiceTemplateSummary[], enabled: InvoiceTemplateSummary[]): TemplateHeads {
  return {
    published: namedTemplate(catalogue, name)?.templateVersionId ?? null,
    active: namedTemplate(enabled, name)?.templateVersionId ?? null,
  };
}

export function sameTemplateHeads(base: TemplateHeads, current: TemplateHeads) {
  return base.published === current.published && base.active === current.active;
}

export type LibraryFilter = "all" | "active" | "inactive" | "drafts";

// The catalogue can include tables available only for transfer. Grants on a
// template family are keyed by its root, including when reading a child table.
export function profileTemplateSources(profile: string, permissions: Permission[], tables: TextSourceTable[], catalog: WorkspaceTable[]) {
  const roots = new Map<string, string>();
  for (const entry of catalog) {
    if (!entry.group || !("TemplateRootTable" in entry.group)) continue;
    const owner = entry.profile_name || entry.profileName || (entry.global ? "global" : profile);
    roots.set(`${owner}/${workspaceTableName(entry)}`, entry.group.TemplateRootTable);
  }
  return tables.flatMap(table => {
    const owner = table.profileName || profile;
    const root = roots.get(`${owner}/${table.name}`) ?? table.name;
    if (!permitsTable(permissions, owner, root, "read") || permitsTable(permissions, owner, root, "deny_read")) return [];
    return [{ ...table, linkOnly: table.linkOnly || owner !== profile }];
  });
}

export function profileTemplateActions(access: ProfileTemplateAccess, template: InvoiceTemplateSummary) {
  const allowed = template.profileLocal === true && (access.admin || template.ownedByMe === true);
  return {
    canEdit: allowed && access.editOwn && template.canEdit === true && !!template.existingTables,
    canDelete: allowed && access.deleteOwn && template.canDelete === true,
  };
}

// Verify generated installations here. Attachments are reviewed separately on demand.
export function sharedDeletionTables(template: InvoiceTemplateSummary, active: InvoiceTemplateSummary | undefined, profile: string) {
  const tables = template.deletionTables;
  if (template.profileLocal || !template.canDelete || !tables) return;
  if (active?.existingTables) {
    if (tables.some(table => table.profile_name === profile)) return;
  } else if (active) {
    if (!tables.some(table => table.profile_name === profile && table.table_name === active.inputTableName
      && table.applied_template_version_id === active.templateVersionId)) return;
  }
  return tables;
}

export function libraryTemplates(catalogue: InvoiceTemplateSummary[], enabled: InvoiceTemplateSummary[], filter: LibraryFilter, search: string,
  profile: string, profileAccess?: ProfileTemplateAccess) {
  const byName = new Map<string, InvoiceTemplateSummary>();
  const installed = enabled.filter(template => !!template.profileLocal === !!profileAccess);
  for (const template of [...(profileAccess ? [] : catalogue), ...installed]) {
    const key = template.templateName.toLocaleLowerCase();
    if (!byName.has(key)) byName.set(key, template);
  }
  const query = search.trim().toLocaleLowerCase();
  return [...byName.values()].flatMap((published) => {
    const active = namedTemplate(installed, published.templateName);
    if (filter === "drafts" || (filter === "active" && !active) || (filter === "inactive" && active)) return [];
    const current = active ?? published;
    if (![current.templateName, current.inputTableName, published.inputTableName, current.format].some(value => value.toLocaleLowerCase().includes(query))) return [];
    const actions = profileAccess ? profileTemplateActions(profileAccess, current)
      : { canDelete: !!sharedDeletionTables(published, active, profile), canEdit: !!active || current.format === "text" };
    return [{ current, active, published, ...actions }];
  }).sort((a, b) => a.current.templateName.localeCompare(b.current.templateName));
}

export function templateHandoff(params: URLSearchParams, profile: string, enabled: InvoiceTemplateSummary[], tables: TextSourceTable[]) {
  const name = params.get("editTemplate");
  if (!name || !profile || params.get("section") !== "templates" || (params.has("profile") && params.get("profile") !== profile)) return;
  const matches = enabled.filter(template => template.templateName === name && template.format === "text");
  if (matches.length !== 1) return;
  const template = matches[0];
  const root = startTable(tables, template.inputTableName, profile);
  const invoice = root?.issued === "main" && root.profileName === params.get("invoiceProfile")
    && root.name === params.get("invoiceTable") && template.existingTables?.root_table === root.name
    ? params.get("reviewInvoice") : null;
  return { template, invoice };
}
