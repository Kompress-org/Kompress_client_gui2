import type { IssueClosure, InvoiceTemplateFormat, TextPdfLayout, TextTemplateAttachment } from "@/documents/api";
import { permitsTable, type Permission, type ProfileTemplateAccess } from "../../auth/authz.ts";
import { workspaceTableName, type WorkspaceTable } from "../../workspace/workspaceCache.ts";
import { normalizeRecordId } from "../../records/lib/openExactRecord.ts";
import { collectionScopes, customField, matchTextTemplateTables, startTable, type SavedField, type TextSourceTable } from "./invoiceHydration.ts";

export type InvoiceTemplateSummary = {
  format: InvoiceTemplateFormat;
  templateId: string;
  templateVersionId: string;
  profileLocal?: boolean;
  ownedByMe?: boolean;
  hasIssuedDocuments?: boolean;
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
  generatedTables?: TextTemplateAttachment;
  customFields?: SavedField[];
  // Fields and lists whose column was removed.
  lostFields?: string[];
};

export function templateSetup(fields: string[], root: string, profile: string, tables: TextSourceTable[]) {
  const match = matchTextTemplateTables(fields, profile, tables);
  if (match.kind === "existing") return { kind: "attach", match } as const;
  return { kind: startTable(tables, root, profile) ? "map" : "create", match } as const;
}

export function textTemplateNotice(target: { candidate: boolean }, active?: InvoiceTemplateSummary) {
  return target.candidate && active?.existingTables ? "invoice-template-updated" : "text-template-attached";
}

// A design may show fewer fields than the profile binds, but never an unbound one.
export function unboundFields(fieldPaths: string[], template: InvoiceTemplateSummary): string[] {
  return fieldPaths.filter((path) => !template.boundFields.includes(path));
}

// Existing creator bindings, including module roles and hidden fields, stay on the server.
export function mappingFields(fields: string[], template?: InvoiceTemplateSummary) {
  if (!template || template.existingTables) return { fields, unsupported: [] };
  const missing = unboundFields(fields, template);
  const family = template.generatedTables;
  const unsupported = missing.filter(field => !family || collectionScopes(field)
    .some(scope => !family.lists.some(list => list.collection_path === scope)));
  return { fields: missing, unsupported };
}

export function invoiceTemplatesFromResponse(response: unknown): InvoiceTemplateSummary[] {
  const root = response && typeof response === "object" ? response as Record<string, unknown> : {};
  const templates = Array.isArray(root.templates) ? root.templates : [];
  return templates.flatMap<InvoiceTemplateSummary>((raw) => {
    const item = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const templateName = String(item.template_name ?? item.templateName ?? "").trim();
    const inputTableName = String(item.input_table_name ?? item.inputTableName ?? "").trim();
    if (!templateName || !inputTableName || (item.format !== "text" && item.format !== "typst")) return [];
    const customFields = item.existing_tables ? ((item.field_bindings ?? []) as SavedField[]).filter(customField) : [];
    const version = Number(item.version ?? 0);
    const versionId = item.id ?? item.template_version_id ?? item.templateVersionId;
    return [{
      format: item.format,
      templateId: normalizeRecordId(item.template_id) ?? "",
      templateVersionId: normalizeRecordId(versionId) ?? "",
      ...(item.profile_local === true ? {
        profileLocal: true,
        ownedByMe: item.owned_by_me === true,
        hasIssuedDocuments: item.has_issued_documents === true,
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
      ...(item.generated_tables ? { generatedTables: item.generated_tables as TextTemplateAttachment } : {}),
      ...(customFields.length ? { customFields } : {}),
      ...((item.lost_fields as string[] | undefined)?.length ? { lostFields: item.lost_fields as string[] } : {}),
      boundFields: ((item.field_bindings ?? item.fieldBindings ?? []) as Record<string, unknown>[])
        .map((binding) => String(binding.field_path ?? binding.fieldPath)),
    }];
  }).sort((left, right) => left.templateName.localeCompare(right.templateName));
}

export function templateUpdateVersion(enabled: InvoiceTemplateSummary[], saved: { template_id: string; id: string }) {
  if (!saved.template_id || !saved.id) return;
  const active = enabled.find(template => template.templateId === saved.template_id);
  if (active?.templateVersionId && active.templateVersionId !== saved.id) return active.templateVersionId;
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

export function namedTemplate(templates: InvoiceTemplateSummary[], name: string, format?: InvoiceTemplateFormat) {
  const key = name.trim().toLocaleLowerCase();
  return templates.find((item) => (!format || item.format === format) && item.templateName.toLocaleLowerCase() === key);
}

export type TemplateHeads = { published: string | null; active: string | null };

export function templateHeads(name: string, catalogue: InvoiceTemplateSummary[], enabled: InvoiceTemplateSummary[], format?: InvoiceTemplateFormat): TemplateHeads {
  return {
    published: namedTemplate(catalogue, name, format)?.templateVersionId ?? null,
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
  const admin = access === "admin" && !!template.profileLocal;
  return {
    canEdit: admin && !!template.existingTables,
    canDetach: admin && !!template.hasIssuedDocuments,
    canDelete: !!template.profileLocal && (access === "admin" || !!template.ownedByMe),
  };
}

// Profile creators work only with templates of the profile. An administrator's access
// follows the template, and is undefined for the shared library.
export function templateAccess(access: ProfileTemplateAccess, profileLocal?: boolean): ProfileTemplateAccess | undefined {
  return access === "creator" || profileLocal ? access : undefined;
}

export function templatesInScope(templates: InvoiceTemplateSummary[], profileLocal: boolean) {
  return templates.filter(template => !!template.profileLocal === profileLocal);
}

// Administrators see the shared library and the profile's templates in one list.
export function libraryTemplates(catalogue: InvoiceTemplateSummary[], enabled: InvoiceTemplateSummary[], filter: LibraryFilter, search: string,
  access: ProfileTemplateAccess = "admin") {
  const byId = new Map<string, InvoiceTemplateSummary>();
  const installed = access === "creator" ? templatesInScope(enabled, true) : enabled;
  for (const template of [...(access === "creator" ? [] : catalogue), ...installed]) {
    const key = template.templateId || JSON.stringify([!!template.profileLocal, template.format, template.templateName.toLocaleLowerCase()]);
    if (!byId.has(key)) byId.set(key, template);
  }
  const query = search.trim().toLocaleLowerCase();
  return [...byId.values()].flatMap((published) => {
    const active = published.templateId ? installed.find(item => item.templateId === published.templateId)
      : namedTemplate(templatesInScope(installed, !!published.profileLocal), published.templateName, published.format);
    if (filter === "drafts" || (filter === "active" && !active) || (filter === "inactive" && active)) return [];
    const current = active ?? published;
    if (![current.templateName, current.inputTableName, published.inputTableName, current.format].some(value => value.toLocaleLowerCase().includes(query))) return [];
    const actions = published.profileLocal ? profileTemplateActions(access, current)
      : { canDelete: true, canEdit: !!active || current.format === "text", canDetach: false };
    return [{ current, active, published, ...actions }];
  }).sort((a, b) => a.current.templateName.localeCompare(b.current.templateName));
}

export function templateHandoff(params: URLSearchParams, profile: string, enabled: InvoiceTemplateSummary[], tables: TextSourceTable[]) {
  const name = params.get("editTemplate");
  if (!name || !profile || params.get("section") !== "templates" || (params.has("profile") && params.get("profile") !== profile)) return;
  const matches = enabled.filter(template => template.templateName === name);
  if (matches.length !== 1) return;
  const template = matches[0];
  const root = startTable(tables, template.inputTableName, profile);
  const invoice = root?.issued === "main" && root.profileName === params.get("invoiceProfile")
    && root.name === params.get("invoiceTable") && template.existingTables?.root_table === root.name
    ? params.get("reviewInvoice") : null;
  return { template, invoice };
}
